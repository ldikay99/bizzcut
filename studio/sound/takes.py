"""The bank's sounds, rebuilt as TAKES of real gestures (studio/sound/foley.py): every type is what its name says,
made the way the real thing makes sound, and its five variations are five takes - a different object, size,
hardness or speed of the same gesture - never five pitches of one sample. Their spectra, envelopes and textures were
checked against real sounds of each kind (studio/sound/audit.py, studio/sound/real_refs.json).

  interaction   click (a microswitch: a bright broadband press and a softer release), tap (a fingertip on glass),
                tick (a small mechanical tick: escapement, detent, ratchet), toggle_on / toggle_off (a rocker or
                lever switch: travel, snap, spring)
  appears       pop (cork, mouth, bubble wrap, cap, tube: a pressure release exciting a cavity), pop_soft (a short
                rounded mouth bloop), reveal (glass and celesta notes strummed over an airy shimmer), bubble (a
                water bloop rising), drip (a drop falling into water: impact, then the bubble whose pitch rises)
  messages      send (a quick air swipe with a soft tonal lift), notify / ring / answer (mallet instruments: a
                bright strike over a ringing bar, real mallets, resonators, a small plate)
  objects       drop (a piece seating in its slot with a plastic snap), pick (the soft rustle of lifting a thing),
                stamp (rubber on paper on a desk), knock (a knuckle or a stick on wood)
  results       success (a rising mallet arpeggio), error (two low, muted, falling wooden notes), scan (a sweeping
                electronic beam), mallet / chime (single notes and runs), glitch (a crushed digital burst)
  movement      whip / swish / whoosh (objects passing the ear: approach, Doppler, the floor comb, turbulence, a
                low-mid body), swoosh_up / swoosh_down (a pass with a gliding tone), whoosh_thump (a big pass landing)
  cinema        impact (a layered boom with a hall), sub_drop (a pitched sub falling), riser (a long build ending at
                its peak), cut_hit (a punchy short hit), swell (a real cymbal crash, reversed)

card, paper and shutter are CC0 recordings (studio/sound/cc0/), key and typing too: a recording is better there.
Every design is f(rng, v) -> mono float32 at 48 kHz, peak 0.89; the bank recipe (studio/sound/bank.py) band-limits,
dries and levels it.
"""
import numpy as np

from . import foley as F

SR = F.SR
n_of, t_of, db, place, peak1 = F.n_of, F.t_of, F.db, F.place, F.peak1


def _j(r, x, pct):
    """x with a few percent of take-to-take variation."""
    return x * float(np.exp(pct / 100 * r.standard_normal()))


def ST(f, s): return f * 2 ** (s / 12)


def _room(r, y, t60=0.25, wet=0.08, early_db=-14.0, damp=5500.0):
    """The small room every take is heard in (dense early reflections well under the hit: space, never an echo)."""
    return F.space(y, F.room_ir(r, t60, early=12, early_ms=(0.8, 11.0), early_db=early_db, damp=damp), wet)


# ================================================================== instruments (mallets, tines, glass)
INSTR = {   # shape, partial amps, decay (s, fundamental: short, damped notes for interface use), slope, contact (ms),
            # mallet noise (dB), strike brightness, resonator, tremolo
    'marimba':  dict(shape='marimba', amps=[1.0, 0.32, 0.07, 0.02], decay=0.10, slope=1.5, contact=1.1, noise=-24, strike=0.35, reso=0.8),
    'vibes':    dict(shape='marimba', amps=[1.0, 0.22, 0.05], decay=0.11, slope=1.7, contact=0.9, noise=-26, strike=0.4, trem=(5.2, 0.22)),
    'glock':    dict(shape='bar', amps=[1.0, 0.42, 0.16, 0.05], decay=0.12, slope=1.05, contact=0.22, noise=-20, strike=0.55),
    'celesta':  dict(shape=[1.0, 2.0, 3.98, 6.9], amps=[1.0, 0.08, 0.2, 0.04], decay=0.10, slope=1.2, contact=0.5, noise=-24, strike=0.4, reso=0.4),
    'kalimba':  dict(shape='tine', amps=[1.0, 0.14, 0.2, 0.04, 0.03], decay=0.09, slope=1.4, contact=0.45, noise=-22, strike=0.45, buzz=0.04),
    'musicbox': dict(shape='tine', amps=[1.0, 0.1, 0.16, 0.05, 0.03], decay=0.11, slope=1.25, contact=0.18, noise=-20, strike=0.5),
    'glass':    dict(shape='glass', amps=[1.0, 0.45, 0.25, 0.1, 0.05], decay=0.10, slope=0.9, contact=0.15, noise=-18, strike=0.6),
    'wood':     dict(shape='xylo', amps=[1.0, 0.28, 0.08, 0.03], decay=0.045, slope=1.2, contact=0.9, noise=-18, strike=0.5, reso=0.3),
    'felt':     dict(shape='marimba', amps=[1.0, 0.12, 0.02], decay=0.07, slope=1.8, contact=2.6, noise=-26, strike=0.25, reso=0.6),
}


def note(r, instr, f0, vel=1.0, length=None, damp_at=None, damp_tau=0.04):
    """One struck note of a real mallet instrument: the STRIKE (the bar's upper modes and the mallet's noise, bright
    and gone within a few ms: what makes a mallet sound struck, not switched on), the RING (the bar / tine modes with
    the high ones dying first and a pair of modes beating), a resonator tube that sustains the fundamental, tremolo, an
    optional damper (a muted note). Harder (vel) = shorter contact = brighter."""
    p = INSTR[instr]; dec = _j(r, p['decay'], 6) * (0.85 + 0.3 * vel)
    n = n_of(length or min(2.5, 7.0 * dec + 0.05)); t = t_of(n)
    ir = F.modes(n, r, f0 * (1 + 0.002 * r.standard_normal()), p['shape'], p['amps'], dec, p['slope'], beat=0.5,
                 jitter=0.0015, pos=r.uniform(0.15, 0.3), partial_tilt=0.6 * (vel - 0.6))
    if p.get('reso'):                                                       # the resonator: a longer, purer fundamental
        ir += p['reso'] * 0.5 * np.sin(2 * np.pi * f0 * t + r.uniform(0, 6.28)) * np.exp(-t / (dec * 1.6)) * (1 - np.exp(-t / 0.004))
    c = p['contact'] * (1.25 - 0.5 * vel)
    y = peak1(F.strike(ir, r, c, grit=0.15))
    hi = F.modes(n, r, f0 * 3.6, 'plate', None, 0.014, 0.8, beat=0, dense=14, dense_hi=4.5, dense_db=-3)
    y += 1.5 * p['strike'] * vel * peak1(F.strike(hi, r, c * 0.5, 0.3))
    y += db(p['noise'] + 4 + 8 * (vel - 0.7)) * F.tick_noise(n, r, 1500, 18000, 0.3 + 0.4 * p['contact'])
    if p.get('buzz'): y += p['buzz'] * peak1(F.filt(r.standard_normal(n), hp=1800, lp=7000)) * np.exp(-t / 0.03)
    if p.get('trem'):
        hz, d = p['trem']; y *= 1 - d * (0.5 - 0.5 * np.cos(2 * np.pi * hz * t + r.uniform(0, 6.28)))
    if damp_at is not None: y *= np.exp(-np.maximum(t - damp_at, 0) / damp_tau)
    a = n_of(0.0004); y[:a] *= np.linspace(0, 1, a)
    return y * vel


