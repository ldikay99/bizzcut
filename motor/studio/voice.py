"""Voice processing v2: clean, clear, present and loud spoken word from phone recordings on noisy sites.

    python -m studio.voice <in> <out.wav|.m4a|.mp4> [--audio '{"denoise":0.8,"voice_preset":"broadcast"}'] [--lufs -14]

Chain (each stage configurable through the plan-level "audio" dict, see DEFAULTS):
  1 denoise     DeepFilterNet3 neural speech enhancement (noise AND most of the room echo), strength 0..1
  2 dereverb    optional extra late-reverb suppression on top (statistical room model, numpy)
  3 cleanup     4th-order high-pass, tone EQ preset (natural | broadcast | warm | bright | flat)
  4 dynamic EQ  de-plosive (LF bursts), mud (low-mid boom vs presence), de-ess - only acting where needed
  5 leveler     quiet words up (upward), loud words down, pauses never lifted
  6 compressor  smooth second stage (soft knee) for a dense, "radio" voice
  7 level       integrated loudness to the target, look-ahead TRUE-PEAK limiter (4x oversampled)
Video inputs: the video stream is copied, only the audio is replaced.
"""
import argparse, hashlib, json, os, struct, subprocess, sys, time
from pathlib import Path

import numpy as np

from . import voice_dsp as D

SR = 48000
STEREO_DB = 10 * np.log10(2)    # a mono stem played as dual-mono stereo measures +3.01 LU

DEFAULTS = {
    'denoise': 0.8,          # 0 = off, 0.5 = natural (some ambience kept), 0.8 = strong, 1 = studio (everything + post-filter)
    'dereverb': 0.0,         # extra room-tail suppression on top of the denoiser's own (0..1); raise for very echoey rooms
    'voice_preset': 'broadcast',
    'deess': 0.5,            # 0..1
    'deplosive': 0.5,        # 0..1
    'declick': False,        # true = remove clicks/crackle (ffmpeg adeclick; slower, only for damaged recordings)
    'mud': 0.5,              # 0..1 dynamic low-mid cut
    'compress': 0.5,         # 0..1 two-stage: leveler (+2..+8 dB for quiet words) and compressor (ratio 1.5..4.5)
    'pauses': None,          # dB the room noise between words is lowered after compression; None = 4 + 8 * denoise
    'hpf': None,             # Hz; None = preset value
    'voice_lufs': -14.0,     # loudness of the processed voice stem (cut.mp4); the final master sets the delivery level
    'voice_ceiling': -1.5,   # dBTP of the voice stem
}

# tone presets: high-pass (Hz), static EQ [(type, freq, width(q), gain dB)], extra de-ess
PRESETS = {
    'natural':   {'hpf': 70, 'eq': [('equalizer', 3200, 1.0, 1.5), ('highshelf', 10000, 0.7, 1.0)]},
    'broadcast': {'hpf': 80, 'eq': [('lowshelf', 120, 0.7, 1.0), ('equalizer', 250, 1.0, -2.0), ('equalizer', 3300, 0.9, 3.0),
                                    ('highshelf', 10000, 0.7, 2.0)]},
    'warm':      {'hpf': 70, 'eq': [('lowshelf', 160, 0.7, 2.0), ('equalizer', 3000, 1.0, 1.5), ('highshelf', 8000, 0.7, -1.0)], 'deess': 0.15},
    'bright':    {'hpf': 90, 'eq': [('equalizer', 300, 1.0, -3.0), ('equalizer', 4000, 0.9, 4.0), ('highshelf', 10000, 0.7, 3.0)], 'deess': 0.1},
    'flat':      {'hpf': 60, 'eq': []},
}


def settings(audio=None):
    """Plan "audio" dict -> complete, clamped settings (unknown keys ignored)."""
    s = dict(DEFAULTS)
    for k, v in (audio or {}).items():
        if k in s and v is not None: s[k] = v
    for k in ('denoise', 'dereverb', 'deess', 'deplosive', 'mud', 'compress'):
        s[k] = float(min(1.0, max(0.0, float(s[k]))))
    if s['voice_preset'] not in PRESETS: s['voice_preset'] = 'broadcast'
    s['declick'] = bool(s['declick'])
    if s['pauses'] is not None: s['pauses'] = float(min(20.0, max(0.0, float(s['pauses']))))
    s['voice_lufs'] = float(s['voice_lufs']); s['voice_ceiling'] = min(-0.5, float(s['voice_ceiling']))
    return s


