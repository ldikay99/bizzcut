"""Saca recortes con transparencia de fotos reales.

  recortar.py foto.jpg rec/limon.png                          fondo blanco o liso claro (lo normal en bancos de fotos)
  recortar.py foto.jpg rec/limon.png --caja 120,80,600,540    objeto dentro de una foto con fondo: x,y,ancho,alto
  recortar.py foto.jpg rec/limon.png --puntos "10,20 300,40 280,400"   contorno aproximado a mano, para lo difícil
  ... --color 140         quita la sombra pegada: solo deja lo que tiene color (0 a 255; frutas, flores, globos)
  ... --hueco 0.40,0.42   además crea rec/limon_dentro.png: elipse del hueco (fracción del ancho y del alto) para collage.mundo()
  recortar.py toma.mp4 rec/ana --persona 3.5,2                10 recortes por segundo de una persona en video: inicio, duración

Mira SIEMPRE el recorte sobre un color fuerte antes de usarlo: hojas sueltas, sombras pegadas y mordiscos se notan al moverse.
"""
import sys, os, argparse, cv2, numpy as np
def mayor(m): n, l, s, _ = cv2.connectedComponentsWithStats((m > 0).astype(np.uint8)); return (l == 1 + np.argmax(s[1:, 4])).astype(np.uint8) * 255
def llena(m): c, _ = cv2.findContours(m, 0, 2); o = m * 0; cv2.drawContours(o, c, -1, 255, -1); return o
def suave(m, r): m = cv2.GaussianBlur(m, (0, 0), r); return cv2.GaussianBlur(((m > 127) * 255).astype(np.uint8), (0, 0), .9)
def foto(a):
    i = cv2.imread(a.entrada); h, w = i.shape[:2]
    if a.caja or a.puntos:
        m = np.zeros((h, w), np.uint8)
        if a.puntos: p = np.int32([[float(v) for v in q.split(',')] for q in a.puntos.split()]); cv2.fillPoly(m, [p], 3); n = (m > 0).astype(np.uint8); k = max(3, int(np.sqrt(n.sum()) * .12)) | 1; m[cv2.erode(n, np.ones((k, k), np.uint8)) > 0] = 1; r, modo = None, cv2.GC_INIT_WITH_MASK
        else: r, modo = tuple(int(v) for v in a.caja.split(',')), cv2.GC_INIT_WITH_RECT
        cv2.grabCut(i, m, r, np.zeros((1, 65)), np.zeros((1, 65)), 6, modo); m = np.isin(m, (1, 3)).astype(np.uint8) * 255
    else: q = np.median(np.vstack([i[:8].reshape(-1, 3), i[-8:].reshape(-1, 3)]), 0); m = (np.abs(i.astype(np.float32) - q).max(2) > a.umbral).astype(np.uint8) * 255; m[cv2.cvtColor(i, cv2.COLOR_BGR2HSV)[..., 1] < a.color] = 0; m = cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))
    if not m.any(): sys.exit('No encontré el objeto: prueba --caja o --puntos')
    m = suave(llena(mayor(m)), a.suave); y, x = np.where(m > 20); z = np.s_[max(0, y.min() - 2):y.max() + 3, max(0, x.min() - 2):x.max() + 3]; o = np.dstack([i, m])[z]; os.makedirs(os.path.dirname(os.path.abspath(a.salida)), exist_ok=True); cv2.imwrite(a.salida, o); print(a.salida, f'{o.shape[1]}x{o.shape[0]}')
    if a.hueco: fx, fy = (float(v) for v in a.hueco.split(',')); d = np.zeros(o.shape[:2], np.uint8); cv2.ellipse(d, (o.shape[1] // 2, o.shape[0] // 2), (int(o.shape[1] * fx), int(o.shape[0] * fy)), 0, 0, 360, 255, -1, cv2.LINE_AA); cv2.imwrite(os.path.splitext(a.salida)[0] + '_dentro.png', cv2.GaussianBlur(d, (0, 0), 1.2))
def persona(a):
    """Usa el recortador del editor (../reel-studio). No cambia la cara, el cuerpo ni la ropa: solo quita el fondo."""
    rs = os.environ.get('REEL_STUDIO') or os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../../../reel-studio'); sys.path.insert(0, rs); from studio import matting as M
    t, dur = (float(v) for v in a.persona.split(',')); c = cv2.VideoCapture(a.entrada); fps = c.get(5); net = M.Net('rvm', 'CPUExecutionProvider'); ini = max(0, round(t * fps) - 15); c.set(1, ini); k, total = 0, round(dur * 10); os.makedirs(a.salida, exist_ok=True)
    for j in range(ini, round((t + dur) * fps) + 1):
        ok, f = c.read()
        if not ok or k >= total: break
        f = cv2.cvtColor(f, cv2.COLOR_BGR2RGB); al = net(f)                                # pasan todos los fotogramas: el modelo recuerda los anteriores
        if j == round(t * fps + k * fps / 10): F = f.astype(np.float32) / 255; al = M.refine(f, al); F = M.foreground(F, al); cv2.imwrite(f'{a.salida}/{k:03d}.png', np.dstack([np.clip(F[..., ::-1] * 255, 0, 255), al * 255]).astype(np.uint8)); k += 1; print(f'\r{k}/{total}', end='', flush=True)
    print('\nlisto:', a.salida)
if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); p.add_argument('entrada'); p.add_argument('salida'); p.add_argument('--caja'); p.add_argument('--puntos'); p.add_argument('--hueco'); p.add_argument('--persona'); p.add_argument('--umbral', type=float, default=26); p.add_argument('--color', type=float, default=0); p.add_argument('--suave', type=float, default=1.6); a = p.parse_args(); (persona if a.persona else foto)(a)