def run(r, instr, freqs, gaps, vels, tail=None, damp=None, mix=None):
    """Notes in sequence with human timing (a few ms) and velocities; mix = [(instr, ratio, db)] doubles each note.
    The last note rings out (tail: its own decay to about -60 dB unless given)."""
    if tail is None: tail = 7.0 * max([INSTR[instr]['decay']] + [INSTR[m[0]]['decay'] for m in (mix or [])]) * 1.15
    t0 = np.cumsum([0.0] + list(gaps))[:len(freqs)]; total = t0[-1] + tail + 0.05; n = n_of(total); out = np.zeros(n)
    for k, (f, t_, v) in enumerate(zip(freqs, t0, vels)):
        off = t_ + (0.004 * r.standard_normal() if k else 0.0)
        y = note(r, instr, f, v, length=total - off, damp_at=damp)
        for ins2, ratio, g in (mix or []): y = y + db(g) * note(r, ins2, f * ratio, v * 0.8, length=total - off, damp_at=damp)[:len(y)]
        out += place(n, (y, 1.0, max(0.0, off)))
    return out


# ================================================================== interaction
CLICK = [   # shell f1 (Hz), switch ring (Hz), contact (ms), release (s after, dB), body (Hz)
    dict(f1=4200, ring=8200, c=0.05, rel=(0.050, -12), body=900),            # a mouse
    dict(f1=5200, ring=9400, c=0.04, rel=(0.042, -14), body=1100),           # a small trackpad click
    dict(f1=3500, ring=7300, c=0.06, rel=(0.058, -11), body=760),            # a bigger, deeper mouse
    dict(f1=6000, ring=10500, c=0.03, rel=(0.036, -15), body=1400),          # a retractable pen
    dict(f1=4700, ring=8800, c=0.05, rel=(0.048, -13), body=1000),           # a quiet office mouse
]


def _snap(r, n, f1, ring, c, body, bright=1.0):
    """A microswitch / snap: a hard contact (broadband, a couple of ms: what a real click mostly is), the plastic
    shell's damped modes, the metal leaf's short ring, the housing's cavity."""
    shell = F.strike(F.modes(n, r, _j(r, f1, 3), 'shell', None, 0.0012, 0.6, beat=0, dense=40, dense_hi=3.5, dense_db=-4), r, c, 0.4)
    leaf = F.modes(n, r, _j(r, ring, 3), 'bar', [1.0, 0.5, 0.2], 0.002, 0.8, beat=0, jitter=0.02)
    cav = F.strike(F.modes(n, r, _j(r, body, 4), 'block', [1.0, 0.4, 0.2], 0.0025, 1.0, beat=0), r, c * 4, 0.2)
    con = F.tick_noise(n, r, 2000, 20000, 0.3) + 0.6 * F.tick_noise(n, r, 5000, 20000, 0.8)
    return 0.6 * peak1(shell) + 0.12 * bright * peak1(leaf) + 0.2 * peak1(cav) + 1.0 * bright * peak1(con)


def click(rng, v):
    p = CLICK[v % 5]; n = n_of(0.14)
    press = _snap(rng, n, p['f1'], p['ring'], p['c'], p['body'])
    t_rel, g_rel = p['rel']; rel = _snap(rng, n, p['f1'] * 1.08, p['ring'] * 1.05, p['c'] * 1.2, p['body'] * 1.1, 0.8)
    y = place(n, (press, 1.0, 0.0), (rel, db(g_rel), _j(rng, t_rel, 8)))
    return F.finish(_room(rng, F.sat(y, 1.2), 0.15, 0.125, -18), hp=300, lp=19000)


def tap(rng, v):
    """A fingertip on glass (a phone screen, a glass table): a short bright tink of the pane over the soft knock of the
    finger and the frame."""
    f1, damp, skin = [(1350, 0.016, -14), (1700, 0.012, -12), (1150, 0.02, -15), (2100, 0.01, -11), (1500, 0.014, -13)][v % 5]
    n = n_of(0.18)
    glass = F.modes(n, rng, _j(rng, f1, 4), 'plate', None, damp, 0.5, beat=1.0, dense=70, dense_hi=9, dense_db=-3)
    y = peak1(F.strike(glass, rng, _j(rng, 0.18, 10), 0.4))
    y += 0.3 * peak1(F.strike(F.modes(n, rng, _j(rng, 420, 6), 'block', None, 0.006, 1.0, beat=0), rng, 1.2, 0.2))
    y += db(skin + 8) * F.tick_noise(n, rng, 2000, 18000, 0.6, rise_ms=0.1)
    return F.finish(_room(rng, F.sat(y, 1.2), 0.22, 0.15, -16), hp=250, lp=18000)


def tick(rng, v):
    """A small mechanical tick: a clock escapement, a dial detent, a ratchet tooth, a watch, a plastic counter."""
    f1, ring, dec, c = [(2400, 5400, 0.004, 0.04), (1800, 4200, 0.005, 0.05), (3100, 6900, 0.003, 0.03),
                        (3800, 8600, 0.0025, 0.03), (1500, 3600, 0.006, 0.06)][v % 5]
    n = n_of(0.1)
    body = F.strike(F.modes(n, rng, _j(rng, f1, 4), 'shell', None, dec, 0.8, beat=0, dense=40, dense_hi=5, dense_db=-5), rng, c, 0.5)
    pin = F.modes(n, rng, _j(rng, ring, 3), 'bar', [1.0, 0.4, 0.15], 0.008, 0.7, beat=0)
    y = peak1(body) + 0.12 * peak1(pin) + 1.4 * F.tick_noise(n, rng, 2500, 20000, 0.5)
    return F.finish(_room(rng, F.sat(y, 1.3), 0.15, 0.125, -16), hp=450, lp=18000)


