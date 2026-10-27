"""Music: analyse tracks (tempo, beats, bars, energy, how much they fight the voice) and arrange one to the edit.

    python -m studio.music rank <folder or files...>             score tracks for a voice-over reel
    python -m studio.music arrange <track> <out.wav> --duration 36.2 --hit 26.53 [--drop 26.0:26.53]

Arrangement (automatic from the plan when `"music": {"file": ...}` is set):
  * picks the start point in the track so a DOWNBEAT lands exactly on the main reveal (`hits`, default: the
    flash/spotlight moment) and the section around it has energy (skips quiet intros)
  * `drops`: the music cuts out just before the reveal and slams back in on the beat (tension -> release)
  * videos longer than the track: the track is extended bar by bar with short crossfades (no audible seams)
  * clean ending: fades over the last bar or cuts on a downbeat with a short tail
Ducking under the voice happens later in studio.master (sidechain), so arrange() outputs the music at unity gain.
"""
import argparse, json, math, subprocess, wave
from pathlib import Path

import numpy as np

SR = 22050          # analysis rate
OUT_SR = 48000


def load(path, sr=SR, mono=True):
    pcm = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(path), '-ac', '1' if mono else '2', '-ar', str(sr), '-f', 'f32le', '-'],
                         capture_output=True).stdout
    x = np.frombuffer(pcm, np.float32)
    return x if mono else x.reshape(-1, 2)


