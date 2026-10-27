"""Final audio master for the whole mix (voice + sound effects + music): loud, compact, clean.

    python -m studio.master <video> <out.mp4> [--target -10] [--ceiling -1] [--sfx sfx.wav] [--music song.mp3]

Chain
  voice   gentle downward expander keyed to the measured noise floor (pauses get quieter, so raising the level
          does not raise the room noise), then into the mix
  mix     voice + SFX bus (+ music ducked under the voice by sidechain)
  glue    2.5:1 compressor (slow-ish) so voice and effects sit together
  level   measured (EBU R128), then gain to the target loudness
  limit   brickwall limiter at the ceiling; if the limiter ate loudness, one corrective pass
Targets: -10 LUFS = loud social (default), -12 = balanced, -14 = platform reference / long-form YouTube.
The ceiling (default -1 dBFS) keeps peaks between about -3 and 0 dB without clipping after AAC encoding.
"""
import argparse, json, re, subprocess, tempfile, time
from pathlib import Path

import numpy as np

from .common import run

PRESETS = {'loud': -10.0, 'social': -12.0, 'reference': -14.0}


def noise_and_speech(path):
    """(noise floor dBFS, speech level dBFS) of a file's audio from 50 ms RMS windows."""
    pcm = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-vn', '-ac', '1', '-ar', '16000', '-f', 's16le', '-'], capture_output=True).stdout
    x = np.frombuffer(pcm, np.int16).astype(np.float32) / 32768
    if len(x) < 1600: return -60.0, -20.0
    w = 800; n = len(x) // w; rms = np.sqrt((x[:n * w].reshape(n, w) ** 2).mean(1) + 1e-12)
    db = 20 * np.log10(rms)
    return float(np.percentile(db, 10)), float(np.percentile(db, 90))


def integrated(path):
    """Integrated loudness (LUFS) and true peak (dBTP) via ffmpeg ebur128."""
    err = subprocess.run(['ffmpeg', '-v', 'info', '-nostats', '-i', str(path), '-vn', '-af', 'ebur128=peak=true', '-f', 'null', '-'],
                         capture_output=True, text=True, errors='ignore').stderr
    summ = err[err.rfind('Summary:'):]
    i = re.search(r'I:\s*(-?[\d.]+) LUFS', summ); tp = re.search(r'Peak:\s*(-?[\d.]+) dBFS', summ)
    return (float(i.group(1)) if i else -70.0), (float(tp.group(1)) if tp else 0.0)


def mix_graph(has_sfx, has_music, gate_thr, music_db=-22.0, duck=4.0, carve=4.0):
    """filter_complex for inputs [0]=voice, [1]=sfx, [2]=music -> [mix] (pre-level)."""
    p = [f'[0:a]aformat=sample_rates=48000:channel_layouts=stereo,'
         f'agate=threshold={gate_thr:.5f}:ratio=2:range=0.25:attack=8:release=250:knee=4'
         + (',asplit=2[voice][key]' if has_music else '[voice]')]
    ins = ['[voice]']
    if has_sfx: p.append('[1:a]aformat=sample_rates=48000:channel_layouts=stereo[fx]'); ins.append('[fx]')
    if has_music:
        mi = 2 if has_sfx else 1
        # music: make room for the voice (dip the 1-4 kHz presence band) so it can sit louder without masking words,
        # then duck it under the voice - `duck` = ratio (4 = felt under the voice, 8 = almost gone while talking)
        carve_f = f'equalizer=f=2500:t=q:w=1.3:g=-{carve:.1f},' if carve > 0 else ''
        p.append(f'[{mi}:a]aformat=sample_rates=48000:channel_layouts=stereo,{carve_f}volume={music_db}dB[mus]')
        p.append(f'[mus][key]sidechaincompress=threshold=0.05:ratio={duck:.1f}:attack=30:release=400:knee=4[duck]'); ins.append('[duck]')
    p.append(''.join(ins) + f'amix=inputs={len(ins)}:normalize=0:duration=first,'
             'acompressor=threshold=-20dB:ratio=2.5:attack=12:release=180:knee=6:makeup=1[mix]')
    return ';'.join(p)