def _toggle(rng, v, on):
    """A rocker / lever switch: a little friction of the travel, the snap over centre, the spring's short ring."""
    f1 = [3300, 2800, 3800, 3000, 3500][v % 5] * (1.06 if on else 0.9); n = n_of(0.16)
    travel = F.filt(rng.standard_normal(n), hp=1500, lp=9000) * place(n, (np.hanning(n_of(0.016)), 1.0, 0.0))
    snap = _snap(rng, n, f1, f1 * 2.4, 0.05 if on else 0.07, f1 * 0.3, 1.0 if on else 0.8)
    spring = F.modes(n, rng, f1 * (1.7 if on else 1.5), 'bar', [1.0, 0.3], 0.01, 0.6, beat=2.0)
    y = place(n, (0.06 * peak1(travel), 1.0, 0.0), (snap, 1.0, 0.014), (0.07 * peak1(spring), 1.0, 0.014))
    return F.finish(_room(rng, F.sat(y, 1.3), 0.15, 0.125, -16), hp=250, lp=18000)


def toggle_on(rng, v): return _toggle(rng, v, True)
def toggle_off(rng, v): return _toggle(rng, v, False)


# ================================================================== something appears
def pop(rng, v):
    """A real pop: a pressure release (a sharp, broadband edge) exciting a cavity that rings for a few ms, the air
    rushing after it: a cork, a finger out of a cheek, bubble wrap, a cap, a cardboard tube."""
    kind = ['cork', 'mouth', 'wrap', 'cap', 'tube'][v % 5]; n = n_of(0.26); t = t_of(n)
    cav_f = {'cork': 700, 'mouth': 480, 'wrap': 1500, 'cap': 950, 'tube': 380}[kind] * float(np.exp(0.05 * rng.standard_normal()))
    rise = {'cork': 0.25, 'mouth': 0.9, 'wrap': 0.0, 'cap': 0.15, 'tube': 0.35}[kind]
    tau = {'cork': 0.02, 'mouth': 0.028, 'wrap': 0.008, 'cap': 0.014, 'tube': 0.026}[kind]
    f = cav_f * (1 + rise * (1 - np.exp(-t / 0.012)))                            # the cavity opening: pitch rises
    cav = np.sin(2 * np.pi * np.cumsum(f) / SR + rng.uniform(0, 6)) * np.exp(-t / tau) * (1 - np.exp(-t / 0.0008))
    cav += 0.35 * np.sin(2 * np.pi * np.cumsum(2.02 * f) / SR) * np.exp(-t / (tau * 0.5))
    edge = F.tick_noise(n, rng, 400, 14000, {'wrap': 0.3, 'cap': 0.4}.get(kind, 0.6), rise_ms=0.05)
    air = F.filt(rng.standard_normal(n), hp=2000, lp=12000) * np.exp(-t / 0.035) * (1 - np.exp(-t / 0.004))
    lvl = {'cork': (1.0, 0.6, 0.15), 'mouth': (1.0, 0.25, 0.08), 'wrap': (0.4, 1.0, 0.12), 'cap': (0.9, 0.7, 0.12), 'tube': (1.0, 0.4, 0.06)}[kind]
    y = lvl[0] * peak1(cav) + lvl[1] * edge + lvl[2] * peak1(air)
    if kind == 'wrap': y += 0.25 * place(n, (F.tick_noise(n_of(0.02), rng, 1500, 9000, 0.3), 1.0, 0.004))
    return F.finish(_room(rng, F.sat(y, 1.6), 0.18, 0.08, -18), hp=150, lp=16000)


def pop_soft(rng, v):
    """A soft rounded pop (the interface 'bloop'): lips releasing a closed mouth - a resonance gliding up through the
    vowel, a soft onset, breath in the tone, a small low thump."""
    f0, up, tau, breath = [(520, 0.9, 0.02, -12), (600, 0.7, 0.017, -13), (450, 1.1, 0.024, -11), (700, 0.55, 0.015, -14), (560, 0.8, 0.019, -12)][v % 5]
    n = n_of(0.2); t = t_of(n); f0 = _j(rng, f0, 3)
    f = f0 * (1 + up * (1 - np.exp(-t / 0.012)))
    e = (1 - np.exp(-t / 0.003)) * np.exp(-t / _j(rng, tau, 8))
    y = np.sin(2 * np.pi * np.cumsum(f) / SR) * e + 0.22 * np.sin(2 * np.pi * np.cumsum(2 * f) / SR) * e ** 1.5
    nz = F.shaped_noise(n, rng, lambda tt, ff: F.bump(ff, f0 * (1 + up * (1 - np.exp(-np.maximum(tt, 0) / 0.012))), 3.0) * (tt > -0.003))
    y = peak1(y) + db(breath) * peak1(nz) * e / (e.max() + 1e-12)
    y += 0.15 * peak1(F.thump(n, rng, 180, 120, 0.012, rise=0.002))
    y += db(-24) * F.tick_noise(n, rng, 2000, 12000, 0.4)
    return F.finish(_room(rng, F.sat(y, 1.3), 0.18, 0.1, -18), hp=120, lp=14000)


def reveal(rng, v):
    """A soft reveal: glass / celesta / music-box notes strummed upward over an airy shimmer into a plate (no hit)."""
    root = [2093.0, 1864.66, 2349.32, 1760.0, 2217.46][v % 5]
    chord = [(0, 4, 7, 11, 14), (0, 5, 9, 12, 16), (0, 7, 11, 14, 19), (0, 4, 9, 12, 16), (0, 3, 7, 10, 14)][v % 5]
    instr = ['glass', 'celesta', 'musicbox', 'glass', 'celesta'][v % 5]
    gaps = [_j(rng, 0.028, 15) for _ in chord[1:]]
    y = run(rng, instr, [ST(root, s) for s in chord], gaps, [0.55 + 0.08 * k for k in range(len(chord))][::-1])
    n = len(y)
    shimmer = F.shaped_noise(n, rng, lambda tt, ff: np.clip(tt / 0.1, 0, 1) ** 1.5 * np.exp(-np.maximum(tt - 0.1, 0) / 0.09)
                             * (F.bump(ff, 9000, 0.8) + 0.4 * F.bump(ff, 5000, 2.0)) * (tt > 0))
    y = peak1(y) + 0.3 * peak1(shimmer)
    return F.finish(F.space(y, F.plate_ir(rng, 0.7, 9000), 0.25), hp=400, lp=17000, floor_db=-58, release=0.5)


