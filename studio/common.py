"""Shared helpers for reel-studio: paths, probing, the per-video work folder, fast frame access."""
import hashlib, importlib.util, json, os, subprocess, sys, threading
from pathlib import Path

import cv2
import numpy as np

# logs and results in any script: stdout / stderr as UTF-8 whatever the console or pipe defaults to (Windows: cp1252)
for _s in (sys.stdout, sys.stderr):
    if _s is not None and hasattr(_s, 'reconfigure') and (getattr(_s, 'encoding', '') or '').lower().replace('-', '') != 'utf8':
        try: _s.reconfigure(encoding='utf-8', errors='replace')
        except (ValueError, OSError): pass

ROOT = Path(__file__).resolve().parent.parent
VENDOR = ROOT / 'vendor'
FONTS = VENDOR / 'fonts'
MODELS = VENDOR / 'models'
CPUS = os.cpu_count() or 4


def run(cmd, **kw):
    """Run a command, raise with its stderr on failure."""
    r = subprocess.run([str(c) for c in cmd], capture_output=True, text=True, **kw)
    if r.returncode != 0:
        raise RuntimeError(f"{' '.join(map(str, cmd[:3]))}... failed:\n{r.stderr[-2000:]}")
    return r


class MediaError(RuntimeError):
    """A source file the engine cannot use, with a message meant for people (shown as is in the editor)."""


AUDIO_ONLY_SIZE = (1080, 1920)        # audio-only sources become a vertical voice-over project
BROWSER_VIDEO = {'.mp4': {'h264', 'av1'}, '.m4v': {'h264', 'av1'}, '.mov': {'h264'}, '.webm': {'vp8', 'vp9', 'av1'}}
HDR_TRC = {'smpte2084': 'pq', 'arib-std-b67': 'hlg'}


def _rate(s):
    """'30000/1001' -> 29.97; None for 0/0, empty or nonsense."""
    try:
        num, _, den = str(s or '').partition('/'); v = float(num) / float(den or 1)
        return v if 0 < v < 1000 else None
    except (ValueError, ZeroDivisionError):
        return None


def _num(x):
    try:
        v = float(x); return v if v == v and v > 0 else None
    except (TypeError, ValueError):
        return None


def _rotation(v):
    """Display rotation in degrees (0/90/180/270) from the display matrix side data or the legacy `rotate` tag."""
    r = None
    for sd in v.get('side_data_list') or []:
        if 'rotation' in sd:
            try: r = float(sd['rotation'])
            except (TypeError, ValueError): pass
    if r is None:
        try: r = float((v.get('tags') or {}).get('rotate', 0))
        except (TypeError, ValueError): r = 0
    return int(round(r / 90.0)) * 90 % 360


def ffprobe_json(path):
    """Raw ffprobe JSON (streams + format), with a message people understand when the file cannot be read."""
    p = Path(path)
    if not p.exists(): raise MediaError(f'The file {p.name} does not exist (it was moved or deleted).')
    if p.stat().st_size == 0: raise MediaError(f'{p.name} is empty (0 bytes): the upload or copy did not finish.')
    try:
        r = subprocess.run(['ffprobe', '-v', 'error', '-show_streams', '-show_format', '-of', 'json', str(path)],
                           capture_output=True, text=True, encoding='utf-8', errors='replace')
    except FileNotFoundError:
        raise MediaError('ffprobe is not installed (it comes with ffmpeg): install ffmpeg and add it to PATH.') from None
    try: j = json.loads(r.stdout or '{}')
    except ValueError: j = {}
    if r.returncode != 0 or not j.get('streams'):
        last = (r.stderr or '').strip().splitlines()[-1:] or ['']
        raise MediaError(f'{p.name} could not be read as a video or audio file: it may be damaged, incomplete or in a '
                         f'format this machine cannot decode. ({last[0][:160]})'.replace(' ()', ''))
    return j


