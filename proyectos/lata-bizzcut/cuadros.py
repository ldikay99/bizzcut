"""Arma los 9 cuadros con texto y la lámina del storyboard.  python cuadros.py"""
import os, numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter, ImageChops
A = os.path.dirname(os.path.abspath(__file__)); F = A + '/trabajo/final/'; V = A + '/archivo.ttf'; W, H = 1080, 1920
def f(t, p, a=100): q = ImageFont.truetype(V, t); e = [x['name'] for x in q.get_variation_axes()]; q.set_variation_by_axes([p, a] if 'eight' in str(e[0]) else [a, p]); return q
def foto(n): return Image.open(F + n + '.png').convert('RGB').resize((W, H), Image.LANCZOS)
def linea(d, x, y, t, fu, col, an='ms'): d.text((x, y), t, font=fu, fill=col, anchor=an)
def titulo(im, L, cy, sombra=.30):
    """Letras grandes y limpias; una sombra suave las despega del fondo."""
    s = Image.new('L', (W, H), 0); ds = ImageDraw.Draw(s); d = ImageDraw.Draw(im); y = cy
    for t, tam, p, a, col in L: y += tam * .86; linea(ds, W / 2, y, t, f(tam, p, a), 255); y += tam * .12
    s = s.filter(ImageFilter.GaussianBlur(22)).point(lambda v: int(min(255, v * 1.5) * sombra)); im.paste(Image.new('RGB', (W, H), '#00384e'), (0, 12), s); d = ImageDraw.Draw(im); y = cy
    for t, tam, p, a, col in L: y += tam * .86; linea(d, W / 2, y, t, f(tam, p, a), col); y += tam * .12
    return im
def rafaga():
    """Vetas de velocidad sacadas de los colores de la propia explosión."""
    b = np.asarray(foto('golpe'), np.float32); g = np.random.default_rng(3); fila = b[820:1000].mean(0); k = np.ones(5) / 5; out = np.zeros((H, W, 3), np.float32); yy = np.arange(H)[:, None, None] / H
    base = np.array([25, 195, 222.]) * (1 - yy) + np.array([5, 132, 180.]) * yy; out += base
    c = np.exp(-((np.arange(W) - 560) / 120.) ** 2); co = np.stack([np.convolve(g.uniform(.3, 1, W), k, 'same')] * 3, 1) * np.array([255, 120, 20.]); out = out * (1 - c[None, :, None] * .95) + co[None] * c[None, :, None] * 1.15
    for _ in range(420):
        x, w, l, y0 = g.uniform(0, W), g.uniform(1, 9) ** 1.2, g.uniform(300, 1900), g.uniform(-600, H); col = [(255, 255, 255), (160, 240, 255), (255, 176, 28), (0, 96, 150)][g.choice(4, p=[.3, .35, .2, .15])]; X = np.arange(max(0, int(x - w * 2)), min(W, int(x + w * 2) + 1)); Y = np.arange(max(0, int(y0)), min(H, int(y0 + l)))
        if len(X) and len(Y): a = np.exp(-((X - x) / w) ** 2)[None] * (np.clip(np.sin(np.pi * (Y - y0) / l), 0, 1) ** .7)[:, None] * g.uniform(.2, .75); z = out[Y[0]:Y[-1] + 1, X[0]:X[-1] + 1]; z += (np.array(col) - z) * a[..., None]
    return Image.fromarray(np.clip(out, 0, 255).astype(np.uint8))
def zoomblur(im, cx, cy, s, n=40):
    a = np.zeros((H, W, 3), np.float32)
    for k in range(n): e = 1 + s * k / n; w, h = W / e, H / e; x, y = cx - cx / e, cy - cy / e; a += np.asarray(im.transform((W, H), Image.EXTENT, (x, y, x + w, y + h), Image.BILINEAR), np.float32)
    return Image.fromarray((a / n).astype(np.uint8))
def estallido():
    b = zoomblur(zoomblur(foto('golpe'), 540, 900, 1.6), 540, 900, .9); a = np.asarray(b, np.float32); y, x = np.mgrid[0:H, 0:W]; r = np.hypot(x - 540, y - 900); t = np.arctan2(y - 900, x - 540); g = np.random.default_rng(6); z = np.zeros_like(r)
    for _ in range(90): c = g.uniform(-np.pi, np.pi); z += np.exp(-(((t - c + np.pi) % (2 * np.pi) - np.pi) / g.uniform(.004, .03)) ** 2) * g.uniform(.1, .5)
    l = np.clip(z * np.clip((r - 90) / 500, 0, 1) * .6 + 1.0 * np.exp(-(r / 260) ** 2), 0, 1)[..., None]; return Image.fromarray(np.clip(a * (1 - l) + np.array([255, 252, 240]) * l, 0, 255).astype(np.uint8))
