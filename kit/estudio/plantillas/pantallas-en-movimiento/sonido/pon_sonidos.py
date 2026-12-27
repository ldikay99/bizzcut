"""Le pone los 80 efectos a tu video. Se mueven solos si tus frases alargan una escena.
Uso, desde la raíz de BizzCut, después de «revisa» (que deja salida/tiempos.json):
    .venv/bin/python proyectos/mi-video/sonido/pon_sonidos.py mi-video.mp4
La primera vez baja las grabaciones y las guarda para la próxima. Sale al lado del video, terminado en _sonido.mp4.
Para quitar o cambiar un sonido, edita efectos.json: "cuadro" es el cuadro de la película original en que cae el golpe."""
import json, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
import numpy as np, soundfile as sf
from scipy.ndimage import uniform_filter1d, minimum_filter1d
AQUI = Path(__file__).resolve().parent; PIEZA = AQUI.parent; CACHE = Path.home() / '.cache/bizzcut/pantallas-en-movimiento'; CACHE.mkdir(parents=True, exist_ok=True)
MESA = next(p / 'kit/herramientas/efectos.py' for p in AQUI.parents if (p / 'kit/herramientas/efectos.py').exists())
lee = lambda f: json.loads(f.read_text(encoding='utf8'))
def trata(x):  # bordes suaves y un limitador corto: el golpe conserva el brillo sin pinchar
    x = x - x.mean(0); n, m = min(len(x) // 4, 1440), min(len(x) // 8, 96); x[-n:] *= (.5 + .5 * np.cos(np.linspace(0, np.pi, n)))[:, None]; x[:m] *= np.linspace(0, 1, m)[:, None]
    e = np.abs(x).max(1); tope = np.sqrt(uniform_filter1d((x ** 2).mean(1), 480)).max() * 10 ** (9 / 20)
    if e.max() > tope: g = np.minimum(1, np.maximum(tope / np.maximum(e, 1e-9), 10 ** (-7 / 20))); x = x * uniform_filter1d(minimum_filter1d(g, 49), 24)[:, None]
    return x / np.abs(x).max() * .5
def baja(k):
    n, g = k; f = CACHE / f'{n}.wav'
    if f.exists(): return None
    t = f.with_suffix('.tmp.wav'); r = subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-ss', str(g['desde_s']), '-t', str(g['dura_s']), '-i', g['url'], '-ar', '48000', '-c:a', 'pcm_s24le', str(t)], capture_output=True, text=True)
    if r.returncode or not t.exists(): return n
    x, sr = sf.read(t, always_2d=True); sf.write(t, trata(x[:, :2]), sr, 'PCM_24'); t.replace(f)
if __name__ == '__main__':
    video = Path(sys.argv[1]).resolve(); J = lee(AQUI / 'efectos.json'); T = PIEZA / 'salida/tiempos.json'
    if not T.exists(): raise SystemExit('Falta salida/tiempos.json. Pasa primero: node kit/estudio/estudio.mjs revisa <carpeta>')
    T = lee(T); lugar = {}; [lugar.setdefault(f, i) for i, f in enumerate(T['reloj'])]
    seg = lambda c, r: T['dur'] if c is None else lugar[c if c in lugar else int(c)] / 30 + r
    salida = video.with_name(video.stem + '_sonido.mp4')
    if salida.exists(): raise SystemExit(f'Ya existe {salida.name}. Muévelo o cámbiale el nombre: no se pisa nada.')
    with ThreadPoolExecutor(4) as ex: falta = {x for x in ex.map(baja, lee(AQUI / 'grabaciones.json').items()) if x}
    if falta: print('No pude bajar:', ', '.join(sorted(falta)), '\nEsos sonidos quedan por fuera. Vuelve a correr para intentarlo otra vez.')
    P = [dict(p, golpe=round(seg(p['cuadro'], p['resto']), 3)) for p in J['piezas'] if not any(c['f'] in falta for c in p['capas'])]
    with tempfile.TemporaryDirectory() as d:
        d = Path(d); (d / 'material').mkdir(); [(d / 'material' / w.name).write_bytes(w.read_bytes()) for w in CACHE.glob('*.wav')]
        (d / 'efectos.json').write_text(json.dumps({'video': str(video), 'salida': str(salida), 'lufs': J['lufs'], 'silencios': [[seg(a, b), seg(c, e)] for a, b, c, e in J['calla']], 'piezas': P}, ensure_ascii=False), encoding='utf8')
        subprocess.run([sys.executable, str(MESA), str(d)], check=True)
