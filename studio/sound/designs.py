"""More sound types for the bank, made from scratch in code (studio/sound/forge.py): the soft, short, mid-register
sounds of edits cut to music, which the first bank did not cover.

  pop_soft      a soft rounded mid pop (a 20-40 ms soft onset, a real ring-down, air in the tone): chips, rows, bubbles
  knock         a struck wooden / plastic body (a material's modes, a grain of weak modes, a contact pulse, the table)
  cut_hit       a short sub hit with a kick, a punch or a short rumble: a hard cut, a reveal
  mallet        one gated mallet note: glockenspiel doubled an octave under, celesta, marimba, a felt pluck
  chime         a quick run of mallet notes in a scale (up, down, an arc), the last one accented
  drip          a water drop: a bubble whose pitch rises as the cavity closes, a smaller bubble, the splash
  swell         a reverse cymbal / reverse swell rising into its peak, then stopping just after it
  glitch        a digital glitch that hits first: crushed noise and stepped square chirps in accelerating bursts
  whoosh_thump  a big low air pass that lands with a thump: a scene or section change

Every design is f(rng, v) -> mono float at 48 kHz (v = variation 0..4) and goes through the bank's recipe chain
(filters, dry, level) and its quality checks like the first types. extend(...) adds them to the bank, the mix profile,
the event vocabulary and the quality limits.
"""
import numpy as np

from . import forge as F

SR = F.SR
t_of, n_of = F.t_of, F.n_of


# ================================================================== pop_soft
POP_BASE = dict(f0=370.0, bend=0.7, ptau=0.0075, onset=0.0236, curve=2.45, hold=0.0147, tau=0.041, dcurve=2.12, h2=0.57,
                h3=0.35, hdec=1.0, inh=0.0, m2=0.66, m2r=1.72, m2dec=1.43, breath=-14.0, bq=3.6, bdec=0.6, puff=-40.0,
                puff_hz=4270.0, puff_ms=2.7, thump=-15.7, thump_f=129.0, click=-60.0, click_hz=3500.0, hp=112.0, lp=3530.0,
                room=0.15, rt=0.1, jit=0.5)
POP = [
    {},                                                                                    # the typical soft pop
    dict(f0=466.16, bend=3.0, ptau=0.03),                                                  # a step up, falling in
    dict(f0=357.1, bend=9.0, ptau=0.03, onset=0.025, curve=2.0, hold=0.0062, tau=0.026, dcurve=1.4, h2=0.61, h3=0.17,
         hdec=1.63, m2=0.79, m2r=3.69, m2dec=2.68, breath=-13.8, bq=7.0, bdec=0.4, thump=-8.0, thump_f=76.0, hp=95.0,
         lp=9000.0, room=0.115, rt=0.093),                                                 # a rounder boop falling 9 st
    dict(f0=622.5, bend=-1.0, ptau=0.08, onset=0.035, curve=2.5, hold=0.0024, tau=0.033, dcurve=1.84, h2=0.54, h3=0.11,
         hdec=1.05, inh=0.026, m2=0.27, m2r=4.5, m2dec=1.0, breath=-12.0, bq=3.2, bdec=0.54, puff=-16.0, puff_hz=4500.0,
         puff_ms=1.0, thump=-46.0, click=-14.0, click_hz=5000.0, hp=68.0, lp=9000.0, room=0.0),   # a mid pop with a lip
    dict(f0=520.0, bend=5.0, ptau=0.012, onset=0.018, tau=0.035, h2=0.4, h3=0.2, m2=0.4, m2r=2.3, breath=-16.0,
         thump=-20.0, thump_f=110.0, lp=5000.0),                                           # a lighter pop falling in
]


def _pop_one(p, r, n, f0, tau):
    t = t_of(n); e = F.env(t, p['onset'], tau, p['hold'], p['curve'], p['dcurve'])
    f = F.glide(t, f0, p['bend'], p['ptau']); s = p['inh']
    parts = [(2.0 * (1 + s), p['h2'], p['hdec']), (3.0 * (1 + 2 * s), p['h3'], p['hdec'] * 1.5)]
    if p['m2'] > 0: parts.append((p['m2r'], p['m2'], p['m2dec']))
    y = F.tone(f, r, parts, e)
    if p['breath'] > -59: y = y + 10 ** (p['breath'] / 20) * F.follow_noise(n, r, f, p['bq'], e ** p['bdec'])
    return y


def pop_soft(rng, v):
    p = {**POP_BASE, **POP[v % len(POP)]}; j = p['jit'] * rng.standard_normal(3)
    p.update(f0=p['f0'] * np.exp(0.02 * j[0]), tau=p['tau'] * np.exp(0.08 * j[1]), onset=p['onset'] * np.exp(0.1 * j[2]))
    n = n_of(min(0.8, p['onset'] + p['hold'] + 7.0 * p['tau'] + 0.01))
    y = _pop_one(p, rng, n, p['f0'], p['tau']); pk = np.abs(y).max() + 1e-12
    if p['puff'] > -59:
        y += pk * 10 ** (p['puff'] / 20) * F.burst(n, rng, p['puff_hz'] / 2.2, p['puff_hz'] * 2.2, p['puff_ms'] / 1000, rise=max(0.0006, 0.3 * p['onset']))
    if p['thump'] > -59:
        y += pk * 10 ** (p['thump'] / 20) * F.thump(n, p['thump_f'], max(0.012, 0.6 * p['tau']), rise=max(0.002, 0.5 * p['onset']))
    if p['click'] > -59:
        y += pk * 10 ** (p['click'] / 20) * F.burst(n, rng, p['click_hz'] / 1.6, p['click_hz'] * 1.6, 0.0008)
    return F.finish(y, rng, hp=p['hp'], lp=p['lp'], room_wet=p['room'], rt60=p['rt'])


# ================================================================== knock
MATS = {   # (ratio, amplitude, decay multiplier), lowest mode = f1
    'block': [(1.0, 1.0, 1.0), (1.48, 0.55, 0.6), (2.15, 0.45, 0.45), (3.4, 0.25, 0.3), (4.6, 0.12, 0.2)],
    'shell': [(1.0, 0.7, 1.0), (1.31, 1.0, 0.8), (1.77, 0.8, 0.6), (2.43, 0.6, 0.5), (3.1, 0.4, 0.35), (4.2, 0.25, 0.25), (5.6, 0.15, 0.2)],
    'tok': [(1.0, 1.0, 1.0), (2.7, 0.15, 0.3), (5.1, 0.05, 0.15)],
    'desk': [(1.0, 1.0, 1.0), (1.9, 0.6, 0.5), (2.8, 0.5, 0.4), (4.4, 0.3, 0.25), (6.3, 0.15, 0.15)],
}
KNOCK_BASE = dict(mat='block', f1=620.0, decay=0.03, slope=0.6, tilt=0.0, cloud=-60.0, cloud_hi=4.0, cloud_dec=0.8, jitter=0.006,
                  bend=0.05, bend_ms=4.0, contact=0.0012, grit=0.4, noise=-18.0, noise_hz=1800.0, noise_ms=1.5,
                  body=-20.0, body_f=140.0, body_ms=15.0, hp=70.0, lp=8000.0, room=0.08, rt=0.12, jit=0.5)
