"""Editar una foto en el computador, sin servicios de pago. Siempre escribe un archivo nuevo: la original no se toca.

  foto.py recorta  foto.jpg  sale.png                                quita el fondo (PNG transparente)
        --fino  mejor borde en pelo y cosas finas (30 a 60 s y 7 GB de memoria)      --sin x,y,ancho,alto  saca algo que se coló
  foto.py fondo    foto.jpg  sale.jpg --con "#f2c14e"                fondo de un color
  foto.py fondo    foto.jpg  sale.jpg --con "#ffd9c2,#f08a5d"        fondo en degradado, de arriba abajo
  foto.py fondo    foto.jpg  sale.jpg --con playa.jpg --luz 0.5      fondo con otra foto; --luz acerca el sujeto a la luz de ese lugar (0 a 1)
  foto.py fondo    foto.jpg  sale.jpg --con blur                     el mismo lugar, desenfocado
        --tam 1080x1350   tamaño final          --alto 0.8    qué parte del alto ocupa el sujeto
        --pos 0.5,1       dónde va (0,5 = centro; 1 = pegado abajo)     --sombra suelo|suave|no
  foto.py borra    foto.jpg  sale.jpg --caja 820,400,160,300 [--caja …]   quita lo que hay en esas cajas (x,y,ancho,alto) y rellena
  foto.py ajusta   foto.jpg  sale.jpg --luz 0.2 --contraste 0.1 --calor 0.1 --color 0.15 --nitidez 0.4   (−1 a 1; 0 = igual)
  foto.py ajusta   foto.jpg  sale.jpg --auto                         corrige luz y color sin pasarse
  foto.py formato  foto.jpg  sale.jpg --tam 1080x1920 --foco 0.5,0.4      recorta al formato sin perder el foco
  foto.py formato  foto.jpg  sale.jpg --tam 1080x1920 --ampliar      no recorta: inventa el borde que falta, hasta un 35 % (cielo, pared, mesa, pasto)
  foto.py mira     foto.jpg  sale.jpg                                la foto con una cuadrícula en píxeles, para ubicar las cajas

La primera vez descarga los modelos (unos 400 MB) en ~/.cache/bizzcut/modelos.
"""
import sys, os, argparse, time, urllib.request
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageOps, ImageFilter
from scipy import ndimage as nd

CASA = os.path.expanduser(os.environ.get('BIZZCUT_MODELOS', '~/.cache/bizzcut/modelos'))
MODELOS = {
    'recorte': ('birefnet-lite.onnx', 'https://github.com/danielgatis/rembg/releases/download/v0.0.0/BiRefNet-general-bb_swin_v1_tiny-epoch_232.onnx'),   # MIT
    'rapido': ('isnet.onnx', 'https://github.com/danielgatis/rembg/releases/download/v0.0.0/isnet-general-use.onnx'),                                      # Apache 2.0
    'borrar': ('lama.onnx', 'https://huggingface.co/Carve/LaMa-ONNX/resolve/main/lama_fp32.onnx'),                                                        # Apache 2.0
}


def modelo(cual):
    import onnxruntime as ort
    n, url = MODELOS[cual]; f = os.path.join(CASA, n)
    if not os.path.exists(f):
        os.makedirs(CASA, exist_ok=True)
        def avance(b, t, tot): print(f'\r  bajando {n}: {min(100, b * t * 100 // max(tot, 1))} %', end='', flush=True)
        urllib.request.urlretrieve(url, f + '.parte', avance); os.replace(f + '.parte', f); print()
    o = ort.SessionOptions(); o.log_severity_level = 3; o.enable_cpu_mem_arena = False
    return ort.InferenceSession(f, o, providers=['CPUExecutionProvider'])