def master(voice_src, out_audio, sfx=None, music=None, target=-10.0, ceiling=-1.0, music_db=-22.0, duck=4.0, carve=4.0, log=print):
    """Write the mastered stereo mix to out_audio (.m4a/.wav). Returns (LUFS, peak)."""
    t0 = time.perf_counter(); tmp = Path(tempfile.mkdtemp(prefix='rs_master_'))
    nf, sp = noise_and_speech(voice_src)
    gate_db = min(sp - 12, max(nf + 6, -60))                   # between room noise and speech
    ins = ['-i', str(voice_src)] + (['-i', str(sfx)] if sfx else []) + (['-stream_loop', '-1', '-i', str(music)] if music else [])
    pre = tmp / 'pre.wav'
    run(['ffmpeg', '-v', 'error', '-y', *ins, '-filter_complex', mix_graph(bool(sfx), bool(music), 10 ** (gate_db / 20), music_db, duck, carve),
         '-map', '[mix]', '-c:a', 'pcm_f32le', str(pre)])
    lufs0, _ = integrated(pre); gain = target - lufs0; lim = 10 ** ((ceiling - 0.4) / 20)   # 0.4 dB margin for AAC overs
    for attempt in range(3):
        chain = f'volume={gain:.2f}dB,alimiter=limit={lim:.4f}:attack=2:release=60:level=false:asc=1'
        run(['ffmpeg', '-v', 'error', '-y', '-i', str(pre), '-af', chain, '-ar', '48000',
             *(['-c:a', 'aac', '-b:a', '256k'] if str(out_audio).endswith(('.m4a', '.aac', '.mp4')) else ['-c:a', 'pcm_s16le']), str(out_audio)])
        lufs, peak = integrated(out_audio)                       # peak = TRUE peak (what a phone's decoder can reach)
        if peak > ceiling + 0.5:                                 # never let the voice go over 0 dB: tighten and redo
            lim *= 10 ** ((ceiling - peak - 0.2) / 20); continue
        if lufs >= target - 0.6 or attempt: break
        gain += min(3.0, target - lufs)                         # limiter ate loudness: push once more
    for f in tmp.iterdir(): f.unlink()
    tmp.rmdir()
    log(f'  master: noise floor {nf:.0f} dBFS, gate {gate_db:.0f} dBFS, mix {lufs0:.1f} -> {lufs:.1f} LUFS, peak {peak:.1f} dBFS '
        f'(target {target}, ceiling {ceiling})  {time.perf_counter() - t0:.1f}s')
    return lufs, peak


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('video'); ap.add_argument('out')
    ap.add_argument('--target', default='loud', help='LUFS number or preset: loud (-10), social (-12), reference (-14)')
    ap.add_argument('--ceiling', type=float, default=-1.0); ap.add_argument('--sfx'); ap.add_argument('--music')
    ap.add_argument('--music-db', type=float, default=-22.0)
    a = ap.parse_args(); target = PRESETS.get(a.target, None) or float(a.target)
    tmp = Path(tempfile.mkdtemp(prefix='rs_m_')); aud = tmp / 'a.m4a'
    master(a.video, aud, a.sfx, a.music, target, a.ceiling, a.music_db)
    has_v = 'video' in run(['ffprobe', '-v', 'error', '-show_entries', 'stream=codec_type', '-of', 'csv=p=0', a.video]).stdout
    if has_v: run(['ffmpeg', '-v', 'error', '-y', '-i', a.video, '-i', str(aud), '-map', '0:v', '-map', '1:a', '-c', 'copy', '-movflags', '+faststart', a.out])
    else: Path(a.out).write_bytes(aud.read_bytes())
    aud.unlink(); tmp.rmdir(); print('wrote', a.out)
