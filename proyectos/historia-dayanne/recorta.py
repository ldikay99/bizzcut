"""Recorta a la persona de una toma, 10 poses por segundo. recorta.py toma.mp4 nombre inicio dur"""
import sys, os, cv2, numpy as np
sys.path.insert(0, os.path.expanduser('~/Documentos/bizzcut/motor'))
from studio import matting as M
v, n, a, d = sys.argv[1], sys.argv[2], float(sys.argv[3]), float(sys.argv[4]); A = os.path.dirname(os.path.abspath(__file__)); c = cv2.VideoCapture(v); fps = c.get(5); P = [p for p in M.providers() if 'CPU' not in p][:1] + ['CPUExecutionProvider']
net = M.Net('rvm', 'CPUExecutionProvider'); ini = max(0, round(a * fps) - 15); c.set(1, ini); fin = round((a + d) * fps); paso = fps / 10; k = 0
for j in range(ini, fin):
    f = cv2.cvtColor(c.read()[1], cv2.COLOR_BGR2RGB); al = net(f)                       # todos los cuadros: el modelo recuerda los anteriores
    if k < int(d * 10) and j == round(a * fps + k * paso):
        F = f.astype(np.float32) / 255; al = M.refine(f, al); n2, l, st, _ = cv2.connectedComponentsWithStats((al > .5).astype(np.uint8)); g = np.isin(l, [q for q in range(1, n2) if st[q, 4] > 9000]).astype(np.uint8); al = al * cv2.dilate(g, np.ones((15, 15), np.uint8)); F = M.foreground(F, al)
        cv2.imwrite(f'{A}/trabajo/mate/{n}_{k:02d}.png', np.dstack([np.clip(F[..., ::-1] * 255, 0, 255), al * 255]).astype(np.uint8)); k += 1; print(f'\r{n} {k}/{int(d * 10)}', end='', flush=True)
print()
