#!/usr/bin/env python3
"""Banda sonora original a 60 pulsos por minuto: cada segundo del video cae en un tiempo. Piano, arpa y chelos reales (CC0)."""
import sys, os, subprocess, numpy as np, soundfile as sf
A = os.path.dirname(os.path.abspath(__file__)); K = A + '/../../kit/sonidos/'; sys.path.insert(0, K + 'scripts')
import banda as B
from pedalboard import Pedalboard, Reverb, LowpassFilter, HighpassFilter, Limiter, Compressor, HighShelfFilter
SR = 48000; N = SR * 30; db = lambda d: 10 ** (d / 20)
pistas = {k: np.zeros((N + SR * 6, 2)) for k in ('piano', 'chelo', 'fondo', 'grave', 'brillo', 'efecto', 'real')}
def mete(p, y, t, g=0., pan=0., entra=0, sale=0):
    y = np.asarray(y, float); y = np.stack([y, y], 1) if y.ndim == 1 else y[:, :2].copy()
    if entra: n = min(len(y), int(entra * SR)); y[:n] *= (np.linspace(0, 1, n) ** 1.5)[:, None]
    if sale: n = min(len(y), int(sale * SR)); y[-n:] *= (np.linspace(1, 0, n) ** 1.5)[:, None]
    y *= db(g) * np.array([np.cos((pan + 1) * np.pi / 4), np.sin((pan + 1) * np.pi / 4)]) * 1.414; i = int(t * SR)
    if i < 0: y = y[-i:]; i = 0
    d = pistas[p]; n = min(len(y), len(d) - i); d[i:i + n] += y[:n]
def lee(f, a=0, d=None):
    f = f if f.startswith('/') else K + f; c = ['ffmpeg', '-v', 'error', '-ss', str(a)] + (['-t', str(d)] if d else []) + ['-i', f, '-f', 'f32le', '-ac', '2', '-ar', str(SR), '-']
    return np.frombuffer(subprocess.run(c, capture_output=True, check=True).stdout, '<f4').reshape(-1, 2).astype(float)
real = lambda n, a=0, d=None: lee(f'{A}/material/sonido/{n}.wav', a, d)
def pico(y): return int(np.abs(y).mean(1).argmax()) / SR
def al_pico(p, f, t, g, pan=0): y = lee(f); mete(p, y, t - pico(y), g, pan)
def toca(i, n, t, v=.6, d=1., g=0., pan=0., p=None): mete(p or {'cellos': 'chelo', 'piano': 'piano'}.get(i, 'brillo'), B.tocar(i, n, v, d), t, g, pan)
def filtro(y, *f): return Pedalboard(list(f))(np.asarray(y, np.float32).T, SR).T.astype(float)
rng = np.random.default_rng(30)

# ── música ──
for t, n, v in ((.12, 'D4', .42), (1, 'A4', .40), (2, 'F4', .42), (3, 'E4', .46)): toca('piano', n, t, v, 2.6, -3, -.1)
toca('piano', 'D3', .12, .3, 3.2, -8)
def acorde(t, d, bajos, medio, v=.62, g=-5):
    for j, n in enumerate(bajos): toca('cellos', n, t + .01 * j, v, d, g, (-.35, .3, -.1)[j % 3])
    for j, n in enumerate(medio): mete('fondo', B.colchon(B.midi(n), .5, d), t, -15, (-.6, .6, -.25, .25)[j % 4], entra=.25, sale=.5)
def corcheas(t0, t1, notas, v=.42, g=-6):
    for k in range(int(round((t1 - t0) * 2))):
        t = t0 + k / 2; toca('piano', notas[k % len(notas)], t + rng.normal(0, .004), v + (.10 if k % 2 == 0 else 0) + .012 * k, .62, g, .18)