KNOCK = [
    dict(f1=400.0, decay=0.00898, slope=1.4, tilt=0.4048, cloud=-9.5, cloud_hi=6.712, cloud_dec=0.8552, jitter=0.01331, bend=2.919,
         bend_ms=3.488, contact=0.00076, grit=0.6466, noise=0.0, noise_hz=300.0, noise_ms=0.3, body=-11.36, body_f=102.0,
         body_ms=4.521, hp=107.2, lp=11000.0, room=0.1648, rt=0.1519, jit=0.1328),                        # a wooden block
    dict(mat='shell', f1=1600.0, decay=0.0042, slope=1.2, tilt=0.24, cloud=-30.0, cloud_hi=6.5, cloud_dec=0.56, bend=0.5,
         bend_ms=3.0, contact=0.0009, grit=0.9, noise=-24.0, noise_hz=2500.0, noise_ms=1.0, body=-48.0, hp=150.0,
         lp=9000.0, room=0.03, rt=0.085, jit=0.26),                                                         # a plastic case
    dict(f1=1055.0, decay=0.00446, slope=0.99, tilt=0.43, cloud=-50.0, cloud_hi=10.0, cloud_dec=0.44, jitter=0.012, bend=4.0,
         bend_ms=1.0, contact=0.0015, grit=1.0, noise=-21.0, noise_hz=1316.0, noise_ms=3.0, body=-50.0, hp=95.0, lp=5813.0,
         room=0.03, rt=0.08, jit=0.2),                                                                      # a bright snap
    dict(mat='desk', f1=699.2, decay=0.02025, slope=0.552, tilt=0.083, cloud=-0.84, cloud_hi=5.867, cloud_dec=0.9966,
         jitter=0.01775, bend=2.157, bend_ms=40.0, contact=0.00066, grit=0.894, noise=0.0, noise_hz=1279.0, noise_ms=6.0,
         body=-2.0, body_f=110.0, body_ms=18.0, hp=70.0, lp=4889.0, room=0.09, rt=0.18, jit=0.86),         # a knuckle on a desk
    dict(mat='tok', f1=537.0, decay=0.005, slope=0.0, tilt=0.5245, cloud=-50.0, cloud_hi=4.0, cloud_dec=1.394, jitter=0.014,
         bend=1.762, bend_ms=9.2, contact=0.00244, grit=0.67, noise=-27.0, noise_hz=2665.0, noise_ms=3.25, body=-15.67,
         body_f=179.5, body_ms=4.7, hp=169.2, lp=7249.0, room=0.03, rt=0.2, jit=0.87),                       # a temple block tok
]


def _knock_hit(p, r, n):
    f1 = p['f1']; fr, am, ta = [], [], []
    for q, a, dm in MATS[p['mat']]:
        f = f1 * q
        if f >= 0.42 * SR: continue
        fr.append(f); am.append(a * q ** p['tilt']); ta.append(max(0.0008, p['decay'] * dm * q ** -p['slope']))
    y = F.modes(n, r, fr, am, ta, jitter=p['jitter'], bend=p['bend'], bend_tau=p['bend_ms'] / 1000)
    if p['cloud'] > -59:                                          # the grain: many weak modes over the main ones
        rc = np.random.default_rng(r.integers(1 << 31)); hi = min(f1 * p['cloud_hi'], 0.4 * SR)
        fc = np.exp(rc.uniform(np.log(1.1 * f1), np.log(max(hi, 1.2 * f1)), 28))
        tc = np.maximum(0.0008, p['decay'] * p['cloud_dec'] * (fc / f1) ** -p['slope'])
        ac = rc.uniform(0.3, 1.0, 28) * (fc / f1) ** (p['tilt'] - 0.5)
        c = F.modes(n, rc, fc, ac, tc, bend=p['bend'], bend_tau=p['bend_ms'] / 1000)
        y = F.peak1(y) + 10 ** (p['cloud'] / 20) * F.peak1(c)
    y = F.peak1(F.strike(y, r, p['contact'], p['grit'])[:n])
    if p['noise'] > -59:
        hz = p['noise_hz']; y += 10 ** (p['noise'] / 20) * F.burst(n, r, hz / 2.0, hz * 2.0, p['noise_ms'] / 1000, rise=0.0002)
    return y


def knock(rng, v):
    p = {**KNOCK_BASE, **KNOCK[v % len(KNOCK)]}; j = p['jit'] * rng.standard_normal(3)
    p.update(f1=p['f1'] * np.exp(0.02 * j[0]), decay=p['decay'] * np.exp(0.1 * j[1]), contact=p['contact'] * np.exp(0.15 * j[2]))
    ring = p['decay'] * max(dm * q ** -p['slope'] for q, _, dm in MATS[p['mat']])
    n = n_of(min(0.6, 7.0 * max(ring, p['body_ms'] / 1000 if p['body'] > -59 else 0.0) + 0.02))
    y = _knock_hit(p, rng, n)
    if p['body'] > -59:
        y += 10 ** (p['body'] / 20) * F.thump(n, p['body_f'] * (1 + 0.03 * rng.standard_normal()), p['body_ms'] / 1000, rise=0.001)
    return F.finish(y, rng, hp=p['hp'], lp=p['lp'], room_wet=p['room'], rt60=p['rt'])


