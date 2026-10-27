"""Shared helpers for reel-studio: paths, probing, the per-video work folder, fast frame access."""
import hashlib, importlib.util, json, os, subprocess, sys
from pathlib import Path

import cv2
import numpy as np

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


def probe(path):
    """Video facts: w, h, fps (float), fr (ffmpeg rate string), dur, frames, has_audio."""
    j = json.loads(run(['ffprobe', '-v', 'error', '-show_entries',
                        'stream=codec_type,width,height,r_frame_rate,nb_frames:stream_side_data=rotation:format=duration',
                        '-of', 'json', path]).stdout)
    v = next(s for s in j['streams'] if s['codec_type'] == 'video')
    num, den = v['r_frame_rate'].split('/'); fps = float(num) / float(den or 1)
    w, h = int(v['width']), int(v['height'])
    rot = next((abs(int(sd.get('rotation', 0))) for sd in v.get('side_data_list', []) if 'rotation' in sd), 0)
    if rot in (90, 270): w, h = h, w
    dur = float(j['format']['duration'])
    return {'w': w, 'h': h, 'fps': fps, 'fr': v['r_frame_rate'], 'dur': dur, 'frames': int(round(dur * fps)),
            'has_audio': any(s['codec_type'] == 'audio' for s in j['streams'])}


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
    p = Path(path)
    return json.loads(p.read_text(encoding='utf-8')) if p.exists() else default


def save_json(path, obj):
    Path(path).write_text(json.dumps(obj, ensure_ascii=False, indent=1), encoding='utf-8')


_fx = None
def fx():
    """The vendored effects library (vendor/fx.py), imported once."""
    global _fx
    if _fx is None:
        spec = importlib.util.spec_from_file_location('fx', VENDOR / 'fx.py')
        _fx = importlib.util.module_from_spec(spec); sys.modules['fx'] = _fx; spec.loader.exec_module(_fx)
    return _fx


class Frames:
    """Random-access RGB frames at a chosen size. Seeks only when not reading sequentially."""
    def __init__(self, path, size=None):
        self.cap = cv2.VideoCapture(str(path)); self.size = size; self.pos = 0

    def get(self, i):
        if i != self.pos:
            self.cap.set(cv2.CAP_PROP_POS_FRAMES, i); self.pos = i
        ok, f = self.cap.read()
        if not ok: return None
        self.pos += 1
        if self.size and (f.shape[1], f.shape[0]) != tuple(self.size):
            up = self.size[0] > f.shape[1]
            f = cv2.resize(f, self.size, interpolation=cv2.INTER_LANCZOS4 if up else cv2.INTER_AREA)
        return cv2.cvtColor(f, cv2.COLOR_BGR2RGB)

    def close(self): self.cap.release()


def out_size(w, h, short=1080):
    """Output size with the short side = `short`, both even."""
    if w <= h: return short, int(round(short * h / w / 2)) * 2
    return int(round(short * w / h / 2)) * 2, short


# ---------- machine-readable output (--json) ----------
JSON_MODE = os.environ.get('RS_JSON') == '1'
_OUT = sys.stdout


def set_json(on=True):
    """--json: stdout carries only JSON event lines (see docs/CONTRACT.md); every other print goes to stderr."""
    global JSON_MODE
    JSON_MODE = on; os.environ['RS_JSON'] = '1' if on else '0'   # inherited by worker processes
    if on and hasattr(_OUT, 'reconfigure'): _OUT.reconfigure(encoding='utf-8', errors='replace')   # Windows consoles default to cp1252
    sys.stdout = sys.stderr if on else _OUT


if JSON_MODE: sys.stdout = sys.stderr                            # worker processes started in --json mode


def emit(event, **kw):
    """Structured event: printed as a JSON line in --json mode, ignored otherwise."""
    if JSON_MODE: _OUT.write(json.dumps({'event': event, **kw}, ensure_ascii=False, default=str) + '\n'); _OUT.flush()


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
