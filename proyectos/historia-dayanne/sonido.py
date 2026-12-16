import soundfile as sf, numpy as np, glob, os
A = os.path.dirname(os.path.abspath(__file__)); K = A + '/../../kit/sonidos/'; SR = 48000; N = int(6.7 * SR); o = np.zeros((N + SR, 2)); r = np.random.default_rng(3)
def l(n): y, s = sf.read(K + n + '.wav', always_2d=True); assert s == SR, s; return np.repeat(y, 2, 1) if y.shape[1] == 1 else y
def m(n, t, g, d=None, pico=True, pan=0):
    y = l(n); e = np.abs(y).mean(1); k = int(np.argmax(e > e.max() * .35)) if pico else 0; y = y[max(0, k - 240):]; y = y / (np.abs(y).max() + 1e-9)
    if d: y = y[:int(d * SR)].copy(); c = min(len(y), 1200); y[-c:] *= np.linspace(1, 0, c)[:, None]
    i = max(0, int(t * SR) - 240); q = y[:len(o) - i] * 10 ** (g / 20) * np.array([1 - max(0, pan), 1 + min(0, pan)]); o[i:i + len(q)] += q
P = [x for x in sorted(os.path.basename(f)[:-4] for f in glob.glob(K + 'papel/*.wav'))]; print(P)
corto = [p for p in P if any(z in p for z in ('golpe', 'toque', 'carta', 'posa', 'hoja', 'pasa'))] or P; rasga = [p for p in P if 'rasg' in p] or P
for j in range(10): m('papel/' + corto[j % len(corto)], (.2 + j * .07 if j < 2 else .34 + (j - 2) * .07) + .16, -13 + r.normal(0, 1), .12, pan=(j - 5) * .07)
m('papel/' + rasga[0], .02, -9, .45, False); m('papel/' + rasga[1 % len(rasga)], 2.15, -7, .5, False); m('papel/' + rasga[2 % len(rasga)], 4.36, -7, .5, False)
m('escritura/marcador_1', .62, -17, .3); m('escritura/marcador_2', .86, -13, .4); m('escritura/marcador_grueso_1', 1.36, -12, .35)
m('escritura/marcador_grueso_2', 2.62, -10, 1.0); m('escritura/marcador_1', 3.12, -14, .5)
for j in range(5): m('papel/' + corto[j % len(corto)], 4.92 + j * .06 + .16, -13, .12, pan=(j - 2) * .12)
for j in range(6): m('papel/' + corto[(j + 2) % len(corto)], 5.32 + j * .06 + .16, -12, .12, pan=(j - 2) * .12)
m('escritura/marcador_grueso_3', 4.68, -15, .4); o = o[:N]; o[-2400:] *= np.linspace(1, 0, 2400)[:, None]; o *= 10 ** (-3 / 20) / np.abs(o).max(); sf.write(A + '/trabajo/s.wav', o, SR)