# ================================================================== cut_hit
HIT = [
    dict(length=0.36, sub_f0=224.8, sub_f1=45.69, sub_glide=0.04827, sub_attack=0.01613, sub_t20=0.06, sub_drive=0.62, kick=0.6151,
         kick_f0=174.9, kick_f1=92.57, kick_tau=0.0083, kick_decay=0.2089, click=0.1667, click_f=1226.0, click_ms=2.5, punch=1.069,
         punch_f=374.4, punch_decay=0.1464, rumble=0.0, air=0.0, room=0.056),                                # a sub hit with a kick
    dict(length=0.5, sub_f0=176.6, sub_f1=37.04, sub_glide=0.1106, sub_attack=0.0077, sub_t20=0.056, sub_drive=0.31, kick=1.025,
         kick_f0=363.2, kick_f1=108.2, kick_tau=0.0099, kick_decay=0.03626, click=0.1688, click_f=2440.0, click_ms=5.9, punch=1.077,
         punch_f=437.1, punch_decay=0.04711, rumble=0.0, air=0.0, room=0.016),                               # kick-led
    dict(length=0.32, sub_f0=144.2, sub_f1=47.8, sub_glide=0.06248, sub_attack=0.06125, sub_t20=0.03285, sub_drive=2.878, kick=0.6973,
         kick_f0=284.4, kick_f1=84.94, kick_tau=0.0141, kick_decay=0.04286, click=0.4873, click_f=6000.0, click_ms=5.467, punch=0.9001,
         punch_f=1000.0, punch_decay=0.07649, rumble=0.0, air=0.0, room=0.1467),                              # a punchy impact
    dict(length=0.9, sub_f0=125.0, sub_f1=40.27, sub_glide=0.15, sub_attack=0.04, sub_t20=0.09859, sub_drive=0.863, kick=0.6,
         kick_f0=197.6, kick_f1=69.6, kick_tau=0.004458, kick_decay=0.0623, click=0.0, click_f=2568.0, click_ms=2.5, punch=0.03,
         punch_f=140.0, punch_decay=0.012, rumble=0.8, rumble_t20=0.5, grain_rate=21.45, grain_tick=0.5, air=0.15, air_f=3809.0,
         air_len=0.166, room=0.3),                                                                            # a short rumble
    dict(length=0.55, sub_f0=203.3, sub_f1=50.96, sub_glide=0.02, sub_attack=0.03, sub_t20=0.04, sub_drive=2.5, kick=1.084,
         kick_f0=193.6, kick_f1=50.09, kick_tau=0.006564, kick_decay=0.03479, click=0.4183, click_f=3710.0, click_ms=1.241, punch=0.1212,
         punch_f=190.7, punch_decay=0.1313, rumble=0.0, air=0.5, air_f=5000.0, air_len=0.25, room=0.3),        # a hit under an air band
]


def _bloom(t, attack, t20):
    e = np.empty_like(t); s = t < attack
    e[s] = 0.5 - 0.5 * np.cos(np.pi * t[s] / attack); e[~s] = 10 ** (-(t[~s] - attack) / t20)
    return e


def _rumble(p, n, r):
    y = np.zeros(n); span = n / SR; tg = 0.01
    while tg < span:
        u = tg / span; m = n_of(r.uniform(0.025, 0.06))
        g = np.cumsum(r.standard_normal(m)); g = F.bandpass(g - g.mean(), 35.0, 220.0) * np.hanning(m)
        a = 10 ** (-tg / p['rumble_t20']) * np.exp(min(0.35 * r.standard_normal(), 0.3)); i = n_of(tg); mm = min(m, n - i)
        y[i:i + mm] += a * F.peak1(g)[:mm]
        if p.get('grain_tick', 0) > 0.01:
            k = min(n_of(0.014), n - i)
            if k > 8:
                tk = t_of(k); tick = F.bandpass(r.standard_normal(k), 800.0, 5000.0) * np.sin(0.5 * np.pi * np.minimum(tk / 0.0025, 1.0)) ** 2 * np.exp(-tk / 0.003)
                y[i:i + k] += 0.25 * p['grain_tick'] * a * F.peak1(tick)
        tg += float(r.exponential(1.0 / (p['grain_rate'] * (1.0 - 0.5 * u))))
    return y


