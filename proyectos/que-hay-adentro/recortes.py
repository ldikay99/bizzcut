"""Recorta las frutas y lo que sale de ellas. Deja PNG con transparencia en trabajo/rec/."""
import cv2, numpy as np, os, glob
A = os.path.dirname(os.path.abspath(__file__)); M = A + '/material/'; R = A + '/trabajo/rec/'
def lee(n): return cv2.imread(glob.glob(f'{M}*/{n}.*')[0])
def mayor(m, k=1):
    n, l, s, _ = cv2.connectedComponentsWithStats((m > 0).astype(np.uint8)); o = np.argsort(-s[1:, 4])[:k] + 1; return np.isin(l, o).astype(np.uint8) * 255
def llena(m): c, _ = cv2.findContours(m, 0, 2); o = m * 0; cv2.drawContours(o, c, -1, 255, -1); return o
def grab(i, rect=None, pol=None, it=6):
    m = np.full(i.shape[:2], 0, np.uint8)
    if pol is not None:
        p = np.int32(pol); cv2.fillPoly(m, [p], 3); n = cv2.fillPoly(m * 0, [p], 1); k = max(3, int(np.sqrt(n.sum()) * .12)) | 1; m[cv2.erode(n, np.ones((k, k), np.uint8)) > 0] = 1
        cv2.grabCut(i, m, None, np.zeros((1, 65)), np.zeros((1, 65)), it, cv2.GC_INIT_WITH_MASK)
    else: cv2.grabCut(i, m, rect, np.zeros((1, 65)), np.zeros((1, 65)), it, cv2.GC_INIT_WITH_RECT)
    return llena(mayor(np.isin(m, (1, 3)).astype(np.uint8) * 255))
def suave(m, r=5): m = cv2.GaussianBlur(m, (0, 0), r); return cv2.GaussianBlur(((m > 127) * 255).astype(np.uint8), (0, 0), .9)
def guarda(n, i, m, extra=None):
    y, x = np.where(m > 20); a, b, c, d = max(0, y.min() - 2), y.max() + 3, max(0, x.min() - 2), x.max() + 3
    cv2.imwrite(R + n + '.png', np.dstack([i, m])[a:b, c:d])
    if extra is not None: cv2.imwrite(R + n + '_dentro.png', extra[a:b, c:d])