def _minnaert(r, n, f0, rise, tau, onset=0.003, harm=0.1, breath=0.05):
    """An air bubble in water (Minnaert resonance): a damped sine whose pitch rises as the bubble closes / surfaces,
    with a little of the surface's noise in its band."""
    t = t_of(n); f = f0 * (1 + rise * (1 - np.exp(-t / (tau * 0.9))))
    e = (1 - np.exp(-t / onset)) * np.exp(-t / tau)
    y = np.sin(2 * np.pi * np.cumsum(f) / SR + r.uniform(0, 6)) * e + harm * np.sin(4 * np.pi * np.cumsum(f) / SR) * e ** 1.5
    nz = F.filt(r.standard_normal(n), hp=f0 * 0.8, lp=f0 * 4.0) * e
    return peak1(y) + breath * peak1(nz)


def bubble(rng, v):
    """A message in: a water bloop - a bubble whose pitch rises as it closes, round, a smaller one after it."""
    f0, rise, tau = [(720, 0.8, 0.045), (820, 0.7, 0.04), (640, 0.95, 0.05), (900, 0.6, 0.036), (760, 0.75, 0.044)][v % 5]
    n = n_of(0.26)
    y = _minnaert(rng, n, _j(rng, f0, 3), rise, _j(rng, tau, 8), onset=0.008, harm=0.25, breath=0.12)
    y += db(-14) * place(n, (_minnaert(rng, n, f0 * 1.9, rise * 0.7, tau * 0.5), 1.0, _j(rng, 0.04, 10)))
    y += db(-26) * F.tick_noise(n, rng, 2500, 12000, 0.5)
    return F.finish(_room(rng, F.sat(y, 1.2), 0.22, 0.12, -18), hp=200, lp=14000)


def drip(rng, v):
    """A drop falling into water: the impact (a tiny splash), then the bubble it traps - its pitch sweeping up fast,
    the musical 'plink' - and sometimes a second, smaller one, in a tiled room."""
    f0, rise, tau, second = [(900, 1.4, 0.022, -16), (700, 1.7, 0.03, -18), (1250, 1.0, 0.016, -60), (560, 1.9, 0.035, -18), (1050, 1.2, 0.02, -20)][v % 5]
    n = n_of(0.3)
    splash = F.tick_noise(n, rng, 800, 12000, 0.8, rise_ms=0.15) * 0.4
    b = _minnaert(rng, n, _j(rng, f0, 4), rise, _j(rng, tau, 8), onset=0.0015)
    y = place(n, (splash, 1.0, 0.0), (b, 1.0, _j(rng, 0.004, 15)))
    if second > -59: y += db(second) * place(n, (_minnaert(rng, n, f0 * 1.6, rise * 0.8, tau * 0.6), 1.0, _j(rng, 0.03, 15)))
    return F.finish(_room(rng, y, 0.35, 0.2, -16, 4500), hp=150, lp=14000)


# ================================================================== messages and calls
def send(rng, v):
    """A message out: a quick swipe of air past the ear, a soft tonal lift riding it."""
    n = n_of(0.34); tc = 0.06 + 0.008 * v
    air = F.pass_by(n, rng, tc, 0.026, 0.05, _j(rng, 700 + 80 * v, 5), q=1.3, doppler=0.18, bright=0.6, body=0.3, body_f=380,
                    comb=0.3, flutter=0.06, hiss=0.3, slope=-3.5)
    t = t_of(n); f = (650 + 50 * v) * 2 ** (np.clip((t - 0.02) / 0.1, 0, 1) * 0.6)
    lift = np.sin(2 * np.pi * np.cumsum(f) / SR) * np.exp(-((t - tc) / 0.04) ** 2)
    y = peak1(air) + 0.14 * peak1(lift)
    return F.finish(_room(rng, y, 0.25, 0.125, -18), hp=250, lp=15000, release=tc + 0.15)


def notify(rng, v):
    """A notification: two notes on a real mallet instrument, the second ringing (vibraphone, marimba, kalimba, glass)."""
    root = [880.0, 1046.5, 987.77, 932.33, 1174.66][v % 5]
    iv = [(0, 7), (0, 4), (7, 12), (0, 5), (4, 9)][v % 5]
    instr = ['vibes', 'marimba', 'kalimba', 'glass', 'vibes'][v % 5]
    y = run(rng, instr, [ST(root, s) for s in iv], [_j(rng, 0.095, 6)], [1.0, 0.82],
            mix=[('glock', 2.0, -10)] if instr in ('marimba', 'vibes') else None)
    return F.finish(F.space(y, F.plate_ir(rng, 0.7, 9000), 0.16), hp=250, lp=16000, floor_db=-60, release=0.5)


def ring(rng, v):
    """One ring of a phone: a quick marimba / kalimba figure (never a buzzer)."""
    root = [1046.5, 987.77, 1174.66, 932.33, 1108.73][v % 5]
    pat = [(0, 7, 0, 7), (0, 4, 0, 4), (0, 5, 0, 5, 0), (7, 0, 7, 0), (0, 7, 12, 7)][v % 5]
    instr = ['marimba', 'kalimba', 'marimba', 'kalimba', 'marimba'][v % 5]
    gap = _j(rng, 0.064, 4)
    y = run(rng, instr, [ST(root, s) for s in pat], [gap] * (len(pat) - 1), [1.0, 0.78, 0.84, 0.74, 0.78][:len(pat)],
            mix=[('glock', 2.0, -12)] if instr == 'marimba' else None)
    return F.finish(_room(rng, y, 0.3, 0.25), hp=250, lp=16000, floor_db=-60, release=0.42)