def cut_hit(rng, v):
    p = HIT[v % len(HIT)]; n = n_of(p['length']); t = t_of(n)
    f = p['sub_f1'] + (p['sub_f0'] - p['sub_f1']) * np.exp(-t / p['sub_glide'])
    g = 1.0 + 2.0 * p['sub_drive']
    sub = F.bandpass(np.tanh(g * np.sin(2 * np.pi * np.cumsum(f) / SR + rng.uniform(0, 6.28))) / np.tanh(g), 20, 900) * _bloom(t, p['sub_attack'], p['sub_t20'])
    fk = p['kick_f1'] + (p['kick_f0'] - p['kick_f1']) * np.exp(-t / p['kick_tau'])
    kick = np.sin(2 * np.pi * np.cumsum(fk) / SR + rng.uniform(-0.2, 0.2)) * np.exp(-t / p['kick_decay']) * (1 - np.exp(-t / 0.0004))
    L = min(n, max(16, n_of(p['click_ms'] / 1000))); u = np.arange(L) / L
    cl = np.zeros(n); cl[:L] = F.peak1(F.bandpass(rng.standard_normal(L) * (1 - u) ** 3, p['click_f'] * 0.5, min(p['click_f'] * 2.2, 19000)))
    k = min(n, n_of(0.012)); tk = t_of(k); cl[:k] += 0.5 * np.sin(2 * np.pi * p['click_f'] * tk) * np.exp(-tk / 0.003) * (1 - np.exp(-tk / 0.0002))
    pf = p['punch_f']; punch = F.peak1(F.bandpass(rng.standard_normal(n), pf / 1.7, min(pf * 1.7, 19000)) * np.exp(-t / p['punch_decay']) * (1 - np.exp(-t / 0.0008)))
    top = 0.6 * p['kick'] * kick + 0.5 * p['click'] * F.peak1(cl) + 0.6 * p['punch'] * punch
    top = F.room(top, rng, p['room'], 0.3, 6000)[:n] if p['room'] > 0.01 else top
    y = sub + top
    if p.get('rumble', 0) > 0.01: y = y + p['rumble'] * 0.7 * F.peak1(_rumble(p, n, rng))
    if p.get('air', 0) > 0.01:
        w = F.bandpass(rng.standard_normal(n), p['air_f'], min(p['air_f'] * 2.5, 11000)) * (1 - np.exp(-t / 0.005)) * np.exp(-t / p['air_len'])
        y = y + p['air'] * 0.35 * F.peak1(w)
    y = F.bandpass(y, 24.0, 16000.0)
    y = F.trim_tail(y, -60.0, 0.03)
    fo = min(len(y) // 3, n_of(0.08)); y[-fo:] *= 0.5 + 0.5 * np.cos(np.linspace(0, np.pi, fo)); y[:20] *= np.linspace(0, 1, 20)
    return (F.peak1(y) * 0.89).astype(np.float32)


# ================================================================== mallet notes and chime runs
BARS = {
    'glock': [(1.0, 1.0), (2.756, 0.35), (5.404, 0.12), (8.933, 0.05)],
    'celesta': [(1.0, 1.0), (2.0, 0.05), (3.98, 0.22), (6.9, 0.05)],
    'marimba': [(1.0, 1.0), (3.92, 0.3), (9.8, 0.08)],
    'tine': [(1.0, 1.0), (5.8, 0.12), (6.27, 0.2)],
}
MALLET_BASE = dict(style='note', bar='glock', f0=1046.5, decay=0.6, slope=0.9, hard=0.5, strike=-26.0, beat=1.2, onset=0.004,
                   gate=0.2, gate_tau=0.03, tilt=1.4, pos=0.18, contact=0.003, body=-14.0, body_f=180.0, hp=300.0, lp=12000.0,
                   room=0.1, rt=0.3, oct=-60.0, oct_ratio=0.5, jit=0.5)
MALLET = [
    dict(f0=1274.0, decay=0.5027, slope=0.8703, hard=0.6343, strike=-14.89, beat=4.807, onset=0.00162, gate=0.08478, gate_tau=0.0422,
         hp=194.3, lp=6499.0, room=0.2, rt=0.3, oct=-2.483, jit=0.45),                                     # glockenspiel, doubled
    dict(bar='celesta', f0=784.0, decay=0.7148, slope=0.4249, hard=0.5432, strike=-49.98, beat=1.934, onset=0.00548, gate=0.08034,
         gate_tau=0.04521, hp=500.0, lp=8593.0, room=0.15, rt=0.3, jit=0.4),                               # celesta G5
    dict(bar='marimba', f0=392.0, decay=1.6, slope=0.3, hard=0.45, strike=-16.89, beat=1.747, onset=0.004282, gate=0.06156, hp=120.0,
         lp=12000.0, room=0.15, rt=0.3, jit=0.4),                                                         # marimba G4
    dict(style='pluck', f0=284.2, decay=0.1234, slope=0.3789, hard=0.1259, strike=-49.8, beat=2.786, onset=0.03, gate=0.1256,
         gate_tau=0.01994, tilt=0.7913, pos=0.07761, contact=0.00563, body=-40.86, body_f=125.1, hp=200.0, lp=4270.0, room=0.075,
         rt=0.3, jit=0.02),                                                                               # a soft felt pluck
    dict(bar='tine', f0=1318.5, decay=0.4, slope=0.8, hard=0.4, strike=-30.0, beat=1.0, onset=0.003, gate=0.1, gate_tau=0.035,
         hp=300.0, lp=9000.0, room=0.12, rt=0.3, jit=0.3),                                                 # a music-box tine E6
]


def _damper(t, gate, gate_tau):
    return np.exp(-np.maximum(t - gate, 0) / max(gate_tau, 1e-4))


def _note(p, r, n, f0):
    t = t_of(n); y = np.zeros(n)
    for q, a in BARS[p['bar']]:
        f = f0 * q
        if f >= 0.42 * SR: continue
        a = a * q ** (1.5 * (p['hard'] - 0.5)); tau = max(p['decay'] * q ** -p['slope'], 0.003)
        b = p['beat'] * r.uniform(0.6, 1.4); am = 1 - 0.3 * (0.5 - 0.5 * np.cos(2 * np.pi * b * t)) if b > 0.01 else 1.0
        y += a * np.exp(-t / tau) * am * np.sin(2 * np.pi * f * t + r.uniform(0, 2 * np.pi))
    y *= _damper(t, p['gate'], p['gate_tau']) * (0.5 - 0.5 * np.cos(np.pi * np.clip(t / max(p['onset'], 1e-4), 0, 1)))
    pk = np.abs(y).max() + 1e-12
    if p['strike'] > -59:
        lo = 800.0 + 3000.0 * p['hard']
        y += pk * 10 ** (p['strike'] / 20) * F.burst(n, r, lo, min(lo * 4.0, 16000.0), 0.0006 + 0.002 * (1 - p['hard']), rise=max(0.0002, 0.3 * p['onset']))
    return y


def _pluck(p, r, n, f0):
    t = t_of(n); y = np.zeros(n)
    for k in range(1, 13):
        f = f0 * k * (1 + 0.0004 * k * k)
        if f >= 0.4 * SR: break
        a = k ** -p['tilt'] * abs(np.sin(np.pi * k * p['pos'])) / (1 + (2 * np.pi * f * p['contact'] / 6) ** 2)
        y += a * np.exp(-t / max(p['decay'] * k ** -p['slope'], 0.004)) * np.sin(2 * np.pi * f * t + r.uniform(0, 0.3))
    y *= _damper(t, p['gate'], p['gate_tau']) * (0.5 - 0.5 * np.cos(np.pi * np.clip(t / max(p['onset'], 1e-4), 0, 1)))
    if p['body'] > -59:
        bd = F.svf(y, p['body_f'], 3.0, 'bandn'); y = y + 10 ** (p['body'] / 20) * F.peak1(bd) * np.abs(y).max()
    return y


def _voice(p, r, n, f0):
    fn = _pluck if p['style'] == 'pluck' else _note; y = fn(p, r, n, f0)
    if p['oct'] > -59: y = y + 10 ** (p['oct'] / 20) * fn(p, r, n, f0 * p['oct_ratio'])
    return y


def _vary(p, r):
    j = p['jit'] * r.standard_normal(3)
    return {**p, 'decay': p['decay'] * np.exp(0.08 * j[0]), 'gate': p['gate'] * np.exp(0.05 * j[1]), 'hard': float(np.clip(p['hard'] + 0.04 * j[2], 0, 1))}


def _note_len(p):
    return min(2.0, p['gate'] + 7.0 * p['gate_tau'] + 0.02, max(p['onset'] + 7.0 * p['decay'], 0.06) + 0.02)


def mallet(rng, v):
    p = _vary({**MALLET_BASE, **MALLET[v % len(MALLET)]}, rng); n = n_of(_note_len(p))
    return F.finish(_voice(p, rng, n, p['f0']), rng, hp=p['hp'], lp=p['lp'], room_wet=p['room'], rt60=p['rt'])


SCALES = {'penta': [0, 2, 4, 7, 9], 'major': [0, 2, 4, 5, 7, 9, 11], 'lydian': [0, 2, 4, 6, 7, 9, 11]}
CHIME = [
    dict(MALLET_BASE, f0=802.3, decay=0.065, slope=0.49, hard=0.32, strike=-50.0, onset=0.001, gate=0.12, gate_tau=0.035,
         hp=142.8, lp=7000.0, notes=3, step=0.044, scale='lydian', pattern='arc', span=2, accent=-4.5, last_gate=1.6, room=0.09),  # a quick flourish
    dict(MALLET_BASE, f0=1046.5, notes=4, step=0.11, span=2, gate=0.09, gate_tau=0.03, scale='penta', pattern='up', accent=-2.0, last_gate=1.8, lp=8000.0),  # up in thirds
    dict(MALLET_BASE, bar='celesta', f0=784.0, notes=3, step=0.09, span=1, gate=0.08, gate_tau=0.035, scale='penta', pattern='down', accent=-2.0, last_gate=1.8, hp=400.0, lp=8000.0),  # a falling three
    dict(MALLET_BASE, bar='marimba', f0=523.3, decay=0.9, slope=0.3, notes=4, step=0.075, span=2, gate=0.07, gate_tau=0.03, scale='major', pattern='up', accent=-2.0, last_gate=2.0, hp=150.0),  # a marimba climb
    dict(MALLET_BASE, f0=1174.7, notes=5, step=0.06, span=1, gate=0.06, gate_tau=0.025, scale='penta', pattern='arc', accent=-2.0, last_gate=2.0, lp=8000.0, oct=-6.0),  # a sparkle arc
]


def _run_freqs(p):
    sc = SCALES[p['scale']]; k = int(p['notes']); idx = [i * int(p['span']) for i in range(k)]
    if p['pattern'] == 'down': idx = idx[::-1]
    elif p['pattern'] == 'arc': h = (k + 1) // 2; idx = idx[:h] + idx[:k - h][::-1]
    return [p['f0'] * 2 ** ((12 * (i // len(sc)) + sc[i % len(sc)]) / 12) for i in idx]


def chime(rng, v):
    """A run whose FIRST note is the loudest (the bank places a sound by its loudest moment: the event is the run's
    start, whatever the variation)."""
    p = CHIME[v % len(CHIME)]; fs = _run_freqs(p); k = len(fs)
    last = {**p, 'gate': p['gate'] * p['last_gate']}; times = [i * p['step'] for i in range(k)]
    n = n_of(times[-1] + _note_len(last) + 0.05); out = np.zeros(n)
    for i, (f, t0) in enumerate(zip(fs, times)):
        q = _vary(last if i == k - 1 else p, rng); g = 10 ** ((p['accent'] if i == k - 1 else 0.0) / 20)
        y = _voice(q, rng, n_of(_note_len(q)), f); i0 = n_of(t0); m = min(len(y), n - i0)
        out[i0:i0 + m] += g * y[:m]
    return F.finish(out, rng, hp=p['hp'], lp=p['lp'], room_wet=p['room'], rt60=p['rt'])


# ================================================================== drip
DRIP_BASE = dict(f0=520.0, rise=6.0, rtau=0.008, onset=0.02, curve=1.0, tau=0.05, h2=0.25, hdec=1.6, breath=-10.0, bq=3.0,
                 daughter=-60.0, d_ratio=1.8, d_delay=0.012, click=-24.0, click_hz=2500.0, click_ms=0.6, thump=-20.0,
                 thump_f=120.0, hp=80.0, lp=6000.0, room=0.12, rt=0.18, jit=0.5)
DRIP = [
    dict(f0=306.4, rise=8.033, rtau=0.00719, onset=0.02135, curve=2.192, tau=0.0411, h2=0.09568, hdec=1.765, breath=-22.71, bq=6.109,
         daughter=-3.0, d_ratio=2.271, d_delay=0.03833, click=-40.83, click_hz=2300.0, click_ms=2.804, thump=-23.28, thump_f=164.8,
         hp=183.0, lp=10010.0, room=0.2097, rt=0.08963, jit=0.2181),                                     # a drop
    dict(f0=254.5, rise=9.767, rtau=0.00977, onset=0.01237, curve=1.123, tau=0.03743, h2=0.1299, hdec=1.755, breath=-26.28, bq=1.0,
         daughter=-3.0, d_ratio=1.976, d_delay=0.02129, click=-51.96, click_hz=7393.0, click_ms=0.4349, thump=-14.0, thump_f=155.3,
         hp=148.0, lp=5147.0, room=0.1926, rt=0.1608, jit=0.7479),                                       # a lower bubble
    dict(f0=694.6, rise=3.332, rtau=0.01, onset=0.03436, curve=0.7727, tau=0.03, h2=0.1039, hdec=2.57, breath=-24.02, bq=1.697,
         daughter=-8.628, d_ratio=1.607, d_delay=0.04, click=-44.91, click_hz=1378.0, click_ms=0.5007, thump=-39.42, thump_f=121.8,
         hp=97.33, lp=4560.0, room=0.075, rt=0.1075, jit=0.225),                                         # a small high plink
    dict(f0=420.0, rise=10.0, rtau=0.025, daughter=-16.0, d_ratio=2.2, d_delay=0.03),                      # a big drop's bloop
    dict(f0=1150.0, rise=0.9682, rtau=0.004, onset=0.006, curve=1.296, tau=0.01727, h2=0.3661, breath=-6.0, click=-21.63,
         click_hz=4898.0, thump=-40.0, hp=200.0, lp=10000.0, room=0.0, rt=0.12, jit=0.3),               # a tiny droplet
]


def _bubble(p, r, n, f0, tau, rise):
    t = t_of(n); e = F.env(t, p['onset'], tau, 0.0, p['curve']); f = F.rise_track(t, f0, rise, p['rtau'])
    y = F.tone(f, r, [(2.0, p['h2'], p['hdec'])], e)
    if p['breath'] > -59: y = y + 10 ** (p['breath'] / 20) * F.follow_noise(n, r, f, p['bq'], e)
    return y


def drip(rng, v):
    p = {**DRIP_BASE, **DRIP[v % len(DRIP)]}; j = p['jit'] * rng.standard_normal(3)
    p.update(f0=p['f0'] * np.exp(0.03 * j[0]), rise=p['rise'] * np.exp(0.1 * j[1]), tau=p['tau'] * np.exp(0.08 * j[2]))
    dau = p['daughter'] > -59
    n = n_of(min(1.0, p['onset'] + 7.0 * p['tau'] + (p['d_delay'] if dau else 0.0) + 0.02))
    y = _bubble(p, rng, n, p['f0'], p['tau'], p['rise'])
    if dau:
        k = n_of(p['d_delay']); y[k:] += 10 ** (p['daughter'] / 20) * _bubble(p, rng, n - k, p['f0'] * p['d_ratio'], 0.6 * p['tau'], 0.6 * p['rise'])
    pk = np.abs(y).max() + 1e-12
    if p['click'] > -59:
        hz = p['click_hz']; y += pk * 10 ** (p['click'] / 20) * F.burst(n, rng, hz / 2.0, hz * 2.0, p['click_ms'] / 1000, rise=0.0002)
    if p['thump'] > -59: y += pk * 10 ** (p['thump'] / 20) * F.thump(n, p['thump_f'], 0.012, rise=0.002)
    return F.finish(y, rng, hp=p['hp'], lp=p['lp'], room_wet=p['room'], rt60=p['rt'])


# ================================================================== swell (reverse cymbal)
SWELL = [
    dict(length=0.5037, swell_db=19.55, curve=1.831, hold=0.12, hold_db=-6.0, tail_tau=0.031, cym_f=2600.0, bw=3.469, metal=0.6317,
         partials=78, shimmer=0.5093, open=0.0, hp=118.7, low_db=-50.0, flut_depth=0.6266, flut_f=18.8, room=0.0),     # a bright cymbal
    dict(length=0.808, swell_db=40.86, curve=2.308, hold=0.0, hold_db=-2.062, tail_tau=0.1, cym_f=2070.0, bw=5.0, metal=0.7482,
         partials=79, shimmer=0.8912, open=3.093, hp=658.9, low_db=-50.0, flut_depth=0.4417, flut_f=21.97, room=0.129),  # rings out
    dict(length=0.5391, swell_db=30.0, curve=0.5, hold=0.03684, hold_db=-0.4249, tail_tau=0.03842, cym_f=346.0, bw=3.456, metal=0.259,
         partials=117, shimmer=0.3166, open=2.554, hp=80.0, low_db=0.0, flut_depth=0.005, flut_f=28.16, room=0.083),      # a dark swell
    dict(length=0.33, swell_db=24.0, curve=0.8282, hold=0.08, hold_db=-6.0, tail_tau=0.025, cym_f=3200.0, bw=3.2, metal=0.6,
         partials=70, shimmer=0.04221, open=0.5, hp=300.0, low_db=-50.0, flut_depth=0.8351, flut_f=24.0, room=0.05),      # a short bright one
    dict(length=0.7, swell_db=30.0, curve=1.3, hold=0.094, hold_db=0.0, tail_tau=0.06, cym_f=1200.0, bw=1.499, metal=0.12,
         partials=60, shimmer=0.3, open=1.5, hp=150.0, low_db=-24.0, flut_depth=0.366, flut_f=14.0, room=0.2272),          # a reverse breath
]


def _lfnoise(n, fc, r):
    w = F.bandpass(r.standard_normal(n), 0.5, fc, order=2); return w / (w.std() + 1e-12)


def swell(rng, v):
    p = SWELL[v % len(SWELL)]
    tail = p['length'] + p['hold'] + p['tail_tau'] * 60.0 / 8.686 + 0.02
    n = n_of(min(2.5, tail)); t = t_of(n); T, hd = p['length'], p['hold']
    L = -p['swell_db'] * (1.0 - np.clip(t / T, 0, 1)) ** p['curve']
    if hd > 0:
        s = (t > T) & (t <= T + hd); L[s] = p['hold_db'] * (t[s] - T) / hd
    late = t > T + hd; L[late] = p['hold_db'] - 8.686 * (t[late] - T - hd) / p['tail_tau']
    a = 10 ** (np.maximum(L, -120.0) / 20)
    lo = max(60.0, p['cym_f'] / 2 ** (p['bw'] / 2)); hi = min(15000.0, p['cym_f'] * 2 ** (p['bw'] / 2)); k = int(p['partials'])
    f = np.exp(rng.uniform(np.log(lo), np.log(hi), k)); sig = max(0.3, p['bw'] / 3.0)
    amp = np.exp(-0.5 * (np.log2(f / p['cym_f']) / sig) ** 2) * rng.uniform(0.4, 1.0, k)
    met = np.zeros(n); sh = _lfnoise(n, 3.0, rng)
    for fi, ai in zip(f, amp):
        met += ai * (1.0 + 0.35 * p['shimmer'] * np.roll(sh, int(rng.integers(0, n)))) * np.sin(2 * np.pi * fi * t + rng.uniform(0, 6.28))
    met /= np.sqrt(np.mean(met ** 2)) + 1e-12
    nz = F.bandpass(rng.standard_normal(n), lo, hi); nz /= np.sqrt(np.mean(nz ** 2)) + 1e-12
    x = p['metal'] * met + (1 - p['metal']) * nz
    cut = np.clip(hi * 1.3 * 2.0 ** (-p['open'] * (1.0 - a ** 0.5)), 300.0, 16000.0)
    y = F.svf(x, cut, 0.7, 'low')
    if p['low_db'] > -49.5:
        lw = F.bandpass(rng.standard_normal(n), 100.0, 450.0); y = y + 10 ** (p['low_db'] / 20) * lw / (np.sqrt(np.mean(lw ** 2)) + 1e-12)
    fl = np.exp(p['flut_depth'] * _lfnoise(n, p['flut_f'], rng) - 0.5 * p['flut_depth'] ** 2)
    y = F.bandpass(y * a * fl, p['hp'], 14000.0)
    y = F.room(y, rng, p['room'], 0.6, 6000)[:n] if p['room'] > 0.01 else y
    y = F.trim_tail(y, -60.0, 0.02); fo = min(len(y) // 4, n_of(0.02)); y[-fo:] *= np.cos(np.linspace(0, np.pi / 2, fo)) ** 2
    y[:n_of(0.004)] *= np.linspace(0, 1, n_of(0.004))
    return (F.peak1(y) * 0.89).astype(np.float32)


# ================================================================== glitch
GLITCH = [
    dict(dur=0.2159, crackle=0.1444, crackle_db=-32.74, crackle_rate=40.0, crackle_hp=3000.0, grid0=0.03, grid1=0.01798, accel=0.8936,
         gate=0.6, decay=0.7133, accent_db=3.068, fall_db=-4.756, lvl_jit=2.992, bits=6, srate=8000.0, tonal=0.2935, tone_f=636.8,
         repeat=0.371, lo_f=150.0, hi_f=2764.0, end_tail=0.0058, pattern=5),                          # a mid glitch
    dict(dur=0.2788, crackle=0.2608, crackle_db=-45.0, crackle_rate=94.3, crackle_hp=1734.0, grid0=0.03896, grid1=0.009084, accel=0.7294,
         gate=0.7683, decay=1.285, accent_db=6.973, fall_db=-9.256, lvl_jit=2.413, bits=4, srate=6357.0, tonal=0.85, tone_f=446.1,
         repeat=0.2995, lo_f=459.1, hi_f=6342.0, end_tail=0.02571, pattern=29),                        # data chirps
    dict(dur=0.35, crackle=0.2, crackle_db=-36.0, crackle_rate=300.0, crackle_hp=4000.0, grid0=0.025, grid1=0.012, accel=1.4,
         gate=0.65, decay=0.6, accent_db=4.0, fall_db=-10.0, lvl_jit=5.0, bits=7, srate=5500.0, tonal=0.05, tone_f=3300.0,
         repeat=0.55, lo_f=1500.0, hi_f=9000.0, end_tail=0.02, pattern=17),                           # a bright burst train
    dict(dur=0.18, crackle=0.0, crackle_db=-45.0, crackle_rate=40.0, crackle_hp=3000.0, grid0=0.035, grid1=0.02, accel=1.0,
         gate=0.7, decay=0.8, accent_db=5.0, fall_db=-6.0, lvl_jit=2.0, bits=5, srate=4000.0, tonal=0.6, tone_f=900.0,
         repeat=0.5, lo_f=200.0, hi_f=4000.0, end_tail=0.01, pattern=11),                             # a short crushed stutter
    dict(dur=0.26, crackle=0.1, crackle_db=-40.0, crackle_rate=60.0, crackle_hp=2500.0, grid0=0.045, grid1=0.015, accel=0.9,
         gate=0.7, decay=1.0, accent_db=6.0, fall_db=-8.0, lvl_jit=3.0, bits=4, srate=7000.0, tonal=0.7, tone_f=320.0,
         repeat=0.3, lo_f=250.0, hi_f=5000.0, end_tail=0.015, pattern=41),                            # low data chirps
]


def _box(n, edge=0.0004):
    e = np.ones(n); k = min(n // 2, max(2, n_of(edge))); ramp = 0.5 - 0.5 * np.cos(np.linspace(0, np.pi, k))
    e[:k] = ramp; e[-k:] = ramp[::-1]; return e


def glitch(rng, v):
    p = GLITCH[v % len(GLITCH)]; pr = np.random.default_rng(int(p['pattern']) * 7919 + 101)
    dur = p['dur']; n_end = n_of(dur); tail = n_of(p['end_tail'] * 5); n = n_end + tail; y = np.zeros(n)
    t_st = dur * p['crackle']; bursts, tt = [], t_st; span = max(1e-3, dur - t_st)
    while True:
        u = min(1.0, (tt - t_st) / span) ** p['accel']; d = p['grid0'] + (p['grid1'] - p['grid0']) * u
        if tt + d > dur + 0.25 * d: break
        bursts.append((tt, d)); tt += d
    bursts = bursts or [(t_st, span)]
    L = n_of(max(d for _, d in bursts) + 0.004)

    def buffer():
        out = rng.standard_normal(L)
        if p['tonal'] > 0.02:
            f = p['tone_f'] * 2 ** pr.uniform(-0.5, 0.5); steps = int(pr.integers(1, 4))
            fr = np.repeat(f * 2 ** (np.sort(pr.integers(-4, 5, steps))[::-1] / 6), int(np.ceil(L / steps)))[:L]
            out = (1 - 0.7 * p['tonal']) * out / 3.0 + p['tonal'] * F.square(fr, rng)
        return F.crush(out / (np.abs(out).max() + 1e-9), bits=p['bits'], rate=p['srate'])
    bufs = [buffer() for _ in range(3)]; prev = 0; nb = len(bursts)
    for k, (tb, d) in enumerate(bursts):
        last = k == nb - 1; g = max(16, n_of(d * p['gate'])) if not last else max(16, n_end - n_of(tb))
        db = 0.0 if k == 0 else -p['accent_db'] + p['fall_db'] * (k - 1) / max(1, nb - 2) - abs(p['lvl_jit'] * pr.standard_normal())
        j = prev if pr.uniform() < p['repeat'] else int(pr.integers(0, 3)); prev = j; b = bufs[j]
        seg = np.resize(b, g) if g > L else b[:g].copy(); env = _box(len(seg)) * np.exp(-np.arange(len(seg)) / SR / (p['decay'] * d))
        if last:
            seg = np.concatenate([seg, np.resize(b, tail)]); env = np.concatenate([env, env[-1] * np.exp(-np.arange(tail) / SR / (p['end_tail'] / 1.3))])
        i = n_of(tb); mm = min(len(seg), n - i)
        if mm > 0: y[i:i + mm] += (seg * env)[:mm] * 10 ** (db / 20) * float(np.exp(0.1 * rng.standard_normal()))
    y = F.bandpass(y, p['lo_f'], max(p['hi_f'], p['lo_f'] * 1.5)); pk = np.abs(y).max() + 1e-12
    # a faint crushed hiss under the whole gesture: digital noise never drops to silence between bursts (one gesture,
    # not a train of separate sounds), fading out with the last burst
    bed = F.bandpass(F.crush(rng.standard_normal(n) * 0.3, bits=p['bits'], rate=p['srate']), p['lo_f'], max(p['hi_f'], p['lo_f'] * 1.5))
    be = np.ones(n); i0 = n_of(t_st); be[:i0] = np.linspace(0, 1, i0) if i0 else be[:i0]; be[n_end:] = np.exp(-np.arange(n - n_end) / SR / max(p['end_tail'] / 1.3, 1e-3))
    y += F.peak1(bed * be) * pk * 10 ** (-34 / 20)
    if p['crackle'] > 0.02 and t_st > 0.01:
        cr = np.zeros(n); tc = 0.0
        while True:
            u = tc / t_st; tc += float(rng.exponential(1.0 / (p['crackle_rate'] * (0.25 + 0.75 * u ** 1.5))))
            if tc >= t_st: break
            m = n_of(rng.uniform(0.0015, 0.006)); i = n_of(tc); mm = min(m, n - i)
            cr[i:i + mm] += (rng.standard_normal(m) * np.hanning(m))[:mm] * 10 ** ((18 * np.log10(rng.uniform(0.05, 1.0)) + 6 * u) / 20)
        cr = F.bandpass(cr, p['crackle_hp'], 9000.0); y += F.peak1(cr) * pk * 10 ** (p['crackle_db'] / 20)
    y[:2] = 0.0; y[:24] *= np.linspace(0, 1, 24); k = min(len(y), n_of(0.003)); y[-k:] *= np.linspace(1, 0, k)
    return (F.peak1(y) * 0.89).astype(np.float32)


# ================================================================== whoosh_thump
THUMP = [
    dict(rise=0.13, fall=0.55, f_peak=200.0, q=1.0, hiss=-15.0, hiss_hp=3300.0, thump=-6.0, th_f0=120.0, th_f1=70.0, th_tau=0.12, room=0.15),
    dict(rise=0.14, fall=0.75, f_peak=150.0, q=1.3, hiss=-16.0, hiss_hp=4100.0, thump=-9.0, th_f0=92.0, th_f1=42.0, th_tau=0.19, room=0.2),
    dict(rise=0.11, fall=0.45, f_peak=320.0, q=1.5, hiss=-12.0, hiss_hp=5000.0, thump=-12.0, th_f0=115.0, th_f1=46.0, th_tau=0.07, room=0.12),
    dict(rise=0.09, fall=0.35, f_peak=260.0, q=1.2, hiss=-14.0, hiss_hp=3800.0, thump=-7.0, th_f0=140.0, th_f1=60.0, th_tau=0.09, room=0.1),
    dict(rise=0.16, fall=0.6, f_peak=180.0, q=0.9, hiss=-18.0, hiss_hp=3000.0, thump=-5.0, th_f0=105.0, th_f1=50.0, th_tau=0.15, room=0.18),
]


def whoosh_thump(rng, v):
    """A low air pass (band-passed noise accelerating into its peak, a convex fall, its centre sweeping through
    f_peak), a dull hiss riding it and a thump sliding down at the peak."""
    p = THUMP[v % len(THUMP)]; n = n_of(p['rise'] + p['fall'] + 0.05); t = t_of(n); tp = p['rise']
    u = np.where(t < tp, np.clip(t / tp, 0, 1) ** 2.4, np.exp(-(np.maximum(t - tp, 0) / (0.32 * p['fall'])) ** 1.4))
    e = 10 ** (-34 * (1 - u) / 20) * np.minimum(1.0, t / 0.01)
    fc = np.where(t < tp, p['f_peak'] * 2 ** (1.2 * (t / tp - 1)), p['f_peak'] * 2 ** (-1.6 * np.clip((t - tp) / p['fall'], 0, 1)))
    air = F.svf(rng.standard_normal(n), fc * 2.0, p['q'], 'bandn') + 0.6 * F.svf(rng.standard_normal(n), fc, p['q'], 'bandn')
    hiss = F.bandpass(rng.standard_normal(n), p['hiss_hp'], 9000.0) * u ** 1.3
    y = F.peak1(air * e) + 10 ** (p['hiss'] / 20) * F.peak1(hiss)
    i0 = n_of(tp); m = n - i0; tt = t_of(m)
    f = p['th_f1'] + (p['th_f0'] - p['th_f1']) * np.exp(-tt / 0.025)
    th = np.sin(2 * np.pi * np.cumsum(f) / SR + rng.uniform(-0.3, 0.3)) * np.exp(-tt / p['th_tau']) * (1 - np.exp(-tt / 0.0006))
    y[i0:] += 10 ** (p['thump'] / 20) * th
    y = F.room(y, rng, p['room'], 0.5, 5000)[:n]
    y = F.bandpass(y, 30.0, 12000.0); y = F.trim_tail(y, -60.0, 0.02)
    fo = min(len(y) // 4, n_of(0.04)); y[-fo:] *= np.cos(np.linspace(0, np.pi / 2, fo)) ** 2
    return (F.peak1(np.tanh(1.2 * F.peak1(y))) * 0.89).astype(np.float32)


# ================================================================== registration
DESIGNS = {'pop_soft': pop_soft, 'knock': knock, 'cut_hit': cut_hit, 'mallet': mallet, 'chime': chime, 'drip': drip,
           'swell': swell, 'glitch': glitch, 'whoosh_thump': whoosh_thump}
RECIPE = {   # the bank chain (studio/sound/bank.py RECIPE): band limits, the dry length after the peak (ms), variations
    'pop_soft':     dict(hp=100, lp=12000, length=260, n=5),
    'knock':        dict(hp=80, lp=12000, length=220, n=5),
    'cut_hit':      dict(hp=25, lp=12000, length=('long', 950), n=5),
    'mallet':       dict(hp=150, lp=12000, length=440, n=5),
    'chime':        dict(hp=150, lp=12000, length=900, n=5),
    'drip':         dict(hp=100, lp=12000, length=300, n=5),
    'swell':        dict(hp=120, lp=11000, length=('long', 1600), n=5),
    'glitch':       dict(hp=150, lp=9000, length=450, n=5),
    'whoosh_thump': dict(hp=30, lp=12000, length=('long', 950), n=5),
}
TEXTURE = {'chime', 'glitch'}                  # designed gestures with several notes / bursts
LOWS_MAX = {'knock': 45, 'drip': 30, 'pop_soft': 25, 'mallet': 70}   # mallet: a low note is its body, not a table knock
PROFILE = {   # mix level re the bank's -24 dBFS active RMS, micro-variation, priority, bus, minimum spacing (s)
    'pop_soft':     dict(db=-12, var_db=0.8, var_pitch=0.15, var_pan=0.15, prio=2, bus='appear', sep=0.114),
    'knock':        dict(db=-12, var_db=0.8, var_pitch=0.15, var_pan=0.1, prio=2, bus='object', sep=0.1),
    'cut_hit':      dict(db=-12, var_db=0.4, var_pitch=0.0, var_pan=0.0, prio=1, bus='cinema', sep=1.5),
    'mallet':       dict(db=-15, var_db=0.5, var_pitch=0.0, var_pan=0.1, prio=3, bus='result', sep=0.11),
    'chime':        dict(db=-16, var_db=0.5, var_pitch=0.0, var_pan=0.05, prio=3, bus='result', sep=0.6),
    'drip':         dict(db=-13, var_db=0.6, var_pitch=0.2, var_pan=0.15, prio=2, bus='appear', sep=0.114),
    'swell':        dict(db=-18, var_db=0.4, var_pitch=0.0, var_pan=0.0, prio=4, bus='cinema', sep=2.0),
    'glitch':       dict(db=-16, var_db=0.5, var_pitch=0.1, var_pan=0.1, prio=3, bus='appear', sep=0.4),
    'whoosh_thump': dict(db=-18, var_db=0.5, var_pitch=0.0, var_pan=0.1, prio=4, bus='movement', sep=0.8),
}
EVENTS = {
    'pop_soft':     ('a soft rounded pop: a chip, a row or a bubble arriving (the most used UI sound in edits cut to music)', ('pop_soft', {})),
    'knock':        ('a wooden or plastic knock: a tile or a card tapped down, a knuckle on a desk', ('knock', {})),
    'cut_hit':      ('a short sub hit with a kick on a hard cut or a reveal (at most one per section)', ('cut_hit', {})),
    'note':         ('one soft mallet note (glockenspiel, celesta, marimba, a pluck): a fragment resolves, a gentle accent', ('mallet', {})),
    'chime':        ('a quick run of chime notes: a playful reveal, a step completed', ('chime', {})),
    'drip':         ('a water drop', ('drip', {})),
    'swell':        ('a reverse cymbal swell peaking just after a cut: the event is the PEAK (one per video)', ('swell', {})),
    'glitch':       ('a digital glitch that hits first: a glitch transition, a data error', ('glitch', {})),
    'whoosh_thump': ('a big low whoosh that lands with a thump: a scene or section change', ('whoosh_thump', {})),
}
ALIASES = {'ui_pop': 'pop_soft', 'soft_pop': 'pop_soft', 'tock': 'knock', 'wood_knock': 'knock', 'sub_hit': 'cut_hit',
           'mallet': 'note', 'bell': 'note', 'ding': 'note', 'chime_run': 'chime', 'water_drop': 'drip', 'droplet': 'drip',
           'reverse_cymbal': 'swell', 'reverse_swell': 'swell', 'transition_glitch': 'glitch', 'big_whoosh': 'whoosh_thump',
           'transition_big': 'whoosh_thump'}


def extend_bank(recipe, texture, designs):
    for k, r in RECIPE.items(): recipe.setdefault(k, r)
    texture.update(TEXTURE); designs.update({k: f for k, f in DESIGNS.items() if k not in designs})


def extend_presets(profile, events, aliases, presets):
    for k, p in PROFILE.items(): profile.setdefault(k, p)
    for k, e in EVENTS.items():
        if k not in events: events[k] = e; presets[k] = e[1]
    aliases.update({k: v for k, v in ALIASES.items() if k not in events})
