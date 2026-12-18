"""Sonido del video: cuarto con reloj y zumbido que se apaga de golpe en cada silencio; en el tercero, respiración."""
import numpy as np, soundfile as sf, os
from scipy.signal import butter, sosfilt, resample_poly, fftconvolve
A = os.path.dirname(os.path.abspath(__file__)); K = A + '/../../kit/sonidos/'; R = 48000; D = 15.5; N = int(R * D); g = np.random.default_rng(8)
SIL = [(2.2, 3.4), (4.9, 6.3), (7.4, 11.9)]
def bp(x, a, b, o=2): return sosfilt(butter(o, [a, b], 'band', fs=R, output='sos'), x)
def lp(x, a, o=2): return sosfilt(butter(o, a, 'low', fs=R, output='sos'), x)
def lee(f):
    x, r = sf.read(K + f + '.wav', always_2d=True); x = x.mean(1); x = resample_poly(x, R, r) if r != R else x; return x / (abs(x).max() + 1e-9)
def pon(m, x, t, v=1., pan=0.):
    i = int(t * R); n = min(len(x), N - i)
    if n > 0: m[i:i + n, 0] += x[:n] * v * np.cos((pan + 1) * np.pi / 4) * 1.414; m[i:i + n, 1] += x[:n] * v * np.sin((pan + 1) * np.pi / 4) * 1.414
t = np.arange(N) / R; cuarto = np.zeros((N, 2)); seco = np.zeros((N, 2))
for c in (0, 1): cuarto[:, c] += lp(g.normal(0, 1, N), 240) * .10 + bp(g.normal(0, 1, N), 300, 900, 1) * .010 * (1 + .7 * np.sin(2 * np.pi * .23 * t + c)) + sum(np.sin(2 * np.pi * 60 * h * t + h * c * .3) * a for h, a in ((2, .012), (4, .007), (6, .004), (10, .0015)))
tic = [lee(f'tiempo/segundero_{k}') for k in (1, 2)]
for k in range(13): pon(cuarto, tic[k % 2][:int(.4 * R)], .35 + k * .5, .30 if k % 2 == 0 else .24, -.35)
e = np.ones(N)
for a, b in SIL: e[int(a * R):int(b * R)] = 0
e[int(11.9 * R):] = 0; e = np.convolve(e, np.ones(240) / 240, 'same'); cuarto *= e[:, None] * np.clip(t / .25, 0, 1)[:, None]
def respira(dur_in, dur_ex, cerca=1., aspera=.4):
    """Entra aire, pausa mínima, sale más grave y con la garganta seca."""
    def parte(d, F, sube, rasp):
        n = int(d * R); x = g.normal(0, 1, n); y = sum(bp(x, f * .80, f * 1.22, 2) * a for f, a in F); u = np.linspace(0, 1, n); env = np.sin(np.pi * u ** sube) ** 1.5
        f0 = 31 + np.cumsum(g.normal(0, .02, n)) * .02; ph = np.cumsum(f0) / R; pulso = np.exp(-((ph % 1) * 9)); pulso = np.convolve(pulso, np.ones(40) / 40, 'same')
        return y * env * ((1 - rasp) + rasp * pulso * 2.4)
    a = parte(dur_in, [(620, .5), (1500, .9), (2700, .75), (4300, .35 * cerca)], 1.35, aspera * .5); b = parte(dur_ex, [(380, 1.1), (900, .9), (1750, .5), (3100, .22 * cerca)], .62, aspera)
    z = np.concatenate([a, np.zeros(int(.10 * R)), b]); return z / abs(z).max()
resp = np.zeros((N, 2)); B = [(7.95, .75, .95, .20, .55), (9.75 - .0, .70, .95, .42, .30)]
for a, i, x, v, pan in B: pon(resp, respira(i, x, v * 2, .45), a, v, pan)
n = int(.5 * R); ir = g.normal(0, 1, n) * np.exp(-np.linspace(0, 9, n)); ir = lp(ir, 3200); ir /= np.sqrt((ir ** 2).sum())
eco = np.stack([fftconvolve(resp[:, c], ir)[:N] for c in (0, 1)], 1); seco += resp * .85 + eco * .22
pon(seco, lee('interfaz/interruptor_1'), 5.02, .22, -.5); pon(seco, lee('madera/crujido_1'), 5.45, .17, .5); pon(seco, lee('interfaz/interruptor_2'), 8.02, .30, -.5); pon(seco, lee('madera/crujido_2'), 9.05, .13, .4); pon(seco, lee('interfaz/interruptor_1'), 10.85, .34, -.5); pon(seco, lee('interfaz/interruptor_2'), 11.42, .34, -.5)
# tensión que casi no se nota y golpe seco al irse la luz
u = np.clip((t - 8.0) / 3.8, 0, 1) * (t < 11.9); ten = (np.sin(2 * np.pi * 41 * t) + .7 * np.sin(2 * np.pi * 43.4 * t) + .25 * np.sin(2 * np.pi * 82.6 * t)) * u ** 1.6 * .11; seco += ten[:, None]
for f, v in (('golpes/tambor_1', .75), ('objetos/puerta_1', .50)): pon(seco, lee(f), 11.9, v)
q = np.arange(int(1.6 * R)) / R; pon(seco, np.sin(2 * np.pi * (38 * q + 14 * (1 - np.exp(-q * 9)) / 9)) * np.exp(-q * 3.2) * np.clip(q / .004, 0, 1), 11.9, .6)
pon(seco, respira(.0 + .62, 1.0, 1., .5), 13.55, .34, -.9)       # la última, pegada al oído izquierdo
m = cuarto * 1.15 + seco; m = np.stack([sosfilt(butter(2, 28, 'high', fs=R, output='sos'), m[:, c]) for c in (0, 1)], 1); m *= np.clip((D - t) / .15, 0, 1)[:, None]; m = np.tanh(m * 1.5) / 1.5; m *= .84 / abs(m).max()
sf.write(A + '/trabajo/audio.wav', m, R, subtype='PCM_24')
w = R // 30; env = np.array([np.sqrt((m[i * w:(i + 1) * w] ** 2).mean()) for i in range(int(D * 30))]); rv = np.array([np.sqrt((resp[i * w:(i + 1) * w] ** 2).mean()) for i in range(int(D * 30))]); np.save(A + '/trabajo/resp.npy', rv / rv.max()); print([round(20 * np.log10(env[int(a * 30):int(b * 30)].mean() + 1e-9), 1) for a, b in ((.5, 2.1), (2.4, 3.3), (3.6, 4.8), (8, 9.5), (9.8, 11.3), (11.9, 12.6), (13.6, 15))])