acorde(5, 2.1, ('D2', 'A2'), ('D4', 'F4', 'A4', 'E5'), .8); acorde(7, 2.0, ('Bb1' if 0 else 'D2', 'Bb2'), ('D4', 'F4', 'Bb4', 'C5'), .7)
toca('piano', 'D2', 5, .85, 3.4, -2); toca('piano', 'D3', 5, .7, 3.2, -4); toca('piano', 'Bb1', 7, .7, 2, -3)
corcheas(5, 7, ('D4', 'A4', 'F4', 'A4')); corcheas(7, 9, ('D4', 'Bb4', 'F4', 'Bb4'))
acorde(9, 1.35, ('D2',), ('A4', 'E5'), .35, -10)                                   # eclipse: casi nada
acorde(10.3, 1.75, ('F2', 'C3'), ('F4', 'A4', 'C5', 'G5'), .85, -4); acorde(12, 1.98, ('C2', 'G2', 'C3'), ('E4', 'G4', 'C5', 'D5'), .95, -3)
toca('piano', 'F1', 10.3, .85, 1.8, -1); toca('piano', 'F2', 10.3, .8, 1.8, -3); toca('piano', 'C2', 12, .85, 2, -2)
for k, n in enumerate(('F3', 'C4', 'F4', 'A4', 'C5', 'F5', 'A5', 'C6')): toca('arpa', n, 10.06 + .04 * k, .7, 2, -5, -.5 + k / 8)
corcheas(10.5, 12, ('A4', 'C5', 'F5', 'C5'), .5, -5); corcheas(12, 14, ('G4', 'C5', 'E5', 'G5'), .58, -4)
for t, n in ((10.34, 'C6'), (11, 'A5'), (12, 'G5'), (13, 'E6')): toca('glock', n, t, .4, 2, -17, .3)
toca('cellos', 'D2', 15.2, .45, 2.7, -9); toca('cellos', 'A2', 16, .4, 2, -13, .3)
for t, n, v in ((16, 'D4', .34), (17, 'A3', .34)): toca('piano', n, t, v, 2, -6)
toca('cellos', 'D2', 18, .35, 3.1, -13)
for t, n, v in ((22.35, 'F4', .42), (22.35, 'A4', .36), (23, 'C5', .44), (23.5, 'A4', .34), (24, 'D5', .48), (24, 'Bb3', .4), (24.5, 'F4', .36), (25, 'C5', .44), (25, 'C4', .36), (25.5, 'G4', .34)): toca('piano', n, t, v, 2.1, -3, .05)
toca('piano', 'F2', 22.35, .4, 1.7, -5); toca('piano', 'Bb1', 24, .42, 1.2, -5); toca('piano', 'C2', 25, .42, 1.2, -5)
for t, n in ((22.4, 'F2'), (24, 'D3'), (25, 'C3')): toca('cellos', n, t, .42, 1.5 if n == 'F2' else 1.0, -11)
for t, n, v in ((26.12, 'D4', .42), (27, 'A4', .40), (28, 'F4', .40), (29, 'E4', .36)): toca('piano', n, t, v, 1.6 if t < 29 else .75, -3, -.1)
toca('piano', 'D3', 26.12, .3, 3, -8); toca('cellos', 'D2', 26.2, .35, 3.0, -14)

# ── sonido real y efectos ──
for s in range(0, 30):                                                             # segundero, un tic exacto por segundo
    g = -11 if s < 5 or s >= 26 else -21
    if not 21 < s < 23: y = lee(f'tiempo/tic_{1 + s % 5}.wav'); mete('efecto', y, max(0, s - min(pico(y), .03)), g, .15 * (-1) ** s)
