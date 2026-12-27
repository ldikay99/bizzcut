"""Le pone los 67 efectos a tu video. Se mueven solos con "dur" y "tiempos" de pieza.json.
Uso, desde la raíz de BizzCut:   .venv/bin/python proyectos/mi-video/sonido/pon_sonidos.py mi-video.mp4 [mi-voz.mp3]
Con voz, la voz manda y los efectos quedan debajo. La primera vez baja las grabaciones (Sonniss GDC, uso libre de regalías) y las guarda para la próxima.
Sale al lado del video, terminado en _sonido.mp4. Para quitar o cambiar un sonido, edita efectos.json: "golpe" va en segundos de la coreografía (los de BASE en datos.js)."""
import json, re, subprocess, sys, tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
AQUI = Path(__file__).resolve().parent; PIEZA = AQUI.parent; CACHE = Path.home() / '.cache/bizzcut/persona-que-explica'; CACHE.mkdir(parents=True, exist_ok=True)
MESA = next(p / 'kit/herramientas/efectos.py' for p in AQUI.parents if (p / 'kit/herramientas/efectos.py').exists())
lee = lambda f: json.loads(f.read_text(encoding='utf8'))
def baja(k):
    n, g = k; f = CACHE / f'{n}.wav'
    if f.exists(): return None
    t = f.with_suffix('.tmp.wav'); r = subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-ss', str(g['desde_s']), '-t', str(g['dura_s']), '-i', g['url'], '-ar', '48000', '-c:a', 'pcm_s24le', str(t)], capture_output=True, text=True)
    if r.returncode or not t.exists(): return n
    t.replace(f)
def mapa(pieza):  # el mismo de datos.js: de segundos de la coreografía a segundos de tu video
    B = [(m[0], float(m[1]), float(m[2]), [float(x) for x in m[3].split(',')]) for m in re.findall(r"\['([\w-]+)', ([\d.]+), ([\d.]+), \[([\d., ]+)\]", (PIEZA / 'datos.js').read_text(encoding='utf8'))]
    E = {e['id']: e for e in pieza['escenas']}; kb, kr, real = [0], [0], 0
    def pon(x, y):
        if x > kb[-1] + .012 and y > kr[-1] + .012: kb.append(x); kr.append(y)
    for i, (id, a, b, L) in enumerate(B):
        e = E[id]; t = list(e.get('textos', [])); t = [t[0], pieza['palabra'], pieza.get('promesa', '')] if id == 'cierre' else t; n = len(' '.join(t).split()); dur = round((e.get('dur') or max(b - a, .205 * n)) * 30) / 30
        ti = [l - a for l in L]; c = min(1, (dur - .45) / (ti[-1] or 1)); ti = [x * max(.2, c) for x in ti]
        for j, x in enumerate(e.get('tiempos', [])[:len(ti)]): ti[j] = x
        for l, x in zip(L, ti): pon(l, real + x)
        if L[-1] + .42 < b - .22 and real + ti[-1] + .42 < real + dur - .22: pon(L[-1] + .42, real + ti[-1] + .42)
        real += dur; pon(b, real)
    def f(t):
        i = 1
        while i < len(kb) - 1 and t > kb[i]: i += 1
        return kr[i - 1] + (t - kb[i - 1]) * (kr[i] - kr[i - 1]) / (kb[i] - kb[i - 1])
    return f
if __name__ == '__main__':
    video = Path(sys.argv[1]).resolve(); voz = Path(sys.argv[2]).resolve() if len(sys.argv) > 2 else None; J = lee(AQUI / 'efectos.json')
    with ThreadPoolExecutor(4) as ex: falta = {x for x in ex.map(baja, lee(AQUI / 'grabaciones.json').items()) if x}
    if falta: print('No pude bajar:', ', '.join(sorted(falta)), '\nEsos sonidos quedan por fuera. Vuelve a correr para intentarlo otra vez.')
    f = mapa(lee(PIEZA / 'pieza.json')); P = [dict(p, golpe=round(f(p['golpe']), 3)) for p in J['piezas'] if not any(c['f'] in falta for c in p['capas'])]
    salida = video.with_name(video.stem + '_sonido.mp4')
    if salida.exists(): raise SystemExit(f'Ya existe {salida.name}. Muévelo o cámbiale el nombre: no se pisa nada.')
    with tempfile.TemporaryDirectory() as d:
        d = Path(d)
        if voz: subprocess.run(['ffmpeg', '-nostdin', '-v', 'error', '-y', '-i', str(video), '-i', str(voz), '-map', '0:v', '-map', '1:a', '-af', 'loudnorm=I=-15:TP=-2.5,apad', '-shortest', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '256k', str(d / 'v.mp4')], check=True); video = d / 'v.mp4'
        (d / 'efectos.json').write_text(json.dumps({'video': str(video), 'salida': str(salida), 'lufs': -14 if voz else J['lufs'], 'piezas': P}, ensure_ascii=False), encoding='utf8')
        (d / 'material').mkdir(); [(d / 'material' / w.name).write_bytes(w.read_bytes()) for w in CACHE.glob('*.wav')]
        subprocess.run([sys.executable, str(MESA), str(d)], check=True)
