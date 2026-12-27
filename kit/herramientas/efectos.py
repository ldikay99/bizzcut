"""Mesa de efectos para cualquier video: solo transforma grabaciones, sin osciladores. Salió del video 11, aprobado.
Uso: python videos/_sonido/mezcla.py <carpeta con efectos.json>
efectos.json: {"video": "../produccion/x.mp4", "salida": "../produccion/x_sfx_v1.mp4", "lufs": -16, "silencios": [[a, b]], "piezas": [ ... ]}
Cada pieza: id, que, golpe (segundo del contacto), nivel (dB percibidos), pan, sala, hp, lp, serie, capas [{f, ini, dur, vel, form, env, en, db, rev, hp, lp}].
f se busca en <carpeta>/material y luego en _sonido/material. La imagen no se recodifica. Nunca pisa una salida que ya existe."""
import sys, json, subprocess, functools, numpy as np, soundfile as sf, pyloudnorm as pl
from pathlib import Path
from scipy.signal import fftconvolve, resample_poly, lfilter, butter, sosfiltfilt, stft, istft
from scipy.ndimage import minimum_filter1d, maximum_filter1d, uniform_filter1d
AQUI = Path(sys.argv[1]).resolve(); COMUN = Path(__file__).resolve().parent / 'material'; J = json.loads((AQUI / 'efectos.json').read_text(encoding='utf8'))
VIDEO, SALIDA = (AQUI / J['video']).resolve(), (AQUI / J['salida']).resolve()
_p = lambda *a: subprocess.run(['ffprobe', '-v', 'error', *a, '-of', 'csv=p=0', str(VIDEO)], capture_output=True, text=True, check=True).stdout.strip()
DURA = float(_p('-show_entries', 'format=duration')); HAY_VOZ = bool(_p('-select_streams', 'a', '-show_entries', 'stream=index')); SR = 48000; N = int(round(DURA * SR)); METRO = pl.Meter(SR)
db = lambda x: 20 * np.log10(np.maximum(x, 1e-9)); lin = lambda d: 10 ** (d / 20)

@functools.lru_cache(None)
def lee(n):
    f = next((d / f'{n}.wav' for d in (AQUI / 'material', COMUN) if (d / f'{n}.wav').exists()), None)
    if f is None: raise SystemExit(f'No está la grabación {n}.wav en material/ ni en _sonido/material/')
    x, sr = sf.read(f, always_2d=True); x = x[:, :2] if x.shape[1] > 1 else np.repeat(x, 2, 1)
    return x if sr == SR else resample_poly(x, SR, sr, axis=0)
def filtro(x, fc, tipo, o=2):
    p = min(len(x) - 1, 9600); return sosfiltfilt(butter(o, fc, tipo, fs=SR, output='sos'), x, axis=0, padlen=min(p, 200))
def curva(pts, n):  # puntos [segundo, valor] unidos con suavidad (coseno)
    if not isinstance(pts, list): return np.full(n, float(pts))
    t = np.arange(n) / SR; a = np.array(pts, float); y = np.full(n, a[-1, 1])
    y[t < a[0, 0]] = a[0, 1]
    for (t0, v0), (t1, v1) in zip(a[:-1], a[1:]):
        k = (t >= t0) & (t < t1); u = (t[k] - t0) / (t1 - t0); y[k] = v0 + (v1 - v0) * (.5 - .5 * np.cos(np.pi * u))
    return y
def velocidad(x, v, n):  # cambia la velocidad de la cinta a lo largo del gesto
    pos = np.cumsum(v) - v[0]; vm = v.max()
    if vm > 1.05: x = filtro(x, min(22000, 21000 / vm), 'low', 4)
    k = pos < len(x) - 1; pos = pos[k]; i = np.arange(len(x)); return np.stack([np.interp(pos, i, x[:, c]) for c in (0, 1)], 1)
def formantes(x, F, piso=-18):  # dos resonancias anchas que se mueven: la forma cambia de timbre sin notas fijas
    f1, f2 = (curva([[p[0], np.log2(p[j])] for p in F], len(x)) for j in (1, 2)); out = []
    for c in (0, 1):
        f, t, Z = stft(x[:, c], SR, nperseg=1024, noverlap=768); i = np.clip((t * SR).astype(int), 0, len(x) - 1); L = np.log2(np.maximum(f, 20))[:, None]
        G = lin(piso) + np.exp(-((L - f1[i]) / .55) ** 2) + .6 * np.exp(-((L - f2[i]) / .45) ** 2); y = istft(Z * np.minimum(G, 1.2), SR, nperseg=1024, noverlap=768)[1]; out.append(np.pad(y, (0, max(0, len(x) - len(y))))[:len(x)])
    return np.stack(out, 1)
