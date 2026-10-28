"""Project media (assets): get a new file ready for the editor fast, and line up two recordings of the same moment.

    python -m studio.media prepare <file> <out_dir> [--proxy auto|never|always] [--json]
    python -m studio.media sync <reference> <other> [--max-offset 600] [--json]

prepare   writes <out_dir>/meta.json at once (probe: kind, duration, size, fps, sound, whether a browser plays the file),
          then peaks.json (waveform, 100 / s), strip.jpg (timeline filmstrip: frames side by side, one decode, keyframes
          only for long files) and, only when a browser cannot play the file (HEVC, ProRes, MKV, AVI, HDR...),
          proxy.mp4: a small H.264 copy made with the hardware encoder this machine measured best (studio.hw), with the
          file's own timestamps. Each step updates meta.json and emits an event, so the editor can use the file as soon
          as it plays. Nothing heavy (no transcription, no tracking) runs here.
sync      offset of <other> against <reference> from their sound (GCC-PHAT on 4 kHz mono, sub-sample peak):
          other time = reference time + offset. confidence 0-1 (how much the best match stands out).
"""
import argparse, json, math, os, subprocess, sys, time
from pathlib import Path

from .common import emit, json_cli, log, run_cli

IMAGE_EXT = ('.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp')
STRIP_H = 72                  # filmstrip frame height (px)
STRIP_MAX = 60                # frames in a strip
STRIP_FULL_DECODE_MAX = 120   # longer than this: keyframes only
PEAK_RATE = 100
PROXY_SHORT = 540
PROXY_ARGS = {   # fast settings: a proxy only has to play smoothly
    'libx264': ['-c:v', 'libx264', '-preset', 'ultrafast', '-tune', 'fastdecode', '-crf', '28'],
    'h264_nvenc': ['-c:v', 'h264_nvenc', '-preset', 'p1', '-rc', 'vbr', '-cq', '28', '-b:v', '0'],
    'h264_qsv': ['-c:v', 'h264_qsv', '-preset', 'veryfast', '-global_quality', '28'],
    'h264_amf': ['-c:v', 'h264_amf', '-quality', 'speed', '-rc', 'cqp', '-qp_i', '26', '-qp_p', '28'],
    'h264_videotoolbox': ['-c:v', 'h264_videotoolbox', '-q:v', '50'],
}


def file_sig(path):
    st = os.stat(path); return f'{st.st_size}:{int(st.st_mtime)}'


def write_meta(out, meta):
    """atomic; on Windows the replace fails while the server reads the file: a few retries"""
    tmp = out / 'meta.json.tmp'; tmp.write_text(json.dumps(meta, indent=1), encoding='utf-8')
    for k in range(40):
        try: os.replace(tmp, out / 'meta.json'); return
        except PermissionError:
            if k == 39: raise
            time.sleep(0.05)


def probe_media(path):
    """kind (video | image | audio), duration, w, h, fps, has_audio, web (a browser plays it as is), rotation, codecs"""
    ext = Path(path).suffix.lower()
    if ext in IMAGE_EXT:
        from PIL import Image, ImageOps
        with Image.open(path) as im:
            im = ImageOps.exif_transpose(im)
            w, h = im.size; alpha = im.convert('RGBA').getextrema()[3][0] < 255     # see-through pixels (media_clip: not opaque)
        return {'kind': 'image', 'duration': None, 'w': w, 'h': h, 'fps': None, 'has_audio': False, 'web': ext != '.bmp', 'alpha': bool(alpha)}
    from .common import probe
    p = probe(path)
    if p.get('audio_only'):
        return {'kind': 'audio', 'duration': p['dur'], 'w': None, 'h': None, 'fps': None, 'has_audio': True, 'audio_codec': p.get('audio_codec'),
                'web': ext in ('.mp3', '.wav', '.m4a', '.aac', '.ogg', '.opus', '.flac')}
    return {'kind': 'video', 'duration': p['dur'], 'w': p['w'], 'h': p['h'], 'fps': round(p['fps'], 3), 'has_audio': p['has_audio'],
            'codec': p.get('codec'), 'audio_codec': p.get('audio_codec'), 'rotation': p.get('rotation', 0), 'hdr': p.get('hdr'),
            'vfr': p.get('vfr'), 'web': bool(p.get('web')) and (not p['has_audio'] or (p.get('audio_codec') in ('aac', 'mp3', 'opus', 'vorbis', 'flac')))}