def answer(rng, v):
    """A call is answered: two quick rising plucked notes (kalimba / marimba / music box)."""
    root = [740.0, 784.0, 698.46, 830.61, 659.26][v % 5]
    iv = [(0, 7), (0, 5), (0, 12), (0, 4), (0, 7)][v % 5]
    y = run(rng, ['kalimba', 'marimba', 'kalimba', 'marimba', 'musicbox'][v % 5], [ST(root, s) for s in iv],
            [_j(rng, 0.075, 6)], [1.0, 0.8])
    return F.finish(_room(rng, y, 0.3, 0.25), hp=250, lp=16000, floor_db=-60, release=0.3)


# ================================================================== results
def success(rng, v):
    """The payoff: a rising mallet arpeggio, marimba doubled by a glockenspiel an octave up, the top note ringing."""
    root = [783.99, 880.0, 698.46, 830.61, 739.99][v % 5]
    pat = [(0, 4, 7), (0, 7, 12), (0, 4, 12), (0, 5, 9), (0, 4, 7, 12)][v % 5]
    gaps = [_j(rng, 0.068, 6)] * (len(pat) - 1)
    y = run(rng, 'marimba', [ST(root, s) for s in pat], gaps, [1.0] + [0.68] * (len(pat) - 1), mix=[('glock', 2.0, -8)])
    return F.finish(F.space(y, F.plate_ir(rng, 0.8, 9000), 0.16), hp=200, lp=16000, floor_db=-60, release=0.6)


def error(rng, v):
    """Something went wrong, gently: two low, short, muted notes falling - a wooden bar damped by the hand with a soft
    rubbery growl under it (a 'bonk-bonk', never an alarm)."""
    root = [440.0, 415.3, 466.16, 392.0, 493.88][v % 5]
    lo = ST(root, -3 if v % 2 else -2); gap = _j(rng, 0.11, 5)
    y = run(rng, ['felt', 'wood', 'felt', 'wood', 'felt'][v % 5], [root, lo], [gap], [1.0, 0.78], tail=0.25, damp=0.06)
    n = len(y); t = t_of(n)
    growl = np.zeros(n)
    for f, t0 in ((root, 0.0), (lo, gap)):
        k = t >= t0; tt = t[k] - t0
        growl[k] += np.sign(np.sin(2 * np.pi * f * tt)) * np.exp(-tt / 0.05) * (1 - np.exp(-tt / 0.004))
    knockn = F.shaped_noise(n, rng, lambda tt, ff: (np.exp(-np.maximum(tt, 0) / 0.012) * (tt >= 0) + np.exp(-np.maximum(tt - gap, 0) / 0.012) * (tt >= gap)) * F.bump(ff, 900, 0.8))
    y = peak1(y) + 0.28 * peak1(F.filt(growl, lp=1500)) + 0.25 * peak1(knockn)
    return F.finish(_room(rng, F.sat(y, 1.5), 0.25, 0.2), hp=120, lp=10000, floor_db=-60)


def mallet(rng, v):
    """One mallet note: glockenspiel, celesta, marimba, a vibraphone, a music-box tine."""
    instr, f0, vel = [('glock', 1318.51, 0.9), ('celesta', 1046.5, 0.85), ('marimba', 523.25, 0.95), ('vibes', 698.46, 0.85),
                      ('musicbox', 1567.98, 0.9)][v % 5]
    y = note(rng, instr, f0, vel)
    if instr == 'glock': y += db(-9) * note(rng, 'glock', f0 / 2, 0.7, length=len(y) / SR)
    return F.finish(F.space(y, F.plate_ir(rng, 0.7, 9000), 0.14), hp=150, lp=16000, floor_db=-58, release=0.5)


def chime(rng, v):
    """A quick run of mallet notes (a flourish, up in thirds, a falling three, a marimba climb, a sparkle arc);
    the first note is the loudest: the event is the run's start."""
    root, steps, gap, instr = [(1046.5, (0, 4, 7, 11), 0.045, 'glock'), (1046.5, (0, 4, 7, 12), 0.09, 'vibes'),
                               (1567.98, (0, -3, -7), 0.09, 'celesta'), (523.25, (0, 2, 4, 7), 0.075, 'marimba'),
                               (1174.66, (0, 5, 9, 12, 9), 0.06, 'glock')][v % 5]
    y = run(rng, instr, [ST(root, s) for s in steps], [_j(rng, gap, 4)] * (len(steps) - 1),
            [1.0] + [0.62 - 0.04 * k for k in range(len(steps) - 1)])
    return F.finish(F.space(y, F.plate_ir(rng, 0.7, 9000), 0.15), hp=150, lp=16000, floor_db=-58, release=0.68)


def scan(rng, v):
    """A scan passes: an electronic beam sweeping across - a steady, warbling carrier with its FM shimmer, a filter
    opening as the beam comes over and closing as it leaves, a thin band of noise riding it."""
    T = [0.7, 0.6, 0.8, 0.55, 0.75][v % 5]; f0 = [620.0, 540.0, 700.0, 580.0, 660.0][v % 5]; wob = [34, 28, 40, 30, 36][v % 5]
    n = n_of(T + 0.08); t = t_of(n); u = np.clip(t / T, 0, 1)
    env = np.sin(np.pi * u) ** 1.3
    f = f0 * 2 ** (0.15 * u)
    car = np.sin(2 * np.pi * np.cumsum(f) / SR + 1.4 * np.sin(2 * np.pi * np.cumsum(f * 2.0) / SR))
    car *= 1 - 0.3 * (0.5 + 0.5 * np.sin(2 * np.pi * wob * t))
    cut = 900 * 2 ** (3.2 * np.sin(np.pi * u))
    car = F.filt(car, hp=200) * env
    hiss = F.shaped_noise(n, rng, lambda tt, ff: np.sin(np.pi * np.clip(tt / T, 0, 1)) ** 1.5 * (tt >= 0) * (tt <= T) * F.bump(ff, 900 * 2 ** (3.2 * np.sin(np.pi * np.clip(tt / T, 0, 1))), 5.0))
    bright = np.zeros(n); k = n_of(0.02)
    for i in range(0, n, k):                                        # the moving filter, block by block (smooth enough at 20 ms)
        seg = car[i:i + 2 * k]; bright[i:i + len(seg)] += F.filt(seg, lp=float(cut[min(n - 1, i + k)])) * np.hanning(len(seg)) if len(seg) > 8 else 0
    y = peak1(bright) + 0.12 * peak1(hiss)
    return F.finish(_room(rng, y, 0.35, 0.2, -16), hp=250, lp=14000)