def settings_key(s):
    return hashlib.sha1(json.dumps(s, sort_keys=True).encode()).hexdigest()[:10]


# ---------- audio I/O ----------
def load_audio(path, sr=SR, mono=True):
    """Decode any audio/video file to float32 (mono [N] or stereo [N, 2]) at `sr`."""
    pcm = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-vn', '-ac', '1' if mono else '2', '-ar', str(sr),
                          '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    x = np.frombuffer(pcm, np.float32).copy()
    return x if mono else x.reshape(-1, 2)


def save_wav(path, x, sr=SR):
    """32-bit float WAV (keeps intermediate overs intact)."""
    x = np.ascontiguousarray(x, np.float32); ch = 1 if x.ndim == 1 else x.shape[1]; data = x.tobytes()
    hdr = b'RIFF' + struct.pack('<I', 36 + len(data)) + b'WAVEfmt ' + struct.pack('<IHHIIHH', 16, 3, ch, sr, sr * ch * 4, ch * 4, 32)
    Path(path).write_bytes(hdr + b'data' + struct.pack('<I', len(data)) + data)


def ffilter(x, chain, sr=SR):
    """Run a mono float signal through an ffmpeg -af chain (pipes, no files)."""
    r = subprocess.run(['ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(sr), '-ac', '1', '-i', '-', '-af', chain,
                        '-f', 'f32le', '-ar', str(sr), '-ac', '1', '-'], input=np.ascontiguousarray(x, np.float32).tobytes(), capture_output=True)
    if r.returncode: raise RuntimeError('ffmpeg filter failed: ' + r.stderr.decode(errors='ignore')[-800:])
    y = np.frombuffer(r.stdout, np.float32).copy()
    return y[:len(x)] if len(y) >= len(x) else np.pad(y, (0, len(x) - len(y)))


# ---------- denoiser (shared session) ----------
_dfn = {}
GPU_MIN_SECONDS = 300   # a GPU session spends ~30 s compiling the recurrent graph once per process (DirectML,
                        # measured), then runs ~3x faster than the CPU: only worth it for long recordings