def peaks(path, rate=PEAK_RATE, sr=8000):
    """max |sample| per 1/rate s of the first sound track, 0-1, 3 decimals (same as the server's cut waveform)"""
    import numpy as np
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-vn', '-ac', '1', '-ar', str(sr), '-f', 's16le', '-'], capture_output=True)
    x = np.abs(np.frombuffer(r.stdout, np.int16).astype(np.int32))
    per = sr // rate; n = int(math.ceil(len(x) / per))
    if not n: return []
    x = np.pad(x, (0, n * per - len(x)))
    return [round(v, 3) for v in (x.reshape(n, per).max(1) / 32768).tolist()]


def strip_layout(duration, w, h):
    """(frames, frame w, frame h) of a filmstrip"""
    n = max(4, min(STRIP_MAX, int(math.ceil((duration or 1) / 2.5))))
    fh = STRIP_H; fw = max(8, int(round(STRIP_H * (w or 16) / (h or 9) / 2)) * 2)
    return n, fw, fh


def make_strip(path, out, duration, w, h):
    """one JPEG with n frames side by side, frame j at duration * (j + 0.5) / n; one decode"""
    n, fw, fh = strip_layout(duration, w, h)
    d = duration or 1; start = d / n / 2
    fit = f'scale={fw}:{fh}:force_original_aspect_ratio=decrease,pad={fw}:{fh}:(ow-iw)/2:(oh-ih)/2,setsar=1'
    tmp = out.with_suffix('.tmp.jpg')
    cmd = ['ffmpeg', '-v', 'error', '-y', *(['-skip_frame', 'nokey'] if d > STRIP_FULL_DECODE_MAX else []), '-ss', f'{start:.3f}', '-an', '-sn', '-dn',
           '-i', str(path), '-vf', f'fps={n}/{max(0.05, d - start):.3f},{fit},tile={n}x1', '-frames:v', '1', '-q:v', '5', str(tmp)]
    r = subprocess.run(cmd, capture_output=True, text=True, errors='replace')
    if r.returncode != 0 or not tmp.exists(): raise RuntimeError('filmstrip failed: ' + (r.stderr or '').strip()[-300:])
    os.replace(tmp, out)
    return {'file': out.name, 'n': n, 'fw': fw, 'fh': fh}


def proxy_encoder():
    """the encoder the hardware profile measured fastest (no measuring here: libx264 when there is no profile yet)"""
    try:
        from .hw import CACHE
        enc = json.loads(CACHE.read_text()).get('encoder') if CACHE.exists() else None
    except (OSError, ValueError):
        enc = None
    return enc if enc in PROXY_ARGS else 'libx264'