def probe(path):
    """Media facts. Video: w, h (display size: rotation and non-square pixels applied), fps (float), fr, dur,
    frames, has_audio, plus codec, pix_fmt, bit_depth, hdr ('pq' | 'hlg' | None), rotation, sar, interlaced, vfr,
    audio_streams, web (a browser can play the file as is). Audio-only files: audio_only=True and a vertical 1080x1920
    frame at 30 fps (the voice-over project's generated background)."""
    j = ffprobe_json(path)
    streams = j.get('streams') or []; fmt = j.get('format') or {}
    auds = [s for s in streams if s.get('codec_type') == 'audio']
    def is_picture(s):
        """cover art of an MP3 / M4A / FLAC is a one-frame 'video' stream, not a video"""
        if (s.get('disposition') or {}).get('attached_pic'): return True
        return bool(auds) and s.get('codec_name') in ('mjpeg', 'png', 'bmp', 'webp') and (_num(s.get('nb_frames')) or 1) <= 1
    vids = [s for s in streams if s.get('codec_type') == 'video' and not is_picture(s)]
    if not vids and not auds: raise MediaError(f'{Path(path).name} has no video or audio track.')
    dur = _num(fmt.get('duration')) or max([_num(s.get('duration')) or 0 for s in vids + auds] or [0]) or None
    a0 = auds[0] if auds else {}
    common = {'has_audio': bool(auds), 'audio_streams': len(auds), 'audio_codec': a0.get('codec_name'),
              'sample_rate': int(_num(a0.get('sample_rate')) or 0) or None, 'container': fmt.get('format_name')}
    if not vids:
        # raw streams (ADTS .aac, MP3 without a header, AC-3) only have a bitrate estimate: decode to measure (fast)
        dur = decoded_duration(path) or dur
        if not dur: raise MediaError(f'{Path(path).name}: the length of the audio could not be read.')
        w, h = AUDIO_ONLY_SIZE
        return {'w': w, 'h': h, 'fps': 30.0, 'fr': '30/1', 'dur': dur, 'frames': int(round(dur * 30)), 'audio_only': True,
                'codec': None, 'pix_fmt': None, 'bit_depth': 8, 'hdr': None, 'rotation': 0, 'sar': 1.0, 'interlaced': False,
                'vfr': False, 'web': False, **common}
    v = max(vids, key=lambda s: ((s.get('disposition') or {}).get('default', 0), int(s.get('width') or 0) * int(s.get('height') or 0)))
    r_fps, avg = _rate(v.get('r_frame_rate')), _rate(v.get('avg_frame_rate'))
    # r_frame_rate is the stream's base rate: for variable-rate phone video (WhatsApp, screen recordings) and GIFs it
    # can be 90000 or 1000 fps; the average is the real cadence then
    fps = r_fps if r_fps and r_fps <= 120 and not (avg and abs(r_fps - avg) / avg > 0.2) else (avg or r_fps or 30.0)
    if fps > 120 or fps < 1: fps = avg if avg and 1 <= avg <= 120 else 30.0
    vfr = bool(r_fps and avg and abs(r_fps - avg) / avg > 0.01)
    if not dur:
        n = _num(v.get('nb_frames'))
        dur = n / fps if n else None
    if not dur: raise MediaError(f'{Path(path).name}: the length of the video could not be read (the file may be incomplete).')
    w, h = int(v.get('width') or 0), int(v.get('height') or 0)
    if not w or not h: raise MediaError(f'{Path(path).name}: the video track has no picture size (damaged or unsupported codec).')
    sar = _rate(v.get('sample_aspect_ratio', '1:1').replace(':', '/')) or 1.0
    if abs(sar - 1) > 0.01: w = int(round(w * sar))                   # anamorphic (DV, some AVCHD): square pixels
    rot = _rotation(v)
    if rot in (90, 270): w, h = h, w
    pix = v.get('pix_fmt') or ''
    depth = 12 if ('p12' in pix) else 10 if ('p10' in pix or 'p016' in pix or pix.startswith('p010')) else 16 if 'p16' in pix else 8
    hdr = HDR_TRC.get(v.get('color_transfer') or '')
    codec = v.get('codec_name')
    ext = Path(path).suffix.lower()
    web = codec in BROWSER_VIDEO.get(ext, set()) and depth == 8 and not hdr and pix in ('yuv420p', 'yuvj420p') \
        and abs(sar - 1) <= 0.01
    return {'w': w, 'h': h, 'fps': fps, 'fr': v.get('r_frame_rate') or f'{fps:g}', 'dur': dur, 'frames': int(round(dur * fps)),
            'audio_only': False, 'codec': codec, 'pix_fmt': pix or None, 'bit_depth': depth, 'hdr': hdr, 'rotation': rot,
            'sar': round(sar, 4), 'interlaced': (v.get('field_order') or '') in ('tt', 'bb', 'tb', 'bt'), 'vfr': vfr,
            'web': bool(web), **common}


