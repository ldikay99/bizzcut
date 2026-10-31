"""Quality checks without listening (the owner's kit checks, measured): what a person rejects by ear, as numbers.

Bank: DRY (no echoes, no reverb tail), ONE sound per file, no clipping, no 'table knock' lows, no aliasing / sting
above 15 kHz, clean fades, no DC, movement = flick (peak early, no whistle), true peak.
Mix: true peak <= the ceiling, no clipping, no 3 s stretch above -20 LUFS (under a voice), nothing stinging above
16 kHz, a sane density, and every sound anchored to its frame (the offset between the event and the sound's peak).
"""
import numpy as np

from . import dsp
from .bank import BANK, LONG, RECIPE, TEXTURE, read_wav, vetoed
from .presets import CEILING_DBTP

SR = 48000
LOWS_MAX = {'click': 5, 'tick': 5, 'key': 8, 'pick': 5, 'drop': 8, 'card': 45, 'stamp': 70, 'tap': 25,   # % energy < 300 Hz
            'whoosh': 25}   # the low 'whum' of air moved by a body (real passes: a third of their energy under 150 Hz)
LOWS_DEFAULT = 15
from .designs import LOWS_MAX as _MORE_LOWS  # noqa: E402
LOWS_MAX.update(_MORE_LOWS)
HIGHS_MAX = -15          # dB of energy above 15 kHz (more stings or chirps; the approved kit hook measures -18 dB)
SHORT_TERM_MAX = -20     # LUFS, 3 s windows: effects sit under a voice of ~-16 LUFS
DENSITY_MAX = 8          # loose one-shots per second (designed series not counted); more is a machine gun
TAIL_MAX_MS = 450        # -50 dB point after the peak
# struck instruments ring by nature (a mallet note, a notification): their own decay, not a reverb tail
TAIL_MAX = {'notify': 900, 'success': 1000, 'reveal': 900, 'mallet': 900, 'chime': 1100, 'ring': 800, 'answer': 650}
TAIL_MAX['scan'] = 600   # a beam sweeping across: it fades out as it rose in
RISE_MAX_MS = {'whip': 45, 'swish': 70, 'whoosh': 130}   # movement: the approach before the peak (-30 dB -> peak)
AIR = {'whip', 'swish', 'whoosh', 'send', 'scan', 'swoosh_up', 'swoosh_down'}   # sounds made of moving air / noise
WHISTLE_MAX = 15        # dB a narrow peak may stand over its half-octave neighbourhood (whistle_db)
FRAME = 1 / 30


def analyse(y, win=240):
    """(ms to -30 dB, ms to -50 dB after the peak, echoes: re-rises >= 6 dB above -30 dB after falling). win: the
    envelope's RMS window (5 ms; 15 ms for sounds made of air noise, whose own grain moves a 5 ms envelope by 6 dB
    while a delayed copy of them would still show at 15 ms)."""
    db = dsp.env_db(y, win); ip = int(np.argmax(db))
    t30 = next((i for i in range(ip, len(db)) if db[i] < -30), len(db)) - ip
    t50 = next((i for i in range(ip, len(db)) if db[i] < -50), len(db)) - ip
    echoes, low = 0, 0.0
    for i in range(ip + 240, min(len(db), ip + t50 + 1)):
        low = min(low, db[i])
        if db[i] > -30 and db[i] - low > 6:
            echoes += 1; low = db[i]
    return t30 / SR * 1000, t50 / SR * 1000, echoes


def hits(y):
    """Separate sounds in a file: the 10 ms envelope falls under -30 dB of the peak for >= 8 ms and rises again above
    -15 dB. The natural ripples of a bubble do not count."""
    db = dsp.env_db(y, 480)
    n, down, low = 0, True, 0
    for v in db:
        if v < -30:
            low += 1
            if low >= int(0.008 * SR): down = True
        else: low = 0
        if down and v > -15: n += 1; down = False
    return n