def _stft_mag(x, n=1024, hop=512):
    w = np.hanning(n).astype(np.float32); frames = 1 + max(0, (len(x) - n) // hop)
    idx = np.arange(n)[None, :] + hop * np.arange(frames)[:, None]
    return np.abs(np.fft.rfft(x[idx] * w, axis=1)), hop


def analyse(path):
    """Tempo, beat/downbeat times, per-bar energy and how much energy sits in the voice band."""
    x = load(path); S, hop = _stft_mag(x); fps = SR / hop
    freqs = np.fft.rfftfreq(1024, 1 / SR)
    logS = np.log1p(S * 10)
    flux = np.maximum(np.diff(logS, axis=0), 0).sum(1); flux = np.concatenate([[0], flux])
    flux = (flux - np.convolve(flux, np.ones(16) / 16, 'same')).clip(0)          # onset strength
    # tempo: autocorrelation of the onset envelope, 70-180 BPM, mild preference around 100
    ac = np.correlate(flux, flux, 'full')[len(flux) - 1:]
    lags = np.arange(len(ac)); bpm = 60 * fps / np.maximum(lags, 1)
    ok = (bpm >= 70) & (bpm <= 180)
    score = ac * ok * np.exp(-0.5 * (np.log2(np.maximum(bpm, 1) / 100) / 1.0) ** 2)
    period = int(np.argmax(score)); tempo = 60 * fps / period
    # beat phase: offset maximising onset strength on the grid
    phases = [flux[p::period].sum() for p in range(period)]; ph = int(np.argmax(phases))
    beats = np.arange(ph, len(flux), period) / fps
    # downbeat: of the 4 possible bar phases, the one with most low-end (kick) energy
    low = S[:, freqs < 150].sum(1)
    bi = (beats * fps).astype(int).clip(0, len(low) - 1)
    bar_phase = int(np.argmax([low[bi[k::4]].mean() if len(bi[k::4]) else 0 for k in range(4)]))
    downbeats = beats[bar_phase::4]
    rms = np.sqrt((x[:len(x) // hop * hop].reshape(-1, hop) ** 2).mean(1))
    bar_energy = [float(rms[int(a * fps):int(b * fps)].mean()) if int(b * fps) > int(a * fps) else 0.0
                  for a, b in zip(downbeats[:-1], downbeats[1:])]
    band = S[:, (freqs > 300) & (freqs < 3400)].sum() / max(S.sum(), 1e-9)              # voice band share
    steady = float(np.std(np.diff(beats)) < 0.02) if len(beats) > 2 else 0.0
    return {'file': str(path), 'duration': len(x) / SR, 'tempo': round(tempo, 1), 'beats': beats.round(3).tolist(),
            'downbeats': downbeats.round(3).tolist(), 'bar_energy': [round(v, 5) for v in bar_energy],
            'voice_band': round(float(band), 3), 'beat_strength': round(float(np.mean(phases[ph]) / (np.mean(phases) + 1e-9)), 2),
            'steady': steady}


def rank(paths):
    """Score tracks for sitting under a voice-over: steady strong beat, energetic, not filling the voice band."""
    out = []
    for p in paths:
        a = analyse(p); e = np.array(a['bar_energy'] or [0])
        energy = float(np.median(e)); dyn = float(np.percentile(e, 90) / max(np.percentile(e, 10), 1e-6))
        s = (min(a['beat_strength'], 3) / 3) * 0.4 + (1 - a['voice_band']) * 0.35 + min(energy / 0.12, 1) * 0.15 + (0.1 if 85 <= a['tempo'] <= 135 else 0)
        out.append({'file': Path(p).name, 'score': round(s, 3), 'tempo': a['tempo'], 'beat_strength': a['beat_strength'],
                    'voice_band': a['voice_band'], 'energy': round(energy, 4), 'dynamics': round(dyn, 1), 'duration': round(a['duration'], 1)})
    return sorted(out, key=lambda r: -r['score'])


def _write(path, y, sr=OUT_SR):
    y = np.clip(y, -1, 1)
    with wave.open(str(path), 'wb') as w:
        w.setnchannels(2); w.setsampwidth(2); w.setframerate(sr); w.writeframes((y * 32767).astype(np.int16).tobytes())


def _fade(n, up=True):
    t = np.linspace(0, 1, max(1, n)); f = np.sin(t * math.pi / 2) ** 2
    return (f if up else f[::-1])[:, None]


def arrange(track, out, duration, hits=(), drops=(), fade_in=0.25, ending='fade', info=None, log=print):
    """Write `duration` seconds of `track` arranged to the edit (48 kHz stereo WAV, unity gain)."""
    a = info or analyse(track); y = load(track, OUT_SR, mono=False); sr = OUT_SR
    db = np.array(a['downbeats']); be = np.array(a['bar_energy'] + [a['bar_energy'][-1] if a['bar_energy'] else 0])
    bar = 4 * 60 / a['tempo']; med = float(np.median(be)) if len(be) else 0
    # extend long videos bar by bar (skip intro/outro bars) with 60 ms crossfades
    need = duration + 8 * bar
    if len(y) / sr < need and len(db) > 8:
        body = [k for k in range(len(db) - 1) if be[k] >= 0.6 * med] or list(range(len(db) - 1))
        lo, hi = int(db[body[0]] * sr), int(db[min(body[-1] + 1, len(db) - 1)] * sr); loop = y[lo:hi]; xf = int(0.06 * sr)
        while len(y) / sr < need:
            joint = y[-xf:] * _fade(xf, False) + loop[:xf] * _fade(xf, True)
            y = np.concatenate([y[:-xf], joint, loop[xf:]])
        a = dict(a); bars_extra = np.arange(db[-1] + bar, len(y) / sr, bar); db = np.concatenate([db, bars_extra])
        be = np.concatenate([be, np.full(len(bars_extra), med)])
    main = hits[0] if hits else None
    # start offset: a downbeat on the main hit, an energetic section around it, not starting in a quiet intro
    best, best_s = 0.0, -1e9
    for k, d in enumerate(db):
        off = (d - main) if main is not None else d
        if off < 0 or off + duration > len(y) / sr: continue
        k0 = int(np.searchsorted(db, off)); k1 = int(np.searchsorted(db, off + duration))
        seg = be[k0:k1] if k1 > k0 else be[k0:k0 + 1]
        s = float(np.mean(seg) / (med + 1e-9)) + 0.5 * min(be[min(k0, len(be) - 1)] / (med + 1e-9), 1) - 0.002 * off
        if main is not None:                                     # the reveal should land where the track LIFTS
            kh = int(np.searchsorted(db, off + main - 1e-3)); after = be[kh:kh + 4]; before = be[max(0, kh - 4):kh]
            if len(after) and len(before): s += 1.2 * min(float(np.mean(after) / (np.mean(before) + 1e-9)), 1.6)
        if s > best_s: best, best_s = off, s
    seg = y[int(best * sr):int(best * sr) + int(duration * sr)].copy()
    if len(seg) < int(duration * sr): seg = np.pad(seg, ((0, int(duration * sr) - len(seg)), (0, 0)))
    g = np.ones(len(seg), np.float32)
    fi = int(fade_in * sr); g[:fi] *= _fade(fi)[:, 0]
    for t0, t1 in drops:                                       # cut out before the reveal, slam back on the beat
        i0, i1 = int(t0 * sr), int(t1 * sr); f = int(0.08 * sr)
        g[i0:i0 + f] *= _fade(f, False)[:len(g[i0:i0 + f]), 0]; g[i0 + f:i1] = 0
    end_bar = [d - best for d in db if 0 < d - best <= duration]
    if ending == 'fade':
        n = int(min(2.0, duration * 0.1) * sr); g[-n:] *= _fade(n, False)[:, 0]
    elif end_bar:
        cut = int(end_bar[-1] * sr); tail = int(0.6 * sr); g[cut:cut + tail] *= _fade(min(tail, len(g) - cut), False)[:, 0]; g[cut + tail:] = 0
    seg *= g[:, None]
    _write(out, seg)
    log(f'  music: {Path(track).name} {a["tempo"]} BPM, starts at {best:.2f}s of the track'
        + (f', downbeat on {main:.2f}s' if main is not None else '') + (f', {len(drops)} drop(s)' if drops else ''))
    return {'offset': best, 'tempo': a['tempo']}


def auto_marks(plan):
    """Main reveal(s) from the plan: flash transitions and spotlight titles; one tension drop before the first."""
    hits = sorted({round(float(e.get('at', e['start'])), 3) for e in plan if e['fx'] == 'flash'} |
                  {round(float(e['start']), 3) for e in plan if e['fx'] == 'spotlight'})
    hits = hits[:1] + [h for h in hits[1:] if h - hits[0] > 1.0]
    drops = [(max(0.0, hits[0] - 0.55), hits[0])] if hits else []
    return hits, drops


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    sub = ap.add_subparsers(dest='cmd', required=True)
    r = sub.add_parser('rank'); r.add_argument('paths', nargs='+')
    g = sub.add_parser('arrange'); g.add_argument('track'); g.add_argument('out'); g.add_argument('--duration', type=float, required=True)
    g.add_argument('--hit', type=float, action='append', default=[]); g.add_argument('--drop', action='append', default=[])
    g.add_argument('--ending', default='fade', choices=['fade', 'cut'])
    a = ap.parse_args()
    if a.cmd == 'rank':
        files = [p for x in a.paths for p in (sorted(Path(x).glob('*.mp3')) + sorted(Path(x).glob('*.wav')) if Path(x).is_dir() else [Path(x)])]
        for row in rank(files): print(json.dumps(row))
    else:
        arrange(a.track, a.out, a.duration, a.hit, [tuple(map(float, d.split(':'))) for d in a.drop], ending=a.ending)