def make_proxy(path, out, info, on_progress=None):
    """small browser-playable H.264 + AAC copy, the file's own timestamps; falls back to libx264 if the hardware encoder fails"""
    from .common import tonemap_chain
    portrait = (info.get('w') or 0) <= (info.get('h') or 0)
    s = f"'trunc(min({PROXY_SHORT},i{'w' if portrait else 'h'})/2)*2'"
    size = f'w={s}:h=-2' if portrait else f'w=-2:h={s}'
    tm = (',' + tonemap_chain({'hdr': info.get('hdr')})) if info.get('hdr') else ''
    tmp = out.with_name('.' + out.name + '.tmp.mp4'); dur = info.get('duration') or 0
    for enc in dict.fromkeys([proxy_encoder(), 'libx264']):
        pix = 'nv12' if enc in ('h264_qsv', 'h264_amf') else 'yuv420p'
        cmd = ['ffmpeg', '-v', 'error', '-y', '-i', str(path), '-map', '0:v:0', '-map', '0:a:0?', '-vf', f'scale={size}{tm},format={pix}',
               *PROXY_ARGS[enc], '-g', str(max(1, int(round(info.get('fps') or 30)))), '-fps_mode', 'passthrough',
               '-c:a', 'aac', '-b:a', '128k', '-ac', '2', '-movflags', '+faststart', '-progress', 'pipe:1', '-nostats', str(tmp)]
        p = subprocess.Popen(cmd, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True, errors='replace')
        last = 0.0
        for line in p.stdout:
            if line.startswith('out_time_us=') and dur > 0 and on_progress:
                v = line.split('=', 1)[1].strip()
                if v.lstrip('-').isdigit():
                    f = min(1.0, int(v) / 1e6 / dur)
                    if f - last >= 0.05: last = f; on_progress(f)
        err = p.stderr.read(); code = p.wait()
        if code == 0 and tmp.exists() and tmp.stat().st_size > 0:
            os.replace(tmp, out); return enc
        tmp.unlink(missing_ok=True)
        log(f'  proxy with {enc} failed: {err.strip()[-200:]}')
    raise RuntimeError('could not make a playable copy of this file')


def prepare(path, out_dir, proxy='auto'):
    path = Path(path); out = Path(out_dir); out.mkdir(parents=True, exist_ok=True)
    t0 = time.perf_counter(); sig = file_sig(path)
    old = {}
    try: old = json.loads((out / 'meta.json').read_text(encoding='utf-8'))
    except (OSError, ValueError): pass
    if old.get('sig') != sig:                                     # another file under this name: its artefacts go
        old = {}
        for n in ('proxy.mp4', 'peaks.json', 'strip.jpg'): (out / n).unlink(missing_ok=True)
    try:
        meta = {**probe_media(path), 'sig': sig, 'state': 'probed'}
    except Exception as ex:
        meta = {'sig': sig, 'state': 'failed', 'error': str(ex)}; write_meta(out, meta); emit('result', ok=False, meta=meta); raise
    # what an earlier (interrupted) run of this same file finished is kept
    if (out / 'proxy.mp4').exists(): meta['proxy'] = old.get('proxy') or {'file': 'proxy.mp4'}
    if (out / 'peaks.json').exists(): meta['peaks'] = {'file': 'peaks.json', 'rate': PEAK_RATE}
    if (out / 'strip.jpg').exists() and meta['kind'] == 'video':
        n, fw, fh = strip_layout(meta['duration'], meta['w'], meta['h']); meta['strip'] = {'file': 'strip.jpg', 'n': n, 'fw': fw, 'fh': fh}
    write_meta(out, meta); emit('stage', stage='probe', meta=meta)
    log(f"media: {path.name}: {meta['kind']}, {meta.get('duration') or 0:.1f} s, {meta.get('w')}x{meta.get('h')}, plays in a browser: {meta.get('web')}")
    want_proxy = meta['kind'] == 'video' and (proxy == 'always' or (proxy == 'auto' and not meta.get('web')))
    if want_proxy and not meta.get('proxy'):
        meta['state'] = 'proxy'; write_meta(out, meta); emit('stage', stage='proxy', msg='making a playable copy')
        enc = make_proxy(path, out / 'proxy.mp4', meta, lambda f: emit('progress', stage='proxy', done=round(f * 100), total=100))
        meta['proxy'] = {'file': 'proxy.mp4', 'encoder': enc}; write_meta(out, meta); emit('stage', stage='proxy-done', meta=meta)
    if meta.get('has_audio') and not meta.get('peaks'):
        pk = peaks(path); (out / 'peaks.json').write_text(json.dumps({'rate': PEAK_RATE, 'peaks': pk}), encoding='utf-8')
        meta['peaks'] = {'file': 'peaks.json', 'rate': PEAK_RATE}; write_meta(out, meta); emit('stage', stage='peaks', meta=meta)
    if meta['kind'] == 'video' and not meta.get('strip'):
        try:
            meta['strip'] = make_strip(path, out / 'strip.jpg', meta['duration'], meta['w'], meta['h']); write_meta(out, meta); emit('stage', stage='strip', meta=meta)
        except RuntimeError as ex:
            log(f'  {ex}')
    meta['state'] = 'ready'; meta['seconds'] = round(time.perf_counter() - t0, 2); write_meta(out, meta)
    emit('result', ok=True, meta=meta)
    return meta