def decoded_duration(path):
    """Exact length of the first audio stream by decoding it (an audio file decodes at hundreds of x real time)."""
    try:
        r = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-map', '0:a:0', '-f', 'null', '-progress', 'pipe:1', '-nostats', '-'],
                           capture_output=True, text=True, errors='replace', timeout=600)
        us = [int(l.split('=')[1]) for l in r.stdout.splitlines() if l.startswith('out_time_us=') and l.split('=')[1].strip().lstrip('-').isdigit()]
        return us[-1] / 1e6 if us and us[-1] > 0 else None
    except (OSError, subprocess.SubprocessError, ValueError):
        return None


_filters = None
def ffmpeg_has_filter(name):
    """Is an ffmpeg filter in this build (zscale and tonemap need libzimg; many builds have them, not all)."""
    global _filters
    if _filters is None:
        try:
            out = subprocess.run(['ffmpeg', '-hide_banner', '-filters'], capture_output=True, text=True, errors='replace').stdout
            _filters = {ln.split()[1] for ln in out.splitlines() if len(ln.split()) > 2 and ln[:1] == ' '}
        except OSError:
            _filters = set()
    return name in _filters


def tonemap_chain(info):
    """HDR (PQ / HLG, 10-bit iPhone and Android, Dolby Vision's HLG base layer) to SDR BT.709, so colours are not
    washed out. libzimg tone mapping when ffmpeg has it, else an approximate primaries conversion (never fails)."""
    if not info.get('hdr'): return ''
    # measured against the SDR original of a converted test chart (mean abs RGB error, 0-255): HLG direct 15, HLG
    # with a tone curve 30-55; PQ mobius(0.7) 21 vs hable 55 - so HLG (built to be SDR compatible) is converted
    # straight, PQ keeps 70 % of the range linear and rolls the highlights off
    if info['hdr'] == 'hlg' and ffmpeg_has_filter('zscale'):
        return 'zscale=tin=arib-std-b67:pin=bt2020:min=bt2020nc:t=bt709:p=bt709:m=bt709:r=tv:npl=100,format=yuv420p'
    if ffmpeg_has_filter('zscale') and ffmpeg_has_filter('tonemap'):
        return ('zscale=tin=smpte2084:pin=bt2020:min=bt2020nc:t=linear:npl=100,format=gbrpf32le,zscale=p=bt709,'
                'tonemap=tonemap=mobius:param=0.7:desat=0,zscale=t=bt709:m=bt709:r=tv,format=yuv420p')
    return 'colorspace=all=bt709:iall=bt2020:itrc=bt2020-10:fast=1:format=yuv420p'


def source_filters(info, tonemap=True):
    """Filters that turn any decoded source into clean frames: deinterlaced, square pixels, SDR, even size.
    Rotation is NOT here: ffmpeg applies the display matrix itself when it decodes (autorotate), once."""
    f = []
    if info.get('interlaced'): f.append('bwdif=mode=send_frame:deint=interlaced')
    if abs(float(info.get('sar') or 1) - 1) > 0.01: f.append('scale=trunc(iw*sar/2)*2:trunc(ih/2)*2,setsar=1')
    if tonemap and info.get('hdr'): f.append(tonemap_chain(info))
    f.append('crop=trunc(iw/2)*2:trunc(ih/2)*2')                       # libx264 4:2:0 needs even sizes
    return ','.join(f)


def signature(path):
    """Cheap content key for caches: size + mtime + first/last MB hash."""
    p = Path(path); st = p.stat(); h = hashlib.sha1(f'{st.st_size}:{int(st.st_mtime)}'.encode())
    with open(p, 'rb') as f:
        h.update(f.read(1 << 20)); f.seek(max(0, st.st_size - (1 << 20))); h.update(f.read())
    return h.hexdigest()[:16]


def workdir(video):
    """<video folder>/<stem>.studio/ — every cache and intermediate for that video lives here."""
    p = Path(video).resolve(); d = p.parent / f'{p.stem}.studio'; d.mkdir(exist_ok=True); return d


def load_json(path, default=None):
    """Project JSON from disk, paths in this machine's form (REEL_PATH_MAP, studio/pathmap.py)."""
    from .pathmap import to_local
    p = Path(path)
    return to_local(json.loads(p.read_text(encoding='utf-8'))) if p.exists() else default