def abre(f): return ImageOps.exif_transpose(Image.open(f)).convert('RGB')
def par(s, t=float): return tuple(t(v) for v in s.replace('x', ',').split(','))
def lin(a): return np.where(a <= .04045, a / 12.92, ((a + .055) / 1.055) ** 2.4)
def srgb(a): a = np.clip(a, 0, 1); return np.where(a <= .0031308, a * 12.92, 1.055 * a ** (1 / 2.4) - .055)


def guarda(im, f, calidad=95):
    os.makedirs(os.path.dirname(os.path.abspath(f)), exist_ok=True)
    if isinstance(im, np.ndarray): im = Image.fromarray((np.clip(im, 0, 1) * 255 + .5).astype(np.uint8))
    im.save(f, **({} if f.lower().endswith('.png') else dict(quality=calidad, subsampling=0))); print(f'{f}  {im.width}x{im.height}')


def mascara(im, rapido=False):
    """Alfa 0..1 del sujeto, con el borde afinado a la resolución de la foto."""
    s = modelo('rapido' if rapido else 'recorte'); x = np.asarray(im.resize((1024, 1024), Image.LANCZOS), np.float32) / 255
    x = (x - .5) if rapido else (x - [.485, .456, .406]) / [.229, .224, .225]
    y = s.run(None, {s.get_inputs()[0].name: x.transpose(2, 0, 1)[None].astype(np.float32)})[0 if rapido else -1].squeeze()
    if not rapido and (y.min() < -.01 or y.max() > 1.01): y = 1 / (1 + np.exp(-y))
    if rapido: y = (y - y.min()) / max(1e-6, y.max() - y.min())
    a = np.asarray(Image.fromarray((np.clip(y, 0, 1) * 255).astype(np.uint8)).resize(im.size, Image.BICUBIC), np.float32) / 255
    # filtro guiado por la luz de la foto: pega el borde al pelo y a las puntas
    g = np.asarray(im.convert('L'), np.float32) / 255; r = max(3, round(max(im.size) / 260)); m = lambda q: nd.uniform_filter(q, 2 * r + 1)
    mg, ma = m(g), m(a); k = (m(g * a) - mg * ma) / (m(g * g) - mg * mg + 2e-4); f = np.clip(m(k) * g + m(ma - k * mg), 0, 1)
    borde = (nd.maximum_filter(a, 2 * r + 1) > .04) & (nd.minimum_filter(a, 2 * r + 1) < .96)
    a = np.where(borde, f, a); a = np.clip((a - .06) / .88, 0, 1)
    et, n = nd.label(a > .5)                                         # fuera motas sueltas
    if n > 1:
        t = nd.sum(np.ones_like(a), et, range(1, n + 1)); malas = np.isin(et, 1 + np.where(t < t.max() * .01)[0]); a[nd.binary_dilation(malas, iterations=r)] = 0
    for corte in (.85, .5):                                          # agujeros chicos dentro del sujeto: se tapan; el hueco de un asa se respeta
        firme = a > corte; et, n = nd.label(nd.binary_fill_holes(firme) & ~firme)
        if n: t = nd.sum(np.ones_like(a), et, range(1, n + 1)); a[np.isin(et, 1 + np.where(t < firme.sum() * .008)[0])] = 1
    duda = nd.binary_erosion((a > .12) & (a < .88), iterations=max(4, max(im.size) // 130)).sum() / max(1, (a > .5).sum())
    if duda > .002: print('  OJO: hay zonas a medio recortar (algo del fondo se confunde con el sujeto). ' + ('Repite con --fino.' if rapido else 'Mira el borde ampliado; puede hacer falta otra foto.'))
    return a


def quita(m, cajas):
    for c in cajas or []: x, y, w, h = par(c, int); m[max(0, y):y + h, max(0, x):x + w] = 0
    return m


def limpia(F, a):
    """Color del borde sin restos del fondo viejo: se propaga hacia fuera el color del interior."""
    d = a > .93
    if not d.any(): return F
    i = nd.distance_transform_edt(~d, return_distances=False, return_indices=True); I = F[i[0], i[1]]; s = max(1., max(a.shape) / 900)
    I = np.dstack([nd.gaussian_filter(I[..., c], s) for c in range(3)]); w = np.clip((.97 - a) / .5, 0, 1)[..., None]
    return F * (1 - w) + I * w


def recorta(a):
    im = abre(a.entrada); t = time.time(); m = quita(mascara(im, not a.fino), a.sin); F = limpia(np.asarray(im, np.float32) / 255, m)
    y, x = np.where(m > .03)
    if not len(y): sys.exit('No encontré un sujeto claro. Recorta la foto más cerca o usa una donde se separe del fondo.')
    z = np.s_[:, :] if a.entera else np.s_[max(0, y.min() - 2):y.max() + 3, max(0, x.min() - 2):x.max() + 3]
    print(f'  recorte en {time.time() - t:.1f} s'); guarda(np.dstack([F, m])[z], a.salida)


def cubre(im, W, H, foco=(.5, .5)): return ImageOps.fit(im, (W, H), Image.LANCZOS, centering=foco)


def lienzo(con, W, H, im, m):
    if con == 'blur':                                                # rellena al sujeto antes de desenfocar: sin halo
        F = np.asarray(im, np.float32) / 255; f = nd.binary_dilation(m > .05, iterations=max(4, max(im.size) // 120)); i = nd.distance_transform_edt(f, return_distances=False, return_indices=True)
        F = F[i[0], i[1]]; s = max(im.size) / 45; F = np.dstack([nd.gaussian_filter(F[..., c], s) for c in range(3)]); return np.asarray(cubre(Image.fromarray((F * 255).astype(np.uint8)), W, H), np.float32) / 255
    if con.startswith('#'):
        c = [np.array([int(h.strip().lstrip('#')[i:i + 2], 16) for i in (0, 2, 4)], np.float32) / 255 for h in con.split(',')]; c = c * 2 if len(c) == 1 else c
        t = np.linspace(0, len(c) - 1, H); k = np.minimum(t.astype(int), len(c) - 2); f = (t - k)[:, None]; col = np.array(c)[k] * (1 - f) + np.array(c)[k + 1] * f
        r = np.random.default_rng(4); return np.repeat(col[:, None], W, 1) + r.normal(0, .0035, (H, W, 1))     # grano mínimo: sin franjas en el degradado
    return np.asarray(cubre(abre(con), W, H), np.float32) / 255


def fondo(a):
    im = abre(a.entrada); m = quita(mascara(im, not a.fino), a.sin); F = limpia(np.asarray(im, np.float32) / 255, m); W, H = par(a.tam, int) if a.tam else im.size
    B = lienzo(a.con, W, H, im, m); y, x = np.where(m > .05)
    if not len(y): sys.exit('No encontré un sujeto claro.')
    y0, y1, x0, x1 = y.min(), y.max() + 1, x.min(), x.max() + 1; toca = [y1 >= im.height - 2, x0 <= 1, x1 >= im.width - 1]   # lados por donde la foto ya lo cortaba
    if a.tam or a.alto or a.pos:
        esc = min((a.alto or .78) * H / (y1 - y0), .94 * W / (x1 - x0)); px, py = par(a.pos) if a.pos else (.5, 1. if toca[0] else .78)
        if toca[0] and py < 1: print('  aviso: el sujeto está cortado abajo en la foto; lo pego al borde inferior'); py = 1.
        if esc > 1.35: print(f'  aviso: el sujeto se agranda {esc:.1f} veces y perderá nitidez; pide una foto más grande')
        w, h = round((x1 - x0) * esc), round((y1 - y0) * esc); P = np.dstack([F * m[..., None], m])[y0:y1, x0:x1]
        P = np.dstack([np.asarray(Image.fromarray(P[..., c]).resize((w, h), Image.LANCZOS)) for c in range(4)]); X = round((W - w) * px); Y = round((H - h) * py)
        if toca[1]: X = 0
        if toca[2]: X = W - w
        S = np.zeros((H, W, 4), np.float32); S[max(0, Y):Y + h, max(0, X):X + w] = P[max(0, -Y):max(0, -Y) + H - max(0, Y), max(0, -X):max(0, -X) + W - max(0, X)]
    else: S = np.dstack([F * m[..., None], m]); Y, h, X, w = y0, y1 - y0, x0, x1 - x0
    S = np.clip(S, 0, 1); A = S[..., 3:]; F = S[..., :3] / np.maximum(A, 1e-3)
    if a.luz:                                                        # media y contraste hacia el lugar nuevo, sin igualarlo
        q = A[..., 0] > .9; lf, lb = F[q], B.reshape(-1, 3); g = lf.mean(0); F = np.clip((F - g) * (1 + (np.clip(lb.std() / max(lf.std(), .02), .75, 1.25) - 1) * a.luz) + g + (lb.mean(0) - g) * .38 * a.luz, 0, 1)
        e = nd.gaussian_filter(1 - A[..., 0], W / 160) * A[..., 0]; V = np.dstack([nd.gaussian_filter(B[..., c], W / 22) for c in range(3)]); F = 1 - (1 - F) * (1 - V * (e * .5 * a.luz)[..., None])   # el fondo le envuelve el borde
    som = a.sombra or ('no' if a.con == 'blur' and not a.tam else 'suave' if toca[0] else 'suelo')
    if som == 'suave': s = nd.shift(nd.gaussian_filter(A[..., 0], W / 45), (W / 70, W / 110)) * .3
    elif som == 'suelo':                                             # dos sombras: contacto corto y otra larga y blanda
        al = A[..., 0] > .5; hay = al.any(0); yb = np.where(hay, H - 1 - al[::-1].argmax(0), 0); ok = hay & (yb > Y + h * .6); xs = np.where(ok)[0]; L = np.zeros((H, W), np.float32)
        for q in range(-3, 4): L[np.clip(yb[xs] + q, 0, H - 1), xs] = 1     # la línea por donde toca el suelo, columna a columna
        n = lambda sy, sx: (lambda g: g / max(g.max(), 1e-6))(nd.gaussian_filter(L, (sy, sx))); s = .5 * n(W / 130, W / 80) + .3 * n(W / 45, W / 22)
    else: s = 0
    tinte = B.mean((0, 1)) * .25; s = np.asarray(s)[..., None] if som != 'no' else 0; B = B * (1 - s) + tinte * s
    guarda(srgb(lin(np.clip(B, 0, 1)) * (1 - A) + lin(F) * A), a.salida)


def rellena(I, M, s):
    """LaMa trabaja a 512: se le da un recorte alrededor de cada zona y se pega solo lo borrado."""
    H, W = M.shape; et, n = nd.label(nd.binary_dilation(M, iterations=max(6, max(H, W) // 100)))
    for k, z in enumerate(nd.find_objects(et)):
        cy, cx = (z[0].start + z[0].stop) // 2, (z[1].start + z[1].stop) // 2; L = min(max(320, int(2.2 * max(z[0].stop - z[0].start, z[1].stop - z[1].start))), max(H, W)); h, w = min(L, H), min(L, W)
        y, x = min(max(0, cy - h // 2), H - h), min(max(0, cx - w // 2), W - w); C = I[y:y + h, x:x + w]; m = M[y:y + h, x:x + w]
        c5 = np.asarray(Image.fromarray((C * 255).astype(np.uint8)).resize((512, 512), Image.LANCZOS), np.float32) / 255; m5 = (np.asarray(Image.fromarray((m * 255).astype(np.uint8)).resize((512, 512))) > 60).astype(np.float32)
        o = s.run(None, dict(zip([i.name for i in s.get_inputs()], [c5.transpose(2, 0, 1)[None], m5[None, None]])))[0][0].transpose(1, 2, 0); o = np.clip(o / (255 if o.max() > 2 else 1), 0, 1)
        o = np.asarray(Image.fromarray((o * 255).astype(np.uint8)).resize((w, h), Image.LANCZOS), np.float32) / 255
        q = nd.gaussian_filter(nd.binary_dilation(m, iterations=3).astype(np.float32), 2)[..., None]; gr = (C - np.dstack([nd.gaussian_filter(C[..., i], 1.2) for i in range(3)]))[~m].std() if (~m).any() else 0
        o = o + np.random.default_rng(k).normal(0, min(gr, .012), (h, w, 1)); I[y:y + h, x:x + w] = C * (1 - q) + o * q; print(f'  zona {k + 1}/{n}')
    return I


def borra(a):
    if not a.caja and not a.mascara: sys.exit('Di qué quitar con --caja x,y,ancho,alto (usa «mira» para ubicarla) o --mascara blanco_y_negro.png')
    im = abre(a.entrada); I = np.asarray(im, np.float32).copy() / 255; M = np.zeros(I.shape[:2], bool)
    for c in a.caja or []: x, y, w, h = par(c, int); M[max(0, y):y + h, max(0, x):x + w] = True
    if a.mascara: M |= np.asarray(Image.open(a.mascara).convert('L').resize(im.size)) > 127
    if M.mean() > .3: print(f'  aviso: es el {M.mean():.0%} de la foto; con más del 30 % el relleno se nota')
    guarda(rellena(I, M, modelo('borrar')), a.salida)


def ajusta(a):
    I = np.asarray(abre(a.entrada), np.float32) / 255; L = I @ [.2126, .7152, .0722]
    if a.auto:
        b, t = np.percentile(L, [.5, 99.5]); b, t = b * .6, t + (1 - t) * .4; I = np.clip((I - b) / max(t - b, .2), 0, 1); med = np.median(I @ [.2126, .7152, .0722]); I = I ** np.clip(np.log(.46) / np.log(np.clip(med, .05, .95)), .72, 1.3)
        g = np.array([I[..., c][(L > .2) & (L < .9)].mean() if ((L > .2) & (L < .9)).any() else .5 for c in range(3)]); I = I * (1 + (g.mean() / g - 1) * .3); a.nitidez = a.nitidez or .25
    if a.luz: I = np.clip(I, 0, 1) ** (2 ** -a.luz)
    if a.contraste: x = np.clip(I, 0, 1); I = x + (x * x * (3 - 2 * x) - x) * a.contraste * 1.4 if a.contraste > 0 else x + (.5 - x) * -a.contraste * .6
    if a.calor: I = I * [1 + .14 * a.calor, 1 + .02 * a.calor, 1 - .16 * a.calor]
    if a.color: l = (I @ [.2126, .7152, .0722])[..., None]; s = np.ptp(I, 2, keepdims=True); I = l + (I - l) * (1 + a.color * (1 - s * .7 if a.color > 0 else 1))      # lo ya saturado se sube menos: la piel no se pone naranja
    if a.nitidez: l = I @ np.array([.2126, .7152, .0722]); I = I + ((l - nd.gaussian_filter(l, max(I.shape) / 1400)) * a.nitidez)[..., None]
    guarda(I, a.salida)


def formato(a):
    im = abre(a.entrada); W, H = par(a.tam, int); fo = par(a.foco) if a.foco else (.5, .5)
    if not a.ampliar:
        e = max(W / im.width, H / im.height)
        if e > 1.3: print(f'  aviso: se agranda {e:.1f} veces; pide una foto más grande')
        return guarda(cubre(im, W, H, fo), a.salida)
    e = min(W / im.width, H / im.height); w, h = round(im.width * e), round(im.height * e); P = np.asarray(im.resize((w, h), Image.LANCZOS), np.float32) / 255; falta = 1 - w * h / W / H
    if falta > .35: sys.exit(f'Habría que inventar el {falta:.0%} de la imagen y se notaría. Opciones: recortar (sin --ampliar), cambiar el fondo (fondo --con … --tam …) o ponerla en una composición con texto.')
    x, y = round((W - w) * fo[0]), round((H - h) * fo[1]); I = np.pad(P, ((y, H - h - y), (x, W - w - x), (0, 0)), 'symmetric' if max(y, H - h - y) < h and max(x, W - w - x) < w else 'edge'); s = modelo('borrar'); paso = max(40, min(w, h) // 5)
    t, b, l, r = y, y + h, x, x + w
    while t > 0 or b < H or l > 0 or r < W:                          # por franjas, de dentro hacia fuera
        for lado in 'tblr':
            M = np.zeros((H, W), bool)
            if lado == 't' and t > 0: n = max(0, t - paso); z = np.s_[n:t, l:r]; t = n
            elif lado == 'b' and b < H: n = min(H, b + paso); z = np.s_[b:n, l:r]; b = n
            elif lado == 'l' and l > 0: n = max(0, l - paso); z = np.s_[t:b, n:l]; l = n
            elif lado == 'r' and r < W: n = min(W, r + paso); z = np.s_[t:b, r:n]; r = n
            else: continue
            M[z] = True; I[t:b, l:r] = rellena(I[t:b, l:r].copy(), M[t:b, l:r], s)
    guarda(I, a.salida)


def mira(a):
    im = abre(a.entrada); p = max(50, round(max(im.size) / 12 / 50) * 50); d = ImageDraw.Draw(im, 'RGBA'); f = ImageFont.load_default(max(12, max(im.size) // 70))
    for x in range(0, im.width, p): d.line([(x, 0), (x, im.height)], (255, 0, 90, 130), 2); d.text((x + 4, 2), str(x), (255, 0, 90), f, stroke_width=3, stroke_fill='white')
    for y in range(p, im.height, p): d.line([(0, y), (im.width, y)], (255, 0, 90, 130), 2); d.text((4, y + 2), str(y), (255, 0, 90), f, stroke_width=3, stroke_fill='white')
    guarda(im, a.salida, 88)


if __name__ == '__main__':
    p = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter); s = p.add_subparsers(dest='que', required=True)
    for n in ('recorta', 'fondo', 'borra', 'ajusta', 'formato', 'mira'): q = s.add_parser(n); q.add_argument('entrada'); q.add_argument('salida'); q.set_defaults(f=globals()[n])
    r, f, b, j, o, _ = s.choices.values()
    r.add_argument('--entera', action='store_true', help='no recorta el lienzo al sujeto'); [(q.add_argument('--fino', action='store_true', help='mejor borde en pelo; 30 a 60 s y 7 GB de memoria'), q.add_argument('--sin', action='append', help='caja x,y,ancho,alto que sobra en el recorte; se puede repetir')) for q in (r, f)]
    f.add_argument('--con', required=True); f.add_argument('--tam'); f.add_argument('--alto', type=float); f.add_argument('--pos'); f.add_argument('--sombra', choices=['suelo', 'suave', 'no']); f.add_argument('--luz', type=float, default=0)
    b.add_argument('--caja', action='append'); b.add_argument('--mascara')
    [j.add_argument('--' + n, type=float, default=0) for n in ('luz', 'contraste', 'calor', 'color', 'nitidez')]; j.add_argument('--auto', action='store_true')
    o.add_argument('--tam', required=True); o.add_argument('--foco'); o.add_argument('--ampliar', action='store_true')
    if len(sys.argv) == 1: print(__doc__); sys.exit()
    a = p.parse_args()
    if os.path.abspath(a.entrada) == os.path.abspath(a.salida): sys.exit('La salida no puede ser la misma foto: la original no se toca.')
    a.f(a)