def denoiser(log=print, seconds=0.0):
    """Shared DeepFilterNet session. Provider: RS_DENOISE_PROVIDER (cpu | auto) if set; otherwise CPU for short
    clips and the best GPU provider (CUDA / DirectML / CoreML) when the audio is longer than GPU_MIN_SECONDS."""
    from . import voice_dfn
    want = os.environ.get('RS_DENOISE_PROVIDER') or ('auto' if seconds >= GPU_MIN_SECONDS else 'cpu')
    if want not in _dfn:
        if not voice_dfn.ensure_model(log): return None
        threads = int(os.environ.get('RS_AUDIO_THREADS', 0)) or min(4, max(1, (os.cpu_count() or 4) // 4))   # renders run in parallel
        _dfn[want] = voice_dfn.DeepFilterNet(provider=want, threads=threads)
    return _dfn[want]


def _blockwise(fn, x, block=60 * SR, overlap=2 * SR):
    """Apply fn(seg, start) -> (y, flags@100fps or None) on long signals in overlapping blocks (memory stays
    flat), crossfaded across the overlaps."""
    if len(x) <= block + overlap: return fn(x, 0)
    H = SR // 100; y = np.zeros(len(x), np.float32); fl = np.zeros(len(x) // H + 1, bool); s = 0
    while s < len(x):
        a = max(0, s - overlap); b = min(len(x), s + block)
        ys, fs = fn(x[a:b], a)
        if a > 0:   # crossfade across the overlap with the previous block's tail
            w = np.linspace(0, 1, s - a, dtype=np.float32); y[a:s] = y[a:s] * (1 - w) + ys[:s - a] * w
        y[s:b] = ys[s - a:]
        if fs is not None:
            part = fs[(s - a) // H:]; fl[s // H:s // H + len(part)] = part[:len(fl) - s // H]
        s = b
    return y, fl


def eq_chain(s):
    p = PRESETS[s['voice_preset']]; hpf = float(s['hpf'] or p['hpf'])
    c = ['adeclick=w=55:o=75:t=3'] if s.get('declick') else []
    c += [f'highpass=f={hpf:g}:p=2', f'highpass=f={hpf:g}:p=2']                       # 24 dB/oct: rumble, wind, handling
    for kind, f, w, g in p['eq']:
        c.append(f'{kind}=f={f}:t=q:w={w}:g={g}')
    return ','.join(c)


def process(x, audio=None, log=print, info=None):
    """Mono float32 48 kHz voice -> processed voice (mono), at s['voice_lufs'] with true peak <= s['voice_ceiling']."""
    s = settings(audio); t0 = time.perf_counter(); rep = {} if info is None else info; tm = {}
    if len(x) < SR // 2: return x
    # 1-2: neural denoise (+ optional extra dereverb), block-wise for long recordings
    dfn = denoiser(log, len(x) / SR) if s['denoise'] > 0 else None
    if s['denoise'] > 0 and dfn is None: log('  voice: denoiser model unavailable, falling back to ffmpeg afftdn')
    def clean(seg, _a):
        if dfn is not None:
            lim = None if s['denoise'] >= 0.95 else 6 + 30 * s['denoise']               # max attenuation, dB
            seg = dfn.enhance(seg, lim, post_filter=0.02 if s['denoise'] >= 0.95 else 0.0)
        elif s['denoise'] > 0:
            seg = ffilter(seg, f"afftdn=nr={6 + 14 * s['denoise']:.0f}:nf=-50:tn=1")
        fl = D.speech_flags(seg)                     # after denoising, pauses are quiet: energy is a reliable key
        if s['dereverb'] > 0: seg = D.dereverb(seg, s['dereverb'])
        return seg, fl
    y, speech = _blockwise(clean, x); tm['denoise'] = time.perf_counter() - t0
    # 3: high-pass + tone
    t = time.perf_counter(); y = ffilter(y, eq_chain(s))
    # 4: dynamic EQ (plosives, mud, sibilance), 5: leveler
    deess = min(1.0, s['deess'] + PRESETS[s['voice_preset']].get('deess', 0))
    H = SR // 100
    y = _blockwise(lambda seg, a: (D.dynamic_voice_eq(seg, speech[a // H:(a + len(seg)) // H], s['deplosive'], s['mud'], deess, info=rep), None), y)[0]
    c = s['compress']
    if c > 0: y = D.leveler(y, speech, up_db=2 + 6 * c, down_db=1 + 4 * c, info=rep)
    # 6: smooth compressor (threshold 6 dB under the speech level, gain held through pauses)
    if c > 0: y = D.compressor(y, speech, ratio=1.5 + 3 * c, below_db=6.0, info=rep)
    # pauses: compression lifted the residual room noise between words; bring it back down (keyed to the
    # denoiser's speech detection, so word tails and breaths at phrase ends are kept)
    pd = s['pauses'] if s['pauses'] is not None else 4 + 8 * s['denoise']
    if pd > 0: y = D.pause_duck(y, speech, pd)
    tm['dynamics'] = time.perf_counter() - t
    # 7: level + true-peak limiter (the stem is delivered as dual-mono stereo: measured as such)
    t = time.perf_counter(); y = level(y, s['voice_lufs'] - STEREO_DB, s['voice_ceiling'], info=rep); tm['level'] = time.perf_counter() - t
    rep['lufs'] = round(rep['lufs'] + STEREO_DB, 2)
    rep.update(seconds={k: round(v, 2) for k, v in tm.items()}, settings=s,
               denoiser=(dfn.provider if dfn else 'afftdn' if s['denoise'] > 0 else 'off'))
    log(f"  voice v2: {s['voice_preset']}, denoise {s['denoise']:.2f} ({rep['denoiser']}), dereverb {s['dereverb']:.2f}, "
        f"deess {deess:.2f}, compress {c:.2f} -> {rep.get('lufs', 0):.1f} LUFS, TP {rep.get('true_peak', 0):.1f} dBTP  "
        f"[{len(x) / SR:.0f}s audio in {time.perf_counter() - t0:.1f}s: " + ', '.join(f'{k} {v:.1f}s' for k, v in tm.items()) + ']')
    return y


def level(y, target, ceiling, release_db_s=40.0, info=None, two_stage=False, keep_gain=False):
    """Gain to `target` LUFS and true-peak limit at `ceiling` dBTP, re-correcting for the loudness the limiter
    takes. two_stage: slow + fast limiter (for loud masters where the limiter has real work to do).
    keep_gain: info['gain'] = the per-sample gain applied (output = y * gain), for stems that follow the master."""
    g = target - D.loudness(y); env = D.tp_env(y)                                   # the envelope scales with the gain
    for _ in range(4):
        k = 10 ** (g / 20); inf = {'keep_gain': True} if keep_gain else {}
        if two_stage: z = D.two_stage_limit(y * k, env * k, ceiling, info=inf)
        else: z = D.limiter(y * k, ceiling, release_db_s=release_db_s, info=inf, env=env * k)
        lu = D.loudness(z)
        if abs(lu - target) < 0.08: break
        g += target - lu
    # true peak of the result = envelope x applied gain (the gain is smooth), no second oversampling pass
    if info is not None and keep_gain: info['gain'] = (inf.pop('gain') * np.float32(k)) if 'gain' in inf else np.full(len(y), k, np.float32)
    if info is not None: info.update(lufs=round(lu, 2), true_peak=inf.get('tp_est', round(20 * np.log10(env.max() * k + 1e-12), 2)), limiter=inf)
    return z


# ---------- encoding ----------
AUDIO_CODECS = {
    'aac': ['-c:a', 'aac', '-b:a', '{br}'],
    'mp3': ['-c:a', 'libmp3lame', '-b:a', '{br}'],
    'pcm': ['-c:a', 'pcm_s24le'],
    'pcm16': ['-c:a', 'pcm_s16le'],
    'flac': ['-c:a', 'flac', '-sample_fmt', 's32', '-bits_per_raw_sample', '24'],
}


def encode(x, out, codec='aac', bitrate='256k', video=None, sr=SR, mono=False):
    """Write float audio [N] or [N, 2] as AAC (.m4a/.mp4), MP3, PCM WAV (24-bit) or FLAC (24-bit); with `video`,
    mux that file's video stream untouched. Mono input is written as dual-mono stereo unless mono=True."""
    x = np.asarray(x, np.float32)
    ch = 1 if (mono and x.ndim == 1) else 2
    if ch == 2 and x.ndim == 1: x = np.stack([x, x], 1)
    cmd = ['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(sr), '-ac', str(ch), '-i', '-']
    if video: cmd += ['-i', str(video), '-map', '1:v:0', '-map', '0:a:0', '-c:v', 'copy', '-movflags', '+faststart']
    cmd += [a.format(br=bitrate) for a in AUDIO_CODECS[codec]] + ['-ar', str(sr), str(out)]
    r = subprocess.run(cmd, input=np.ascontiguousarray(x).tobytes(), capture_output=True)
    if r.returncode: raise RuntimeError('ffmpeg encode failed: ' + r.stderr.decode(errors='ignore')[-800:])
    return out


def codec_for(path):
    ext = Path(path).suffix.lower()
    return {'.wav': 'pcm', '.mp3': 'mp3', '.flac': 'flac'}.get(ext, 'aac')


def main():
    from .common import emit, json_cli, log
    json_cli()
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('src'); ap.add_argument('dst')
    ap.add_argument('--audio', default='{}', help='JSON settings (keys of DEFAULTS) or a plan.json path')
    ap.add_argument('--lufs', type=float); ap.add_argument('--bitrate', default='256k')
    a = ap.parse_args()
    cfg = json.loads(Path(a.audio).read_text(encoding='utf-8')).get('audio', {}) if a.audio.endswith('.json') else json.loads(a.audio)
    if a.lufs is not None: cfg['voice_lufs'] = a.lufs
    t = time.perf_counter(); x = load_audio(a.src); info = {}
    y = process(x, cfg, log=log, info=info)
    has_video = Path(a.dst).suffix.lower() in ('.mp4', '.mov', '.mkv') and 'video' in subprocess.run(
        ['ffprobe', '-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', a.src], capture_output=True, text=True).stdout
    encode(y, a.dst, codec_for(a.dst), a.bitrate, video=a.src if has_video else None)
    log(f'wrote {a.dst}  ({time.perf_counter() - t:.1f}s)')
    emit('result', ok=True, out=a.dst, lufs=info.get('lufs'), true_peak=info.get('true_peak'), seconds=round(time.perf_counter() - t, 2))


if __name__ == '__main__':
    from .common import run_cli
    run_cli(main)