# ================================================================== objects
def drop(rng, v):
    """An item lands in its slot: it touches down on the tray and seats with a bright plastic snap."""
    f1, mat = [(1900, 'shell'), (1500, 'block'), (2300, 'shell'), (1300, 'block'), (2000, 'plate')][v % 5]; n = n_of(0.18)
    land = F.strike(F.modes(n, rng, _j(rng, f1, 4), mat, None, 0.006, 0.9, dense=40, dense_hi=6, dense_db=-4), rng, 0.25, 0.4)
    seat = _snap(rng, n, f1 * 2.4, f1 * 5, 0.04, f1 * 0.6, 1.0)
    y = place(n, (0.6 * peak1(land), 1.0, 0.0), (seat, 1.0, _j(rng, 0.008, 15)))
    y += 0.5 * F.filt(rng.standard_normal(n), hp=3000, lp=18000) * place(n, (np.exp(-t_of(n_of(0.05)) / 0.012), 1.0, 0.008))
    return F.finish(_room(rng, F.sat(y, 1.4), 0.2, 0.15, -16), hp=300, lp=18000)


def pick(rng, v):
    """An item is picked up: the soft rustle of lifting it off the surface and a faint release tick."""
    T = [0.16, 0.13, 0.19, 0.14, 0.17][v % 5]; n = n_of(T + 0.12)
    def mag(t, f):
        u = np.clip(t / T, 0, 1); a = (np.sin(np.pi * u) ** 1.5) * (t >= 0) * (t <= T)
        return a * (F.bump(f, 1800 + 300 * v + 1200 * u, 1.1) + 0.3 * F.bump(f, 5000, 1.0))
    rustle = F.shaped_noise(n, rng, mag) * np.clip(1 + 0.12 * F.smooth_noise(n, rng, 60), 0.2, None)
    tk = _snap(rng, n, 3600, 7800, 0.07, 1500, 0.5)
    y = peak1(rustle) + 0.2 * place(n, (peak1(tk), 1.0, T * 0.3))
    return F.finish(_room(rng, y, 0.2, 0.1, -18), hp=500, lp=16000)


def stamp(rng, v):
    """A rubber stamp landing on paper on a desk: the paper's slap under the rubber, the handle's thud into the desk."""
    n = n_of(0.3); f_desk = [330, 300, 360, 310, 340][v % 5]
    desk = F.strike(F.modes(n, rng, _j(rng, f_desk, 4), 'plate', None, 0.018, 0.8, dense=60, dense_hi=20, dense_db=-6), rng, 2.0, 0.3)
    rubber = F.strike(F.modes(n, rng, _j(rng, 900, 6), 'membrane', None, 0.004, 0.6, dense=40, dense_hi=8, dense_db=-4), rng, 1.0, 0.5)
    paper = F.shaped_noise(n, rng, lambda t, f: np.exp(-np.maximum(t, 0) / 0.01) * (t > 0) * F.bump(f, 2500, 0.5))
    y = 0.7 * peak1(desk) + 0.7 * peak1(rubber) + 0.8 * peak1(paper) + 0.25 * peak1(F.thump(n, rng, 160, 110, 0.025))
    return F.finish(_room(rng, F.sat(F.glue(y, -16, 3.0), 1.8), 0.25, 0.15, -16), hp=90, lp=14000)


def knock(rng, v):
    """A knuckle or a stick on wood: a wooden block, a hollow box, a desk, a door, a temple block."""
    f1, mat, dec, c, body = [(620, 'block', 0.010, 0.5, 0.5), (430, 'shell', 0.014, 0.7, 0.8), (360, 'plate', 0.012, 0.9, 0.9),
                             (330, 'plate', 0.016, 1.0, 1.0), (760, 'block', 0.014, 0.35, 0.3)][v % 5]
    n = n_of(0.26)
    wood = F.strike(F.modes(n, rng, _j(rng, f1, 4), mat, None, dec * 1.6, 1.1, beat=0.6, dense=90, dense_hi=14, dense_db=-2,
                            bend=0.03, bend_ms=2.0, partial_tilt=0.4), rng, c, 0.4)
    y = peak1(wood) + body * 0.35 * place(n, (peak1(F.strike(F.body_ir(rng, 110, 450, 10, 0.012), rng, 1.0)), 1.0, 0.0))
    y += 0.55 * F.tick_noise(n, rng, 1000, 16000, 0.6) + 0.3 * peak1(F.thump(n, rng, 150, 105, 0.03))
    return F.finish(_room(rng, F.sat(y, 1.3), 0.18, 0.06, -18), hp=90, lp=15000)


# ================================================================== movement
PASS = {   # tc (s), approach, recede, resonance (Hz), q, doppler, bright, body, whistle, flutter, comb
    'whip':   [(0.035, 0.012, 0.02, 1300, 1.8, 0.2, 0.7, 0.4, 0.0, 0.12, 0.45), (0.035, 0.013, 0.022, 1100, 1.6, 0.22, 0.6, 0.5, 0.0, 0.14, 0.45),
               (0.03, 0.011, 0.018, 1600, 2.0, 0.18, 0.8, 0.3, 0.0, 0.1, 0.4), (0.035, 0.012, 0.022, 950, 1.6, 0.2, 0.6, 0.6, 0.0, 0.15, 0.5),
               (0.033, 0.012, 0.02, 1400, 1.8, 0.24, 0.7, 0.4, 0.0, 0.12, 0.45)],
    'swish':  [(0.055, 0.024, 0.045, 1000, 1.6, 0.15, 0.6, 0.5, 0.0, 0.14, 0.45), (0.055, 0.026, 0.05, 850, 1.5, 0.14, 0.5, 0.6, 0.0, 0.16, 0.5),
               (0.05, 0.022, 0.04, 1250, 1.8, 0.16, 0.7, 0.4, 0.0, 0.12, 0.4), (0.055, 0.025, 0.045, 900, 1.5, 0.12, 0.5, 0.6, 0.0, 0.16, 0.5),
               (0.055, 0.024, 0.046, 1100, 1.6, 0.15, 0.6, 0.5, 0.0, 0.14, 0.45)],
    'whoosh': [(0.1, 0.05, 0.09, 600, 1.6, 0.14, 0.4, 0.55, 0.0, 0.14, 0.5), (0.1, 0.055, 0.1, 400, 1.4, 0.12, 0.35, 1.1, 0.0, 0.16, 0.5),
               (0.095, 0.045, 0.085, 580, 1.8, 0.15, 0.5, 0.9, 0.0, 0.12, 0.45), (0.11, 0.06, 0.11, 360, 1.4, 0.12, 0.3, 1.2, 0.0, 0.16, 0.55),
               (0.1, 0.05, 0.095, 520, 1.6, 0.16, 0.4, 1.0, 0.0, 0.14, 0.5)],
}


