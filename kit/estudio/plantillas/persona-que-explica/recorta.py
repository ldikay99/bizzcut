#!/usr/bin/env python3
"""Recorta a la persona de una grabación con fondo normal y mide sus anclas. Es opcional: usa el motor de BizzCut, que tiene que estar instalado.

  motor/.venv/bin/python proyectos/mi-video/recorta.py yo.mp4            (en Windows: motor/.venv/Scripts/python.exe)
        [--desde 0] [--dur 30] [--croma 0x00b140] [--ancho 1080] [--salida yo.ivf]

Deja yo.ivf al lado de pieza.json y muestra lo que hay que pegar en "persona". No cambia tu video ni pieza.json."""
import argparse, json, os, subprocess, sys, time
from pathlib import Path
sys.dont_write_bytecode = True
AQUI = Path(__file__).resolve().parent
MOTOR = next((p for p in [Path(os.environ.get('MOTOR', AQUI / '-')), *(d / 'motor' for d in [Path.cwd(), *Path.cwd().parents, *AQUI.parents])] if (p / 'studio' / 'matting.py').exists()), None)
if not MOTOR: sys.exit('No encontré el motor de BizzCut. Corre esto desde la carpeta de BizzCut o pon su ruta en la variable MOTOR.')
sys.path.insert(0, str(MOTOR))
try:
    import cv2, numpy as np
    from studio.body import Eyes, COLS
except ImportError as e: sys.exit(f'Falta {e.name}: usa el Python del motor (motor/.venv). Si no existe, instálalo con lo que dice docs/05-motor.md.')


def medida(o):
    """Un cuadro del detector → cara y hombros, de 0 a 1 (izquierda y derecha son las de la imagen)."""
    if not o['p']: return None
    P = np.asarray(o['p'][0], float)[:, :2]; oi, od = sorted([P[2], P[5]], key=lambda p: p[0]); bo = (P[9] + P[10]) / 2; hi, hd = sorted([P[11], P[12]], key=lambda p: p[0]); oreja = abs(P[7][0] - P[8][0]) / 2
    ojos = (oi + od) / 2; return np.array([(oi[0] + od[0]) / 2, ojos[1] * .78 + bo[1] * .22, max(oreja, abs(od[0] - oi[0]) * .95), *hi, *hd, *ojos, *bo])