B, N, O = '#ffffff', '#12181c', '#ff5200'
C = [('0 – 0,8', 'Ráfaga', 'Líneas de velocidad con los colores de la lata.', 'Golpe de aire que sube', lambda: titulo(rafaga(), [('A TUS VIDEOS', 118, 900, 76, B), ('LES FALTA', 118, 900, 76, B), ('ENERGÍA', 226, 900, 76, B)], 690)),
     ('0,8 – 2', 'Hielo', 'Naranja y hielo caen en cámara lenta.', 'Hielo que cruje, salpicón', lambda: foto('hielo')),
     ('2 – 3,2', 'Cae la lata', 'Aterriza en el hielo picado, cubierta de gotas.', 'Golpe de aluminio, bajo fuerte', lambda: foto('caida')),
     ('3,2 – 4,7', 'Gira', 'El líquido se enrosca mientras la lata da la vuelta.', 'Remolino de agua, latigazo', lambda: titulo(foto('giro'), [('SIN SILENCIOS', 150, 900, 76, B)], 268)),
     ('4,7 – 6', 'Se abre', 'La tapa hacia la cámara y el líquido en anillo.', '¡Tsss! de lata abriéndose', lambda: titulo(foto('anillo'), [('SIN «EEEH»', 178, 900, 76, B)], 262)),
     ('6 – 10', 'La explosión', 'La toma grande. Todo flota casi quieto y la cámara rodea la lata.', 'Estallido; la música se abre', lambda: foto('golpe')),
     ('10 – 11', 'Adentro', 'La cámara se mete en el símbolo, entre las gotas.', 'Subida que acelera', lambda: foto('zoom')),
     ('11 – 12', 'El giro', 'Todo se vuelve luz y llega la revelación.', 'Silencio de golpe', lambda: titulo(estallido(), [('ESTA LATA', 168, 900, 76, N), ('NO EXISTE', 168, 900, 76, N)], 730, 0)),
     ('12 – 15', 'Cierre', 'La lata quieta sobre hielo. Se queda 3 segundos.', 'Última nota y gota que cae', lambda: cierre())]
def cierre():
    im = titulo(foto('cierre'), [('LA HIZO BIZZCUT', 124, 900, 76, B), ('tu editor de video con IA', 62, 700, 90, B)], 268); d = ImageDraw.Draw(im); t1, t2 = f(60, 800, 88), f(44, 600, 92); d.rounded_rectangle((150, 520, 930, 668), 74, fill='#ffffff'); linea(d, 540, 590, 'Comenta ENERGÍA', t1, O); linea(d, 540, 640, 'y te envío el link', t2, N); return im
def lamina(im9):
    cw, ch, m, tx = 720, 1280, 48, 236; X = m + 5 * (cw + m); Y = 190 + 2 * (ch + tx) + 10; i = Image.new('RGB', (X, Y), '#ffffff'); d = ImageDraw.Draw(i); d.text((m, 44), 'BizzCut, energía para tus videos', font=f(88, 850), fill='#141414'); d.text((X - m, 78), 'Comercial vertical · 15 segundos', font=f(44, 500), fill='#555555', anchor='ra')
    for k, (t, n, q, so, _) in enumerate(C):
        fi, co = k // 5, k % 5; x = m + co * (cw + m) + (0 if fi == 0 else (cw + m) // 2); y = 190 + fi * (ch + tx); i.paste(im9[k].resize((cw, ch), Image.LANCZOS), (x, y)); y += ch + 16; d.text((x, y), f'{k + 1}. {n}', font=f(44, 850), fill='#141414'); d.text((x + cw, y + 8), t + ' s', font=f(34, 650), fill='#d63c00', anchor='ra'); y += 58
        for txt, fu, col in ((q, f(32, 450), '#333333'), ('Sonido: ' + so, f(28, 500), '#6b6b6b')):
            l = ''
            for p in txt.split() + [None]:
                if p is None or d.textlength((l + ' ' + p).strip(), font=fu) > cw: d.text((x, y), l, font=fu, fill=col); y += int(fu.size * 1.25); l = ''
                l = (l + ' ' + (p or '')).strip()
            y += 4
    i.save(A + '/salida/storyboard_lata_15s.jpg', quality=93, subsampling=0); print(i.size)
if __name__ == '__main__':
    os.makedirs(A + '/trabajo/cuadros', exist_ok=True); L = [c[4]() for c in C]; [im.save(A + f'/trabajo/cuadros/{k + 1}.jpg', quality=95, subsampling=0) for k, im in enumerate(L)]; lamina(L)