al_pico('efecto', 'aire/whoosh_suave_3.wav', .14, -10); y = lee('movimiento/subida_2.wav'); mete('efecto', y, 4.98 - len(y) / SR if len(y) < 4 * SR else 3.0, -8)
al_pico('efecto', 'aire/whoosh_largo_4.wav', 4.75, -4)
def bombo(t, g, f0=78, f1=34, d=2.2):
    x = np.arange(int(d * SR)) / SR; mete('grave', np.sin(2 * np.pi * (f1 * x + (f0 - f1) * .09 * (1 - np.exp(-x / .09)))) * np.exp(-x / (d / 4.2)) * np.minimum(1, x / .004), t, g)
bombo(5, -5); al_pico('efecto', 'golpes/cuerpo_2.wav', 5.02, -6)
fuego = filtro(lee('fuego/fogata_larga_1.wav')[:SR * 6], LowpassFilter(900), LowpassFilter(900)); fuego = np.tile(fuego, (3, 1)); mar = filtro(np.cumsum(rng.normal(0, 1, (SR * 8, 2)), 0) * .004, HighpassFilter(35), LowpassFilter(170)); mar /= np.abs(mar).max()
mete('real', fuego[:int(5.9 * SR)], 4.3, 2, entra=.8, sale=1.4); mete('grave', mar[:int(6.4 * SR)], 4.2, -15, entra=.8, sale=1.6)
al_pico('efecto', 'aire/whoosh_largo_1.wav', 9.55, -7); bombo(10.28, -6, 70, 43.6, 2.4); al_pico('efecto', 'movimiento/zoom_entra_3.wav', 13.9, -6)
y = lee('movimiento/subida_1.wav'); mete('efecto', y, 13.97 - len(y) / SR, -9)
mete('real', real('3115', 1.16, 6), 14.86, 8, -.15, sale=3); al_pico('real', 'aire/latigo.wav', 14.872, 4); n = int(.35 * SR); mete('real', filtro(rng.normal(0, .5, (n, 2)), HighpassFilter(900)) * np.exp(-np.arange(n) / SR / .045)[:, None], 14.86, -1); mete('real', real('2718', 3.25, 6), 14.88, 3, .2, sale=3); bombo(14.865, -2, 95, 30, 2.6)
mete('real', real('3180', .08, 4), 16.0, 4, .3, sale=2)
y = filtro(lee('fuego/siseo_2.wav')[:int(.8 * SR)], HighpassFilter(2500)); mete('real', y, 14.04, -14, .2, entra=.3, sale=.05)
lluvia = filtro(real('3114', 0, 5), HighpassFilter(300)); mete('real', lluvia, 14.9, -3, entra=.05, sale=1.2)
for k in range(5):                                                                 # 70 latidos por minuto, en el mismo instante que la imagen
    t = 18 + k * 6 / 7; y = lee('cuerpo/latido_1.wav')[:int(.62 * SR)]; mete('efecto', filtro(y, LowpassFilter(1600)), t - .29, 5 if k < 4 else 2); bombo(t + .005, -8 if k < 4 else -11, 72, 46, .5); bombo(t - .285, -15, 60, 42, .35)
ciudad = filtro(mar, HighpassFilter(60)); mete('real', ciudad[:int(3.6 * SR)], 18, -20, entra=.4, sale=.8)
al_pico('efecto', 'aire/whoosh_suave_2.wav', 21.55, -9)
mete('real', real('0232', 12.95, 2.0), 22.95, -5, -.2, entra=.03, sale=.5); mete('real', real('0231', 10.25, 1.5), 24.75, -5, -.15, entra=.03, sale=.4)
al_pico('efecto', 'aire/whoosh_suave_3.wav', 26.14, -14); al_pico('efecto', 'aire/paso_2.wav', 29.6, -16)