def _pass(rng, v, kind, length):
    tc, wi, wo, fr, q, dop, br, body, wh, fl, comb = PASS[kind][v % 5]; n = n_of(length); body *= 0.8
    y = F.pass_by(n, rng, tc, _j(rng, wi, 6), _j(rng, wo, 6), _j(rng, fr, 5), q=q, doppler=dop, bright=br, body=body,
                  body_f=fr * 0.6, whistle=wh, flutter=fl * 0.5, comb=comb * 0.7, hiss=0.32, slope=-3.0)
    return F.finish(_room(rng, y, {'whip': 0.25, 'swish': 0.3, 'whoosh': 0.35}[kind], 0.25, -16), hp=90, lp=15000, floor_db=-58,
                    release=tc + {'whip': 0.1, 'swish': 0.14, 'whoosh': 0.2}[kind])


def whip(rng, v): return _pass(rng, v, 'whip', 0.3)
def swish(rng, v): return _pass(rng, v, 'swish', 0.4)
def whoosh(rng, v): return _pass(rng, v, 'whoosh', 0.55)


def _swoosh(rng, v, up):
    """A tonal swoosh: a pass with a gliding, slightly whistling tone; up = rises into its peak (the arrival),
    down = falls away from it."""
    n = n_of(0.46); t = t_of(n); tc = 0.32 if up else 0.08
    air = F.pass_by(n, rng, tc, 0.16 if up else 0.04, 0.04 if up else 0.16, (800 + 80 * v), q=1.3,
                    doppler=0.25, bright=0.6, body=0.5, body_f=420, flutter=0.06, comb=0.3, hiss=0.3, approach=1.2, recede=1.6)
    f = (380 + 30 * v) * 2 ** ((t / 0.46) * 1.6 if up else (1 - t / 0.46) * 1.6)
    u = (t - tc) / np.where(t < tc, 0.16 if up else 0.04, 0.04 if up else 0.16)
    tone = (np.sin(2 * np.pi * np.cumsum(f) / SR) + 0.3 * np.sin(4 * np.pi * np.cumsum(f) / SR)) / (1 + u * u) ** 1.4
    y = peak1(air) + 0.3 * peak1(tone)
    return F.finish(_room(rng, y, 0.3, 0.2, -16), hp=200, lp=15000, floor_db=-58, release=tc + 0.18)


def swoosh_up(rng, v): return _swoosh(rng, v, True)
def swoosh_down(rng, v): return _swoosh(rng, v, False)


def whoosh_thump(rng, v):
    """A big low air pass landing on a hit: a heavy object passing close, then a soft kick and the room."""
    tc, wi, fr, f0, f1, tau = [(0.2, 0.1, 520, 120, 55, 0.12), (0.22, 0.11, 420, 95, 45, 0.18), (0.17, 0.08, 650, 130, 60, 0.08),
                               (0.15, 0.07, 600, 140, 62, 0.09), (0.24, 0.12, 480, 105, 50, 0.15)][v % 5]
    n = n_of(tc + 0.8)
    air = F.pass_by(n, rng, tc, wi, 0.16, fr, q=1.4, doppler=0.12, bright=0.4, body=1.0, body_f=200, flutter=0.15, comb=0.45, hiss=0.12)
    hit = place(n, (F.thump(n, rng, f0, f1, tau, glide=0.02) + 0.3 * F.tick_noise(n, rng, 600, 5000, 1.5), 1.0, tc))
    y = peak1(air) + 0.9 * peak1(hit)
    return F.finish(_room(rng, F.sat(y, 1.6), 0.8, 0.5, -10, 3500), hp=30, lp=13000, floor_db=-60)


# ================================================================== cinema
def impact(rng, v):
    """A cinematic impact: a sub kick, a mid punch, a metal / wood transient, debris air and a big hall tail."""
    n = n_of(1.6)
    f0, f1, mat = [(95, 38, 'plate'), (80, 34, 'bell'), (110, 42, 'block'), (90, 36, 'plate'), (100, 40, 'bell')][v % 5]
    sub = F.thump(n, rng, f0, f1, 0.35, glide=0.05, rise=0.002)
    punch = F.shaped_noise(n, rng, lambda tt, ff: np.exp(-np.maximum(tt, 0) / 0.04) * (tt >= 0) * F.bump(ff, 220, 0.7))
    metal = F.strike(F.modes(n, rng, 180 + 20 * v, mat, None, 0.25, 0.7, beat=0, dense=40, dense_hi=40, dense_db=-8), rng, 0.6, 0.4)
    debris = F.shaped_noise(n, rng, lambda tt, ff: np.exp(-np.maximum(tt, 0) / 0.25) * (tt >= 0) * F.tilt(ff, -4) * (1 - np.exp(-np.maximum(tt, 0) / 0.01)))
    y = peak1(F.sat(sub, 2.0)) + 0.6 * peak1(punch) + 0.3 * peak1(metal) + 0.18 * peak1(debris) + 0.45 * F.tick_noise(n, rng, 500, 9000, 1.0)
    y = F.space(y, F.room_ir(rng, 1.4, early=10, early_ms=(4, 30), early_db=-6, damp=3500, build_ms=15), 0.35)
    return F.finish(F.glue(y, -10, 2.5, 5, 120), hp=28, lp=12000, floor_db=-60, fade_ms=60)