def main():
    a = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    a.add_argument('video'); a.add_argument('--salida'); a.add_argument('--desde', type=float, default=0); a.add_argument('--dur', type=float, default=30.5); a.add_argument('--ancho', type=int, default=1080); a.add_argument('--croma'); a = a.parse_args()
    v = Path(a.video); v = v if v.exists() else AQUI / a.video
    if not v.exists(): sys.exit(f'No existe {a.video}.')
    S = Path(a.salida) if a.salida else AQUI / (v.stem + '.ivf')
    if S.exists(): sys.exit(f'{S.name} ya existe: usa --salida con otro nombre.')
    pr = json.loads(subprocess.run(['ffprobe', '-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:stream_side_data=rotation', '-of', 'json', str(v)], capture_output=True, text=True, check=True).stdout)['streams'][0]
    w, h = pr['width'], pr['height']; w, h = (h, w) if any(abs(int(x.get('rotation', 0))) == 90 for x in pr.get('side_data_list', [])) else (w, h); W = min(a.ancho, w) & ~1; H = round(W * h / w / 2) * 2
    vf = 'fps=30' + (f',format=rgba,chromakey={a.croma}:0.16:0.06,despill=type=green:mix=0.6:expand=0.2' if a.croma else '') + f',scale={W}:{H}:flags=lanczos,format=rgba'
    red = None  # los modelos se abren antes que los videos: si falta uno, no queda nada a medias
    try:
        if not a.croma:
            from studio.matting import Net
            red = Net('rvm')
        ojos = Eyes(True)
    except Exception as e: sys.exit(f'El motor no está completo: {e}\nInstálalo con lo que dice docs/05-motor.md.')
    lee = subprocess.Popen(['ffmpeg', '-v', 'error', '-ss', str(a.desde), '-t', str(a.dur), '-i', str(v), '-vf', vf, '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], stdout=subprocess.PIPE)
    T = S.with_name(S.name + '.parte')
    # arriba el color, ya multiplicado por la transparencia; abajo, la transparencia
    pon = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H * 2}', '-r', '30', '-i', '-', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libvpx-vp9', '-crf', '30', '-b:v', '0', '-g', '60', '-deadline', 'good', '-cpu-used', '3', '-row-mt', '1', '-tile-columns', '2', '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', '-f', 'ivf', str(T)], stdin=subprocess.PIPE)
    M = {}; n = 0; t0 = time.time(); arriba = []; cara = []
    while True:
        b = lee.stdout.read(W * H * 4)
        if len(b) < W * H * 4: break
        q = np.frombuffer(b, np.uint8).reshape(H, W, 4); rgb = q[..., :3]; al = np.clip(((red(rgb) * 255).astype(np.float32) - 46) * (255 / 209), 0, 255).astype(np.uint8) if red else q[..., 3]  # se come la orilla que trae color del fondo viejo
        if n % 5 == 0:
            k = 960 / max(W, H); m = medida(ojos.look(cv2.resize(rgb, None, fx=k, fy=k, interpolation=cv2.INTER_AREA), max(8, round(COLS * H / W)), n * 1000 / 30)); f = np.nonzero((al > 127).mean(1) > .02)[0]
            if m is not None: M[n] = m; cara.append(al[int(np.clip(m[1], 0, .999) * H), int(np.clip(m[0], 0, .999) * W)] / 255)
            if len(f): arriba.append(f[0] / H)
        pon.stdin.write(np.vstack([(rgb.astype(np.uint16) * al[..., None] // 255).astype(np.uint8), np.repeat(al[..., None], 3, 2)]).tobytes()); n += 1
        if n % 60 == 0: print(f'  {n / 30:.0f} s recortados ({(time.time() - t0) / n:.2f} s por cuadro)', flush=True)
    ojos.close(); lee.wait(); pon.stdin.close(); pon.wait()
    if not n or pon.returncode: T.unlink(missing_ok=True); sys.exit('ffmpeg no pudo leer o guardar el video.')
    if cara and np.mean(cara) < .8: T.unlink(missing_ok=True); sys.exit('El recorte perdió la cara. Solo reconoce personas reales, con buena luz. Usa fondo verde (--croma) o deja el video con su fondo: sale enmarcado.')
    T.rename(S); print(f'✓ {S}  ({n / 30:.1f} s, {S.stat().st_size / 1e6:.1f} MB)')
    if len(M) < max(2, n / 5 * .4): print('  No encontré bien la cara: mide tú las anclas en el primer cuadro.'); return
    I = sorted(M); A = np.array([M[i] for i in I]); A = np.array([np.median(A[max(0, j - 2):j + 3], 0) for j in range(len(A))]); r = float(np.median(A[:, 2])); L = lambda v: [round(float(x), 3) for x in v]
    una = lambda m: {'cabeza': [*L(m[:2]), round(r, 3)], 'hombros': [L(m[3:5]), L(m[5:7])], 'ojos': L(m[7:9]), 'boca': L(m[9:11])}
    mueve = np.ptp(A[:, :2], 0).max() > .05  # si casi no se mueve, basta con una medida
    an = [{'t': round(i / 30, 2), **una(m)} for i, m in zip(I[::6], A[::6])] if mueve else una(np.median(A, 0))
    print('\nEn pieza.json:\n"persona": ' + json.dumps({'tipo': 'video', 'archivo': S.name, 'desde': 0, 'arriba': round(float(np.percentile(arriba, 10)), 3) if arriba else None, 'anclas': an, 'posicion': [0, 0], 'tamano': 1}, ensure_ascii=False))


if __name__ == '__main__': main()