def whistle_db(y):
    """How far the strongest NARROW peak stands over its own neighbourhood (+-half an octave), on a Welch-averaged
    spectrum (1024-point frames) between 200 Hz and 16 kHz: a whistle is a thin tone sticking out of the air; the wide
    resonant body every real whoosh has, or its spectral tilt, is not."""
    y = np.asarray(y, np.float64); nf = 1024
    if len(y) < nf: y = np.pad(y, (0, nf - len(y)))
    fr = np.lib.stride_tricks.sliding_window_view(y, nf)[::nf // 4] * np.hanning(nf)
    P = (np.abs(np.fft.rfft(fr, axis=1)) ** 2); w = P.sum(1); P = P[w >= w.max() * 1e-3].mean(0) + 1e-20
    f = np.fft.rfftfreq(nf, 1 / SR); L = 10 * np.log10(P); best = 0.0
    for i in np.nonzero((f > 200) & (f < 16000))[0]:
        nb = (f >= f[i] / 2 ** 0.5) & (f <= f[i] * 2 ** 0.5)
        best = max(best, float(L[i] - np.median(L[nb])))
    return round(best, 1)


def spectrum(y):
    S = np.abs(np.fft.rfft(y * np.hanning(len(y)))) ** 2; f = np.fft.rfftfreq(len(y), 1 / SR)
    return S, f


def check_sound(name, y, kind=None):
    """Numbers and problems of one bank one-shot."""
    kind = kind or name.rsplit('_', 1)[0]
    S, f = spectrum(y); tot = S.sum() + 1e-20
    m = dict(name=name, kind=kind, ms=round(len(y) / SR * 1000, 1),
             lows_pct=round(float(S[f < 300].sum() / tot * 100), 1),
             highs_db=round(float(10 * np.log10(S[f > 15000].sum() / tot + 1e-12)), 1),
             peak_db=round(float(20 * np.log10(np.abs(y).max() + 1e-12)), 2),
             true_peak_db=round(dsp.true_peak_db(y), 2), dc=round(float(y.mean()), 5))
    bad = []
    if kind != 'typing':
        t30, t50, ec = analyse(y, 720 if kind in AIR else 240); g = hits(y)
        m.update(t30_ms=round(t30), t50_ms=round(t50), echoes=ec, hits=g)
        if kind not in LONG:
            if ec and kind not in TEXTURE: bad.append(f'echoes={ec}')     # a designed gesture's notes are not echoes
            if t50 > TAIL_MAX.get(kind, TAIL_MAX_MS): bad.append(f'tail {t50:.0f} ms')
            if g != 1 and kind not in TEXTURE: bad.append(f'{g} sounds')
            if m['lows_pct'] > LOWS_MAX.get(kind, LOWS_DEFAULT): bad.append(f"lows {m['lows_pct']:.0f}%")
        if abs(y[0]) > 0.003 or abs(y[-1]) > 0.003: bad.append('no fade')
        if kind in RISE_MAX_MS:
            # a pass-by has an approach (its Doppler rise), never a swell: the -30 dB -> peak rise stays short
            env = 20 * np.log10(np.convolve(np.abs(y), np.ones(96) / 96, 'same') + 1e-9); ip = int(np.argmax(env))
            rise = (ip - int(np.argmax(env > env[ip] - 30))) / SR * 1000; m['rise_ms'] = round(rise)
            if rise > RISE_MAX_MS[kind]: bad.append(f'swell (rise {rise:.0f} ms)')
            m['tonal_db'] = whistle_db(y)
            if m['tonal_db'] > WHISTLE_MAX: bad.append('whistles')
    if m['true_peak_db'] > -1.0: bad.append(f"true peak {m['true_peak_db']:.1f} dBTP")
    if m['highs_db'] > HIGHS_MAX: bad.append(f"stings: >15 kHz {m['highs_db']:.0f} dB")
    if abs(m['dc']) > 1e-3: bad.append('DC')
    m['problems'] = bad
    return m


def check_bank(folder=BANK):
    """Every bank file -> rows of numbers + problems; plus the rule that one recorded source never serves two types."""
    import json
    from pathlib import Path
    folder = Path(folder); rows = []
    vet = vetoed(folder)
    for p in sorted(folder.glob('*.wav'), key=lambda p: (p.stem.rsplit('_', 1)[0], int(p.stem.rsplit('_', 1)[1]))):
        r = check_sound(p.stem, read_wav(p)); r['vetoed'] = p.stem in vet; rows.append(r)
    origin = json.loads((folder / 'ORIGIN.json').read_text(encoding='utf-8')) if (folder / 'ORIGIN.json').exists() else {}
    used = {}
    for k, o in origin.items():
        if o.startswith('cc0:'): used.setdefault(o, set()).add(k.rsplit('_', 1)[0])
    shared = {o: sorted(t) for o, t in used.items() if len(t) > 1}
    missing = [k for k in RECIPE if not any(r['kind'] == k for r in rows)]
    return {'rows': rows, 'failed': sum(bool(r['problems']) for r in rows) + bool(shared) + len(missing),
            'shared_sources': shared, 'missing_types': missing}


def resample_test():
    """The mixer's pitch shift must leave no images: a 9 kHz tone raised 2 semitones, energy away from the new tone
    (linear interpolation leaves -30 / -40 dB; band-limited resampling far under -60 dB)."""
    t = np.arange(SR // 2) / SR; y = (0.5 * np.sin(2 * np.pi * 9000 * t)).astype(np.float32)
    y[:480] *= np.linspace(0, 1, 480); y[-480:] *= np.linspace(1, 0, 480)
    z, f2 = dsp.pitch(y, 2.0)
    S, f = spectrum(z[2000:-2000]); target = 9000 * f2
    out = S[np.abs(f - target) > 300].sum() / S.sum()
    return float(10 * np.log10(out + 1e-15))


def check_mix(st, sounds=None, ceiling=CEILING_DBTP, fps=30.0):
    """A mixed sfx track [N, 2] (+ the placed sounds of engine.mix): numbers and problems."""
    st = np.asarray(st, np.float32); m = st.mean(1) if st.ndim > 1 else st
    tp = dsp.true_peak_db(st); pk = float(20 * np.log10(np.abs(st).max() + 1e-12))
    lufs = dsp.loudness(st); short = dsp.short_term_max(st)
    S, f = spectrum(m) if len(m) > 64 else (np.ones(2), np.ones(2))
    highs = float(10 * np.log10(S[f > 16000].sum() / (S.sum() + 1e-20) + 1e-12))
    bad = []
    if tp > ceiling + 0.1: bad.append(f'true peak {tp:.1f} dBTP')
    if pk >= -0.1: bad.append('clipping')
    if short > SHORT_TERM_MAX: bad.append(f'a 3 s stretch reaches {short:.1f} LUFS (competes with the voice)')
    if highs > HIGHS_MAX: bad.append(f'>16 kHz {highs:.0f} dB')
    r = dict(lufs=round(lufs, 1), short_term_max=round(short, 1), true_peak_db=round(tp, 2), peak_db=round(pk, 2), highs_db=round(highs, 1))
    if sounds is not None:
        ts = np.array([s['t'] for s in sounds if not s.get('serie') and s['type'] != 'typing'])
        dens = max((int(np.sum((ts >= t) & (ts < t + 1))) for t in np.arange(0, len(m) / SR, 0.25)), default=0)
        r['density_max'] = dens
        if dens > DENSITY_MAX: bad.append(f'density {dens} hits in 1 s')
        # sync, measured on the audio: the anchor of what sounds within 40 ms of each event (bank.anchor: where the
        # sound first comes within 1.5 dB of its loudest point) vs the event time; sounds with no other within 80 ms
        from .bank import anchor
        tt = sorted(s['t'] for s in sounds if s['type'] != 'typing'); off = []
        for s in sounds:
            if s['type'] == 'typing': continue
            if sum(abs(u - s['t']) < 0.08 for u in tt) > 1: continue
            if any(o['type'] == 'typing' and o['t'] - 0.08 < s['t'] < o['t'] + o.get('dur', 0.5) + 0.12 for o in sounds): continue
            a, b = int((s['t'] - 0.04) * SR), int((s['t'] + 0.04) * SR)
            if a < 0 or b > len(m): continue
            off.append(abs((a + anchor(m[a:b])) / SR - s['t']))
        if off:
            off = np.array(off); r['sync_median_ms'] = round(float(np.median(off) * 1000), 2)
            r['sync_max_ms'] = round(float(off.max() * 1000), 2); r['sync_in_frame_pct'] = round(float(np.mean(off <= 1 / fps) * 100), 1)
            if r['sync_in_frame_pct'] < 100: bad.append('sync')
    r['problems'] = bad
    return r