def sub_drop(rng, v):
    """A sub drop: a pitched sub falling an octave and more, warmed by saturation, a little rumble under it."""
    n = n_of(1.7); t = t_of(n); f0, f1, tau = [(80, 30, 0.45), (72, 28, 0.55), (86, 33, 0.4), (76, 30, 0.5), (82, 31, 0.48)][v % 5]
    f = f1 + (f0 - f1) * np.exp(-t / tau)
    s = np.sin(2 * np.pi * np.cumsum(f) / SR) * (1 - np.exp(-t / 0.01)) * np.exp(-t / (tau * 1.9))
    y = F.sat(s, 2.2) + 0.08 * peak1(F.shaped_noise(n, rng, lambda tt, ff: np.exp(-np.maximum(tt, 0) / 0.4) * (tt >= 0) * F.bump(ff, 70, 1.0)))
    return F.finish(y, hp=24, lp=6000, floor_db=-60, fade_ms=80, release=1.05, release_tau=0.12)


def riser(rng, v):
    """A riser: a dark noise bed opening upward, a rising tone and its fifth, a tremolo that speeds up, building to
    the END (the event) and stopping on it into a short bloom of its own room."""
    T = [2.2, 2.6, 1.8, 3.0, 2.4][v % 5]; n = n_of(T + 0.06); t = t_of(n); u = np.clip(t / T, 0, 1)
    def mag(tt, f):
        uu = np.clip(tt / T, 0, 1); a = (uu ** 2.0) * (tt <= T) + (tt > T) * np.exp(-(tt - T) / 0.02)
        fc = 200 * (16 ** uu)
        return a * (F.bump(f, fc, 2.0) + 0.5 * F.bump(f, fc * 0.5, 1.5) + 0.05 * F.tilt(f, -4))
    noise = F.shaped_noise(n, rng, mag)
    f = (110 + 15 * v) * 2 ** (u * 2.0)
    env = np.where(t <= T, u ** 2.0, np.exp(-(t - T) / 0.02))
    tone = (np.sin(2 * np.pi * np.cumsum(f) / SR) + 0.5 * np.sin(2 * np.pi * np.cumsum(1.5 * f) / SR)
            + 0.25 * np.sin(2 * np.pi * np.cumsum(2.0 * f * (1.003)) / SR)) * env
    trem = 1 - 0.4 * (1 - u ** 6) * (0.5 + 0.5 * np.sin(2 * np.pi * np.cumsum(3 + 16 * u ** 2) / SR))
    crest = 1 + 0.5 * np.clip((t - (T - 0.04)) / 0.03, 0, 1) ** 2 * (t <= T)          # the last 40 ms lift: the peak IS the end
    sub = np.sin(2 * np.pi * np.cumsum(45 * 2 ** (0.6 * u)) / SR) * env
    y = (peak1(noise) + 0.35 * peak1(F.sat(tone, 1.5)) + 0.3 * sub) * trem * crest
    y = F.space(y, F.plate_ir(rng, 1.3, 5000), 0.3)                          # it stops on the event and blooms in its room
    return F.finish(y, hp=35, lp=13000, floor_db=-60, fade_ms=60)


def cut_hit(rng, v):
    """A short punchy hit on a hard cut: kick body, sub tail, a snap of noise, a short room."""
    n = n_of(0.8); f0, f1, tau, snap = [(170, 48, 0.12, 0.5), (220, 52, 0.08, 0.7), (140, 44, 0.16, 0.35), (190, 50, 0.1, 0.6), (160, 46, 0.14, 0.45)][v % 5]
    kick = F.thump(n, rng, f0, f1, tau, glide=0.018, rise=0.0008)
    sn = F.shaped_noise(n, rng, lambda tt, ff: np.exp(-np.maximum(tt, 0) / 0.02) * (tt >= 0) * F.bump(ff, 1800, 0.5))
    y = peak1(F.sat(kick, 2.4)) + snap * 0.5 * peak1(sn) + 0.3 * F.tick_noise(n, rng, 1500, 9000, 0.4)
    y = F.space(y, F.room_ir(rng, 0.5, early_db=-8, damp=4000), 0.12)
    return F.finish(F.glue(y, -10, 3.0, 2, 80), hp=28, lp=12000, floor_db=-60, fade_ms=40)


def swell(rng, v):
    """A reverse cymbal: a real crash (a wash of metal partials and noise, its highs dying first) played backwards,
    ending on the peak with the crash's first few milliseconds."""
    L = [1.0, 1.3, 1.1, 0.8, 1.45][v % 5]; m = n_of(L); t = t_of(m)
    cymb = F.modes(m, rng, _j(rng, 2400 + 200 * v, 4), 'plate', [0.2] * 12, L * 0.4, 0.3, beat=0, dense=80, dense_hi=5, dense_db=-2)
    wash = F.shaped_noise(m, rng, lambda tt, ff: np.exp(-np.maximum(tt, 0) / (L * 0.35 / (1 + (ff / 12000) ** 1.5))) * (tt >= 0)
                          * F.bump(ff, 6500, 0.5) * (1 - np.exp(-np.maximum(tt, 0) / 0.002)))
    crash = 0.5 * peak1(F.strike(cymb, rng, 0.2)) + peak1(wash)
    crash = peak1(crash) * np.exp(-t / (L * 0.45))
    rev = crash[::-1].copy()
    k = n_of(0.07); hit = peak1(crash[:k]) * np.linspace(1, 0, k) ** 2
    y = np.concatenate([rev, hit * 0.6])
    return F.finish(y, hp=300, lp=14000, floor_db=-60, fade_ms=20)


def glitch(rng, v):
    """A digital glitch that hits first: a crushed, stuttering buffer (studio/sound/designs.py) in the bank's room."""
    from .designs import glitch as old
    y = old(rng, v).astype(np.float64)
    return F.finish(_room(rng, y, 0.2, 0.125), hp=150, lp=13000)


DESIGNS = {
    'click': click, 'tap': tap, 'tick': tick, 'toggle_on': toggle_on, 'toggle_off': toggle_off,
    'pop': pop, 'pop_soft': pop_soft, 'reveal': reveal, 'bubble': bubble, 'drip': drip,
    'send': send, 'notify': notify, 'ring': ring, 'answer': answer,
    'success': success, 'error': error, 'mallet': mallet, 'chime': chime, 'scan': scan,
    'drop': drop, 'pick': pick, 'stamp': stamp, 'knock': knock,
    'whip': whip, 'swish': swish, 'whoosh': whoosh, 'swoosh_up': swoosh_up, 'swoosh_down': swoosh_down,
    'whoosh_thump': whoosh_thump, 'impact': impact, 'sub_drop': sub_drop, 'riser': riser, 'cut_hit': cut_hit,
    'swell': swell, 'glitch': glitch,
}