def save_json(path, obj):
    """Project JSON to disk, paths in their stored form (REEL_PATH_MAP)."""
    from .pathmap import to_store
    Path(path).write_text(json.dumps(to_store(obj), ensure_ascii=False, indent=1), encoding='utf-8')


_fx = None
def fx():
    """The vendored effects library (vendor/fx.py), imported once."""
    global _fx
    if _fx is None:
        spec = importlib.util.spec_from_file_location('fx', VENDOR / 'fx.py')
        _fx = importlib.util.module_from_spec(spec); sys.modules['fx'] = _fx; spec.loader.exec_module(_fx)
    return _fx


class Frames:
    """Random-access RGB frames at a chosen size. Seeks only when not reading sequentially: short skips forward
    (a clip played faster than real time) decode forward, and the same frame asked again (slower than real time) is
    the last one again. A seek decodes from the previous keyframe: on a long-GOP clip one costs ~0.25 s (measured on
    a 14 Mbps 1080p B-roll at 1.6x: 9.0 s vs 1.5 s for 60 frames, the same pixels)."""
    SKIP = 32                                                # frames decoded forward instead of seeking

    def __init__(self, path, size=None):
        self.cap = cv2.VideoCapture(str(path)); self.size = size; self.pos = 0; self.last = None

    def get(self, i):
        i = int(i)
        if i == self.pos - 1 and self.last is not None: return self.last.copy()
        if 0 < i - self.pos <= self.SKIP:
            while self.pos < i and self.cap.grab(): self.pos += 1
        if i != self.pos:
            self.cap.set(cv2.CAP_PROP_POS_FRAMES, i); self.pos = i
        ok, f = self.cap.read(); self.last = None
        if not ok: return None
        self.pos += 1
        if self.size and (f.shape[1], f.shape[0]) != tuple(self.size):
            up = self.size[0] > f.shape[1]
            f = cv2.resize(f, self.size, interpolation=cv2.INTER_LANCZOS4 if up else cv2.INTER_AREA)
        self.last = cv2.cvtColor(f, cv2.COLOR_BGR2RGB)
        return self.last.copy()

    def close(self): self.cap.release()


def out_size(w, h, short=1080):
    """Output size with the short side = `short`, both even."""
    if w <= h: return short, int(round(short * h / w / 2)) * 2
    return int(round(short * w / h / 2)) * 2, short


# ---------- machine-readable output (--json) ----------
JSON_MODE = os.environ.get('RS_JSON') == '1'
_OUT = sys.stdout
_OUT_LOCK = threading.Lock()


def set_json(on=True):
    """--json: stdout carries only JSON event lines (see docs/CONTRACT.md); every other print goes to stderr."""
    global JSON_MODE
    JSON_MODE = on; os.environ['RS_JSON'] = '1' if on else '0'   # inherited by worker processes
    if on and hasattr(_OUT, 'reconfigure'): _OUT.reconfigure(encoding='utf-8', errors='replace')   # Windows consoles default to cp1252
    sys.stdout = sys.stderr if on else _OUT


if JSON_MODE: sys.stdout = sys.stderr                            # worker processes started in --json mode


def emit(event, **kw):
    """Structured event: printed as a JSON line in --json mode, ignored otherwise. One whole line per event, also
    when several threads report at once (a render's sound mix runs next to its chunks)."""
    if JSON_MODE:
        line = json.dumps({'event': event, **kw}, ensure_ascii=False, default=str) + '\n'
        with _OUT_LOCK: _OUT.write(line); _OUT.flush()


def log(*a, **_):
    """Human log line, or {"event":"log"} in --json mode."""
    msg = ' '.join(str(x) for x in a)
    if JSON_MODE: emit('log', msg=msg)
    else: print(msg, flush=True)


def json_cli(argv=None):
    """Strip --json from argv (so argparse doesn't see it) and enable JSON mode. Returns True if it was present."""
    import sys as _s
    argv = _s.argv if argv is None else argv
    if '--json' in argv:
        argv.remove('--json'); set_json(True); return True
    return False


def run_cli(main):
    """Run a command's main(); in --json mode turn uncaught errors into {"event":"error"} and exit 1."""
    import sys as _s, traceback
    try:
        return main()
    except SystemExit:
        raise
    except BaseException as ex:
        if JSON_MODE:
            emit('error', msg=str(ex) or ex.__class__.__name__, detail=traceback.format_exc()); _s.exit(1)
        raise