# ── mezcla ──
sala = lambda y, mojado, cuarto, **k: filtro(y, Reverb(room_size=cuarto, damping=.45, wet_level=mojado, dry_level=1 - mojado * .5, width=1.))
def curva(p, ts, gs): x = np.arange(len(pistas[p])) / SR; pistas[p] *= db(np.interp(x, ts, gs))[:, None]
curva('piano', [0, 4.8, 5, 14, 14.5, 18, 22, 25.9, 26.1, 30], [11, 11, 6, 6, 6, 6, 8, 8, 11, 11]); curva('efecto', [0, 4, 4.8, 5, 13.5, 14, 25.8, 26.1, 30], [8, 8, 3, 1, 1, 0, 0, 8, 8])
curva('chelo', [0, 5, 13.9, 14.2, 17.2, 18, 22, 26, 30], [0, -5, -4, 2, 2, -2, 5, 8, 8]); curva('real', [0, 14, 17.1, 17.95, 18.4, 21, 22, 23, 26], [0, 0, 0, -40, -30, -30, 3, 3, 3]); curva('brillo', [0, 30], [5, 5]); curva('fondo', [0, 30], [5, 5])
x = np.arange(N + SR * 6) / SR; hueco = 1 - .93 * np.clip((x - 13.97) / .05, 0, 1) * np.clip((14.858 - x) / .002, 0, 1)      # un instante de silencio antes del rayo
SOLO = 'sin_musica' in __import__('sys').argv; SAL = A + ('/trabajo/mezcla_sin_musica.wav' if SOLO else '/trabajo/mezcla.wav')      # «sin_musica» deja solo efectos y sonido real
for k in pistas: pistas[k] *= hueco[:, None] * (0 if SOLO and k in ('piano', 'chelo', 'fondo', 'brillo') else 1)
m = sala(pistas['piano'], .26, .72) * db(-1) + sala(pistas['chelo'], .22, .7) * db(-1) + sala(pistas['fondo'], .3, .8) + sala(pistas['brillo'], .34, .85) + pistas['grave'] + sala(pistas['efecto'], .16, .6) + sala(pistas['real'], .10, .6)
m = m[:N]; m = filtro(m, HighpassFilter(26), HighShelfFilter(7000, 1.5), Compressor(-16, 1.8, 18, 180)); c = int(.16 * SR); m[-c:] *= (np.linspace(1, 0, c) ** 1.4)[:, None]
sf.write(A + '/trabajo/mezcla_cruda.wav', m * .5, SR, subtype='FLOAT')
obj = -18 if SOLO else -14.5
def lufs(f): o = subprocess.run(['ffmpeg', '-hide_banner', '-nostats', '-i', f, '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True).stderr.split('Summary:')[1]; import re; return [float(re.search(p, o)[1]) for p in (r'I:\s+(-?[\d.]+)', r'Peak:\s+(-?[\d.]+)')]
g = obj - lufs(A + '/trabajo/mezcla_cruda.wav')[0] - 6.02
for _ in range(4):
    z = m * db(g); sf.write(A + '/trabajo/previa.wav', z, SR, subtype='FLOAT')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', A + '/trabajo/previa.wav', '-af', 'aresample=192000,alimiter=limit=0.79:level=disabled:attack=2:release=90,aresample=48000', '-t', '30', '-c:a', 'pcm_s24le', SAL], check=True)
    l, p = lufs(SAL); g += (obj - l) * .9
red = np.abs(z).max(); z = sf.read(SAL)[0]
print('LUFS', l, 'pico', p, 'limitador hasta', round(20 * np.log10(red) + 2.2, 1), 'dB')
for a, b, n in ((0, 3, 'ojo'), (5, 9, 'sol'), (9, 10.2, 'eclipse'), (10.3, 14, 'tierra'), (14, 18, 'rayos'), (18, 21.5, 'corazón'), (21.6, 22.3, 'silencio'), (22.4, 26, 'nacer'), (26, 29.8, 'final')): print(f'{n:9s}{20 * np.log10(np.sqrt((z[int(a * SR):int(b * SR)] ** 2).mean()) + 1e-9):6.1f} dB')
for k, v in pistas.items(): print(k, round(20 * np.log10(np.abs(v).max() + 1e-9), 1), end=' · ')