# ---------- sync by sound ----------
SYNC_SR = 4000


def _mono(path, seconds, sr=SYNC_SR):
    import numpy as np
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-vn', '-t', f'{seconds:.1f}', '-ac', '1', '-ar', str(sr),
                        '-af', 'highpass=f=150,lowpass=f=1800', '-f', 'f32le', '-'], capture_output=True)
    x = np.frombuffer(r.stdout, np.float32).astype(np.float64)
    if not len(x): raise RuntimeError(f'{Path(path).name} has no sound to sync with')
    return x - x.mean()


def find_offset(a, b, sr=SYNC_SR, max_offset=600.0):
    """(offset s, confidence 0-1) of signal b against a: b(t + offset) ~ a(t) means b time = a time + offset.
    GCC-PHAT (whitened cross-correlation): sharp peaks even across different microphones and rooms."""
    import numpy as np
    n = 1 << int(math.ceil(math.log2(len(a) + len(b))))
    A = np.fft.rfft(a, n); B = np.fft.rfft(b, n)
    R = B * np.conj(A); R /= np.abs(R) + 1e-12
    f = np.fft.rfftfreq(n, 1 / sr); R[(f < 150) | (f > 1800)] = 0       # the speech band
    r = np.fft.irfft(R, n)
    lim = int(min(max_offset * sr, n // 2 - 1))
    lags = np.concatenate([np.arange(0, lim + 1), np.arange(-lim, 0)])
    vals = np.concatenate([r[:lim + 1], r[n - lim:]])
    k = int(np.argmax(vals)); lag = lags[k]; peak = vals[k]
    # sub-sample peak (parabola through the three samples around it)
    y0, y1, y2 = r[(lag - 1) % n], r[lag % n], r[(lag + 1) % n]
    den = y0 - 2 * y1 + y2; frac = 0.5 * (y0 - y2) / den if abs(den) > 1e-12 else 0.0
    # how much the best match stands out from the next best one (40 ms away or more)
    away = np.abs(lags - lag) > int(0.04 * sr)
    second = float(vals[away].max()) if away.any() else 0.0
    conf = max(0.0, min(1.0, 1 - max(second, 0) / max(peak, 1e-12)))
    # b(t + lag) ~ a(t): b time = a time + lag
    return (lag + frac) / sr, conf


def sync(ref, other, max_offset=600.0, seconds=900.0):
    t0 = time.perf_counter()
    a = _mono(ref, seconds); b = _mono(other, seconds)
    off, conf = find_offset(a, b, SYNC_SR, max_offset)
    res = {'offset': round(off, 4), 'confidence': round(conf, 3), 'seconds': round(time.perf_counter() - t0, 2),
           'meaning': 'other time = reference time + offset'}
    log(f'sync: {Path(other).name} = {Path(ref).name} {off:+.3f} s (confidence {conf:.2f}, {res["seconds"]} s)')
    return res


def main():
    json_cli()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest='cmd', required=True)
    p = sub.add_parser('prepare'); p.add_argument('file'); p.add_argument('out'); p.add_argument('--proxy', default='auto', choices=['auto', 'never', 'always'])
    s = sub.add_parser('sync'); s.add_argument('ref'); s.add_argument('other'); s.add_argument('--max-offset', type=float, default=600.0)
    s.add_argument('--seconds', type=float, default=900.0, help='sound used from each file (from its start)')
    a = ap.parse_args()
    if a.cmd == 'prepare': prepare(a.file, a.out, a.proxy)
    else:
        res = sync(a.ref, a.other, a.max_offset, a.seconds); emit('result', ok=True, **res)


if __name__ == '__main__':
    run_cli(main)
