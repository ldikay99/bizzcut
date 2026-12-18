"""The second set of bank types (the soft, short, mid-register sounds of edits cut to music) and their place in the
bank, the mix and the event vocabulary:

  pop_soft      a soft rounded mid pop: chips, rows, bubbles
  knock         a struck wooden / plastic body
  cut_hit       a short sub hit with a kick, a punch or a short rumble: a hard cut, a reveal
  mallet        one mallet note (event `note`)
  chime         a quick run of mallet notes, the first one accented
  drip          a water drop
  swell         a reverse cymbal rising into its peak, then stopping just after it
  glitch        a digital glitch that hits first: crushed noise and stepped square chirps in accelerating bursts
  whoosh_thump  a big low air pass that lands with a thump: a scene or section change

Their sounds are made in studio/sound/takes.py (glitch's crushed buffer is built here, studio/sound/forge.py); this
module adds them to the bank recipe, the mix profile, the event vocabulary and the quality limits (extend_*).
"""
import numpy as np

from . import forge as F

SR = F.SR
t_of, n_of = F.t_of, F.n_of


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


# ================================================================== registration
DESIGNS = {}                                  # every sound of these types is made in studio/sound/takes.py
RECIPE = {   # the bank chain (studio/sound/bank.py RECIPE): band limits, the dry length after the peak (ms), variations
    'pop_soft':     dict(hp=100, lp=13000, length=260, n=5),
    'knock':        dict(hp=80, lp=14000, length=280, n=5),
    'cut_hit':      dict(hp=25, lp=12000, length=('long', 900), n=5),
    'mallet':       dict(hp=150, lp=14000, length=860, n=5),
    'chime':        dict(hp=150, lp=14000, length=1060, n=5),
    'drip':         dict(hp=150, lp=13000, length=320, n=5),
    'swell':        dict(hp=150, lp=13000, length=('long', 1600), n=5),
    'glitch':       dict(hp=150, lp=13000, length=450, n=5),
    'whoosh_thump': dict(hp=30, lp=13000, length=('long', 1100), n=5),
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