def elipse(i, cx, cy, a, b, g): m = np.zeros(i.shape[:2], np.uint8); cv2.ellipse(m, (int(cx), int(cy)), (int(a), int(b)), g, 0, 360, 255, -1); return cv2.GaussianBlur(m, (0, 0), 1.5)
def pulpa(i, m, cond): q = mayor((cond & (m > 0)).astype(np.uint8) * 255); q = cv2.morphologyEx(q, cv2.MORPH_CLOSE, np.ones((41, 41), np.uint8)); return suave(llena(q), 7)
if __name__ == '__main__':
    i = lee('naranja'); h = cv2.cvtColor(i, cv2.COLOR_BGR2HSV); m = suave(llena(mayor((h[..., 1] > 95).astype(np.uint8)))); e = cv2.fitEllipse(max(cv2.findContours(m, 0, 2)[0], key=len)); guarda('naranja', i, m, elipse(i, *e[0], e[1][0] * .435, e[1][1] * .435, e[2]))
    i = lee('mandarina'); s = i.shape[1] / 340; m = grab(i, pol=np.array([(44, 70), (100, 66), (140, 14), (152, 14), (210, 62), (226, 128), (192, 124), (190, 160), (165, 178), (110, 178), (72, 160), (64, 110), (40, 92)]) * s); H = cv2.cvtColor(i, cv2.COLOR_BGR2HSV); m[(H[..., 1] < 70) & (H[..., 2] > 120)] = 0; guarda('mandarina', i, suave(mayor(cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((7, 7), np.uint8))), 1.6))
    i = lee('sandia'); h = cv2.cvtColor(i, cv2.COLOR_BGR2HSV); s = i.shape[1] / 340
    m = grab(i, pol=np.array([(28, 150), (30, 110), (60, 50), (100, 14), (140, 6), (190, 12), (214, 40), (224, 90), (216, 150), (190, 200), (160, 226), (120, 240), (80, 236), (40, 206)]) * s); z = cv2.fillPoly(m * 0, [np.int32(np.array([(26, 150), (28, 105), (58, 46), (98, 10), (140, 4), (192, 8), (214, 40), (222, 90), (214, 150), (190, 202), (170, 228), (120, 242), (78, 239), (38, 208)]) * s)], 255); m = llena(mayor(((i.min(2) < 228) & (z > 0)).astype(np.uint8) * 255)); red = ((h[..., 0] < 9) | (h[..., 0] > 168)) & (h[..., 1] > 70); guarda('sandia', i, suave(m), pulpa(i, m, red))
    i = lee('aguacate'); h = cv2.cvtColor(i, cv2.COLOR_BGR2HSV); s = i.shape[1] / 340; m = grab(i, rect=(int(163 * s), int(58 * s), int(176 * s), int(150 * s))); guarda('aguacate', i, suave(m), pulpa(i, m, (h[..., 2] > 120)))
    m = grab(i, rect=(0, int(48 * s), int(161 * s), int(150 * s))); guarda('aguacate_entero', i, suave(m))
    i = lee('limon'); h = cv2.cvtColor(i, cv2.COLOR_BGR2HSV); s = i.shape[1] / 340; m = (h[..., 1] > 60).astype(np.uint8) * 255; m2 = m.copy(); m2[:, :int(188 * s)] = 0; m[:, int(188 * s):] = 0
    m2 = suave(llena(mayor(m2))); guarda('limon', i, m2, elipse(i, 248 * s, 86 * s, 49 * s, 61 * s, 8)); guarda('limon_entero', i, suave(llena(mayor(m))))
    i = lee('kiwi'); s = i.shape[1] / 340; m = grab(i, pol=np.array([(6, 120), (10, 80), (34, 52), (66, 46), (100, 56), (126, 90), (134, 130), (122, 170), (98, 192), (66, 198), (30, 182), (10, 152)]) * s); guarda('kiwi', i, suave(m), elipse(i, 62 * s, 122 * s, 46 * s, 63 * s, -8))
    i = lee('coco_entero'); s = i.shape[1] / 340; m = grab(i, pol=[(170 * s + 93 * s * np.cos(a), 140 * s + 92 * s * np.sin(a)) for a in np.linspace(0, 6.28, 50)]); m = cv2.bitwise_and(m, elipse(i, 168 * s, 140 * s, 93 * s, 90 * s, 10)); guarda('coco', i, suave(m, 8))
    i = lee('cuchillo'); g = i.min(2); m = llena(mayor(((g < 236) | (cv2.cvtColor(i, cv2.COLOR_BGR2HSV)[..., 1] > 30)).astype(np.uint8))); guarda('cuchillo', i, suave(m, 1.5))
    for n, k, f in (('vuelo', 2, lambda H: (H[..., 2] < 120) | ((H[..., 1] > 150) & ((H[..., 0] < 35) | (H[..., 0] > 160)))), ('globos2', 1, lambda H: ~((H[..., 0] > 98) & (H[..., 0] < 116) & (H[..., 1] > 140)))):
        i = lee(n); H = cv2.cvtColor(i, cv2.COLOR_BGR2HSV); m = cv2.morphologyEx(f(H).astype(np.uint8) * 255, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8)); 
        nn, l, st, _ = cv2.connectedComponentsWithStats(m); o = np.argsort(-st[1:, 4])[:k] + 1
        for j, q in enumerate(o): guarda(f'{n}_{j}', i, suave(llena((l == q).astype(np.uint8) * 255), 1.2))
    i = lee('globos'); H = cv2.cvtColor(i, cv2.COLOR_BGR2HSV); m = (~((H[..., 0] > 94) & (H[..., 0] < 114) & (H[..., 1] > 110))).astype(np.uint8) * 255; m[int(i.shape[0] * .70):] = 0; nn, l, st, _ = cv2.connectedComponentsWithStats(cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))); o = [q for q in np.argsort(-st[1:, 4]) + 1 if st[q, 1] + st[q, 3] < i.shape[0] * .69][:9]
    for j, q in enumerate(o): guarda(f'globo_{j}', i, suave(llena((l == q).astype(np.uint8) * 255), 1))
    i = lee('guacamayas'); s = i.shape[1] / 340; guarda('guaca', i, suave(grab(i, pol=np.array([(112, 34), (124, 22), (146, 26), (170, 62), (184, 100), (186, 160), (172, 226), (148, 226), (144, 160), (126, 110), (116, 60)]) * s), 2))
    i = lee('girasoles'); s = i.shape[1] / 340
    for j, (x, y, r) in enumerate(((190, 96, 40), (217, 168, 33), (60, 66, 44))): p = [(s * (x + r * np.cos(a)), s * (y + r * np.sin(a))) for a in np.linspace(0, 6.28, 40)]; H = cv2.cvtColor(i, cv2.COLOR_BGR2HSV); m = elipse(i, x * s, y * s, r * s, r * s, 0); ok = (((H[..., 0] > 8) & (H[..., 0] < 32) & (H[..., 1] > 130)) | (H[..., 2] < 60)).astype(np.uint8) * 255; guarda(f'girasol_{j}', i, suave(llena(mayor(cv2.morphologyEx(cv2.bitwise_and(ok, (m > 127).astype(np.uint8) * 255), cv2.MORPH_OPEN, np.ones((7, 7), np.uint8)))), 2))
    i = lee('peces'); H = cv2.cvtColor(i, cv2.COLOR_BGR2HSV); m = ((H[..., 0] < 16) & (H[..., 1] > 150) & (H[..., 2] > 130)).astype(np.uint8) * 255; m[:, :int(i.shape[1] * .27)] = 0; m[int(i.shape[0] * .6):] = 0
    nn, l, st, _ = cv2.connectedComponentsWithStats(cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((9, 9), np.uint8)))
    for j, q in enumerate(np.argsort(-st[1:, 4])[:8] + 1): x, y, w, h, _ = st[q]; rc = (max(1, x - 14), max(1, y - 14), min(w + 28, i.shape[1] - x), min(h + 28, i.shape[0] - y)); guarda(f'pez_{j}', i, suave(llena((l == q).astype(np.uint8) * 255), 1.4))
    for n in ('mari1', 'mari2', 'mari3', 'mari4', 'tulipan1', 'tulipan2', 'hoja'):
        i = lee(n); H = cv2.cvtColor(i, cv2.COLOR_BGR2HSV); m = ((i.min(2) < 205) | (H[..., 1] > 60)).astype(np.uint8) * 255; k = mayor(cv2.morphologyEx(m, cv2.MORPH_CLOSE, np.ones((5, 5), np.uint8))); guarda(n, i, suave(k if n == 'hoja' else llena(k), 1.3))
    i = lee('sandia_ent'); s = i.shape[0] / 700; m = elipse(i, 273 * s, 388 * s, 197 * s, 260 * s, 0); m = cv2.bitwise_or(grab(i, pol=[(s * (273 + 203 * np.cos(a)), s * (388 + 266 * np.sin(a))) for a in np.linspace(0, 6.28, 60)]), (elipse(i, 273 * s, 388 * s, 188 * s, 250 * s, 0) > 127).astype(np.uint8) * 255); guarda('sandia_ent', i, suave(m, 9))
    i = lee('kiwi_ent'); s = i.shape[0] / 700; x0, y0, x1, y1 = [int(v * s) for v in (690, 2, 930, 285)]; i = cv2.resize(i[y0:y1, x0:x1], None, fx=4, fy=4, interpolation=cv2.INTER_LANCZOS4); u = cv2.GaussianBlur(i, (0, 0), 5); i = cv2.addWeighted(i, 1.7, u, -.7, 12); m = grab(i, rect=(20, 8, i.shape[1] - 60, i.shape[0] - 50), it=8); guarda('kiwi_ent', i, suave(m, 9))