def ataque(x):
    x = filtro(x, 170, 'high') if len(x) > 400 else x; e = np.sqrt(np.maximum(uniform_filter1d((x ** 2).mean(1), 96), 0)); return int(np.argmax(e > .4 * e.max()))
def capa(c):
    x = lee(c['f']); i = int(c.get('ini', 0) * SR); x = x[i:]
    if c.get('rev'): x = x[:int(c['toma'] * SR)][::-1]
    n = int(c['dur'] * SR) if 'dur' in c else int(len(x) / np.mean(np.array(c['vel'])[:, 1] if isinstance(c.get('vel'), list) else c.get('vel', 1)))
    y = velocidad(x, curva(c.get('vel', 1), n), n)
    if 'form' in c: y = formantes(y, c['form'])
    if 'lp' in c: y = filtro(y, c['lp'], 'low')
    if 'hp' in c: y = filtro(y, c['hp'], 'high')
    if 'env' in c: y = y * curva(c['env'], len(y))[:, None]
    else:  # compuerta: el ruido de la grabación no queda entre golpes
        e = np.sqrt(uniform_filter1d((y ** 2).mean(1), 480)); g = np.clip((db(e) - db(e.max()) + 38) / 10, 0, 1); y = y * uniform_filter1d(maximum_filter1d(g, 960), 960)[:, None]
    a, b = min(len(y) // 4, int(.0015 * SR)), min(len(y) // 3, int(c.get('sale', .03) * SR)); y[:a] *= np.linspace(0, 1, a)[:, None]; y[-b:] *= (.5 + .5 * np.cos(np.pi * np.linspace(0, 1, b)))[:, None]
    y = y / oidol(y) * lin(c.get('db', 0)); return y, (ataque(y) if c.get('ancla', 'ataque') == 'ataque' else 0)
def oidol(x):
    for f in METRO._filters.values(): x = lfilter(f.b, f.a, x, axis=0)
    return max(1e-7, np.sqrt(uniform_filter1d((np.pad(x, ((2880, 2880), (0, 0))) ** 2).mean(1), 2880).max()))
def pano(x, p, quieto=.5):  # posición; estrecha el estéreo y admite recorrido [[s, pos], …]
    m, l = x.mean(1), (x[:, 0] - x[:, 1]) / 2 * quieto; a = (curva(p, len(x)) + 1) * np.pi / 4; return np.c_[m * np.cos(a) * 1.414 + l, m * np.sin(a) * 1.414 - l]
def pieza(s):
    L = []
    for c in s['capas']:
        for r in s.get('serie', [[0, 1, 0, 0]]) if c.get('serie', True) else [[0, 1, 0, 0]]:
            d = dict(c); dt, k, g, p = r[:4]
            if len(r) > 4 and c.get('turno') is not None and c['turno'] != r[4]: continue
            if k != 1: v = c.get('vel', 1); d['vel'] = [[a, b * k] for a, b in v] if isinstance(v, list) else v * k
            y, a = capa(d); y = pano(y * lin(g), p if p or 'pan' not in c else c['pan']); L.append((c.get('en', 0) + dt - a / SR, y))
    t0 = min(t for t, _ in L); fin = max(t + len(y) / SR for t, y in L); z = np.zeros((int((fin - t0) * SR) + 2, 2))
    for t, y in L: i = int(round((t - t0) * SR)); z[i:i + len(y)] += y[:len(z) - i]
    return z, t0
def sala():  # sala corta y oscura compartida
    r = np.random.default_rng(11); n = int(.32 * SR); t = np.arange(n) / SR; h = r.standard_normal((n, 2)) * np.exp(-6.9 * t / .26)[:, None]; h = filtro(filtro(h, 2600, 'low'), 180, 'high'); h = np.r_[np.zeros((int(.009 * SR), 2)), h]; return h / np.sqrt((h ** 2).sum(0))
def voz():
    if not HAY_VOZ: return np.zeros((N, 2))
    r = subprocess.run(['ffmpeg', '-v', 'error', '-i', str(VIDEO), '-vn', '-ac', '2', '-ar', '48000', '-f', 'f32le', '-'], capture_output=True, check=True).stdout
    v = np.frombuffer(r, np.float32).reshape(-1, 2).astype(float); return np.pad(v, ((0, max(0, N - len(v))), (0, 0)))[:N]
def presencia(v):
    e = np.sqrt(uniform_filter1d((v ** 2).mean(1), int(.03 * SR))); h = (e > lin(-34)).astype(float); return uniform_filter1d(uniform_filter1d(maximum_filter1d(h, int(.08 * SR) + 1), int(.04 * SR)), int(.08 * SR))
def pico(x): return db(np.abs(resample_poly(x, 4, 1, axis=0)).max())
def limita(x, techo):
    p = np.abs(resample_poly(x, 4, 1, axis=0)).max(1).reshape(-1, 4).max(1); g = np.minimum(1, lin(techo) / np.maximum(p, 1e-9)); w = int(.004 * SR); return x * uniform_filter1d(minimum_filter1d(g, 2 * w + 1), w)[:, None]
def arma(P):
    seco, envio = np.zeros((2, N + SR, 2)); (AQUI / 'piezas').mkdir(exist_ok=True); inf = []
    for s in J['piezas']:
        z, t0 = pieza(s); z = filtro(z, s.get('hp', 110), 'high'); z = filtro(z, s.get('lp', 7500), 'low', 1); z -= .3 * filtro(z, (2200, 4800), 'band', 1)
        b = filtro(z, 210, 'low', 5); z = z - b + b.mean(1, keepdims=True); z *= lin(s['nivel']) / oidol(z); sf.write(AQUI / 'piezas' / f"{s['id']}.wav", z, SR, 'PCM_24')
        i = int(round((s['golpe'] + t0) * SR)); inf.append((s['golpe'], s['golpe'] + t0, s['golpe'] + t0 + len(z) / SR, s['id'])); z = z[max(0, -i):]; i = max(0, i); z = z[:max(0, N + SR - i)]; seco[i:i + len(z)] += z; envio[i:i + len(z)] += z * s.get('sala', .2)
    h = sala(); hum = np.stack([fftconvolve(envio.mean(1), h[:, c])[:N] for c in (0, 1)], 1); hum = filtro(hum, 200, 'high', 4); p = P[:, None]
    y = seco[:N] * (1 - p * (1 - lin(-4.5))); y -= filtro(y, (1000, 4000), 'band', 1) * p * .22; y += hum * (1 - p * (1 - lin(-8)))
    t = np.arange(N) / SR; r = lambda a, b: np.clip((t - a) / (b - a), 0, 1)
    for a, b in J.get('silencios', []): y *= (1 - r(a, a + .02) * (1 - r(b, b + .004)))[:, None]
    return y * (1 - r(DURA - .4, DURA - .03))[:, None], sorted(inf)
if __name__ == '__main__':
    if SALIDA.exists(): raise SystemExit(f'Ya existe {SALIDA.name}: sube el número de versión en "salida".')
    V = voz(); y, inf = arma(presencia(V)); m = V + y; g = 0; meta = J.get('lufs', -14 if HAY_VOZ else -16)
    for _ in range(6): z = limita(m * lin(g), -2.3); g += meta - METRO.integrated_loudness(z)
    g = min(g, J.get('tope', 4) - 2.3 - float(db(np.abs(m).max())))  # nunca aprieta más de 4 dB: sin voz importan los golpes, no el promedio
    z = limita(m * lin(g), -2.3); sf.write(AQUI / f'{SALIDA.stem}.wav', z, SR, 'PCM_24')
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(VIDEO), '-i', str(AQUI / f'{SALIDA.stem}.wav'), '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '320k', '-movflags', '+faststart', str(SALIDA)], check=True)
    for G, a, b, n in inf: print(f'{G:6.2f}  suena {a:6.2f}-{b:6.2f}  {n}')
    print(f'{len(inf)} sonidos | LUFS {METRO.integrated_loudness(z):.1f} | pico {pico(z):.1f} dB | limitador {max(0, float(db(np.abs(m * lin(g)).max()) + 2.3)):.1f} dB (más de 4: baja el golpe más fuerte) | {SALIDA}')
