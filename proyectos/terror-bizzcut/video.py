"""Video de 15,5 s a partir de una sola foto.  python video.py hoja | python video.py render"""
import numpy as np, sys, os, subprocess
from PIL import Image, ImageDraw, ImageFont, ImageFilter
from multiprocessing import Pool
A = os.path.dirname(os.path.abspath(__file__)); T = A + '/trabajo/'; W, H, FPS, D = 1080, 1920, 30, 15.5; NF = int(D * FPS)
SIL = [(2.2, 3.4), (4.9, 6.3), (7.4, 11.9)]; TF = A + '/../treinta-segundos/trabajo/f/'; HUESO = (236, 228, 212); ROJO = (226, 56, 43)
F = lambda n, s: ImageFont.truetype(TF + n + '.ttf', s)
try: MONO = ImageFont.truetype(A + '/../../kit/estilos/objeto-3d/fuentes/jbmono-400.woff2', 25)
except Exception: MONO = ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf', 23)
sv = lambda a, b, x: (lambda t: t * t * (3 - 2 * t))(np.clip((x - a) / (b - a), 0, 1))
def blur(a, r): return np.asarray(Image.fromarray(np.clip(a, 0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(r)), np.float32)
def prepara():
    C = np.asarray(Image.open(T + 'toma3.png').convert('RGB'), np.float32); Y, X = np.mgrid[0:H, 0:W].astype(np.float32)
    def mascara(P, r): m = Image.new('L', (W, H), 0); ImageDraw.Draw(m).polygon(P, fill=255); return np.asarray(m.filter(ImageFilter.GaussianBlur(r)), np.float32)[..., None] / 255
    # sin cabeza: el fondo sale de las filas limpias de al lado y de abajo
    B = C.copy(); re = C.copy()
    for y in range(380, 706): re[y, 600:760] = C[y, 596:612].mean(0)
    for y in range(706, 840):      # la cortina sale de la otra, en espejo; el marco, de más abajo
        re[y, 600:760] = C[min(y + 232, 1040), 602:762]; re[y, 598:660] = C[y + 5, 1091 - np.arange(598, 660)]
    mc = mascara([(606, 396), (741, 396), (743, 470), (747, 640), (752, 836), (626, 836), (606, 700)], 2.0); mc[:, 752:] = 0; mc *= (1 - sv(792, 832, Y))[..., None]; B = C * (1 - mc) + re * mc
    for y in range(396, 800):      # el borde del canto queda exacto
        x = int(742.5 + (y - 408) * .0240); B[y, x:] = C[y, x:]
    # sin mano: la madera de más abajo, siguiendo la inclinación del canto
    V = B.copy(); s = B.copy(); s[770:915, 715:820] = B[895:1040, 718:823]; f = (B[775:785, 765:800].mean() / (B[900:910, 768:803].mean() + 1e-3)); s[770:915, 715:820] *= np.linspace(f, (B[906:914, 765:800].mean() / (B[1031:1039, 768:803].mean() + 1e-3)), 145)[:, None, None]
    mm = mascara([(726, 782), (806, 782), (806, 908), (726, 908)], 3.5); V = B * (1 - mm) + s * mm
    cara = np.exp(-(((X - 731) / 30) ** 2 + ((Y - 486) / 66) ** 2) ** 2)[..., None] * (1 - sv(-3, 1, X - (742.5 + (Y - 408) * .024)))[..., None]
    np.savez(T + 'tomas.npz', C=C, B=B, V=V, cara=cara.astype(np.float32))
Z = None
def carga():
    global Z
    q = np.load(T + 'tomas.npz'); Z = {k: q[k] for k in q}; fr = lambda a: np.clip((a[..., 2] - a[..., 0]) / 22 + .25, 0, 1)[..., None]
    for k in 'CBV': luna = fr(Z[k]); Z[k + 'l'] = Z[k] * luna; Z[k + 'w'] = Z[k] * (1 - luna)
    Z['gw'], Z['gl'] = blur(Z['Vw'], 40), blur(Z['Vl'], 34); Z['R'] = np.load(T + 'resp.npy'); g = np.random.default_rng(1); Z['G'] = g.normal(0, 1, (H + 200, W + 200)).astype(np.float32)
    y = np.arange(H) / H; Z['pie'] = (1 - .94 * sv(.66, .80, y))[:, None, None].astype(np.float32); Z['tec'] = (.75 + .25 * sv(0, .16, y))[:, None, None].astype(np.float32)
    r = np.random.default_rng(5); Z['alt'] = r.random(200)
def lampara(t):
    if t < 4.95: return 1 - .10 * (np.sin(t * 31) * np.sin(t * 7.3) > .78)
    if t < 5.02: return .55
    if t < 5.42: return 0.
    if t < 7.40: return .80 + .10 * np.sin(t * 43) * (np.sin(t * 5) > .5)
    if t < 8.02: return .78 * (1 - .75 * (int(t * 15) % 3 == 0))
    if t < 9.70: return 0.
    if t < 10.85: return .62 * sv(9.7, 10.2, t) * (1 - .55 * (np.sin(t * 57) > .72))
    if t < 11.42: return 0.
    return .92
def texto(d, xy, s, f, c, a): d.text(xy, s, font=f, fill=tuple(int(v * a) for v in c))
def onda(d, t, y0=1520):
    esc = (1008 - 72) / 11.9; px = 72 + min(t, 11.9) * esc
    for a, b in SIL:
        k = SIL.index((a, b)); x0, x1 = 72 + a * esc, 72 + b * esc; act = t >= a; viva = k == 2 and act; c = (255, 70, 54) if viva else (150, 42, 34) if act else (70, 24, 20)
        if act: d.rectangle((x0, y0 - 62, x1, y0 + 62), fill=(44, 7, 6) if viva else (22, 5, 5))
        for q in np.arange(x0, x1, 15): d.line((q, y0 - 62, min(q + 8, x1), y0 - 62), fill=c, width=2); d.line((q, y0 + 62, min(q + 8, x1), y0 + 62), fill=c, width=2)
        for q in np.arange(y0 - 62, y0 + 62, 15): d.line((x0, q, x0, min(q + 8, y0 + 62)), fill=c, width=2); d.line((x1, q, x1, min(q + 8, y0 + 62)), fill=c, width=2)
        if act: d.text((x0 + 2, y0 + 72), ['03:07:12', '03:07:31', '03:07:58'][k], font=MONO, fill=c)
    for k, x in enumerate(np.arange(72, 1008, 7)):
        tt = (x - 72) / esc; s = next((i for i, (a, b) in enumerate(SIL) if a - .06 <= tt < b), None); pas = x <= px
        if s is None: v = 8 + 92 * (.35 + .65 * abs(np.sin(x / 41) * np.cos(x / 97))) * (.25 + .75 * Z['alt'][k]); c = (205, 198, 184) if pas else (74, 70, 66)
        elif s < 2 or not pas: v = 2.5; c = (190, 50, 40) if pas else (60, 24, 20)
        else: v = 3 + 92 * Z['R'][min(NF - 1, int(tt * FPS))] ** .8; c = (255, 74, 58)
        d.rounded_rectangle((x, y0 - v / 2, x + 3.4, y0 + v / 2), 1.7, fill=c)
    d.line((px, y0 - 78, px, y0 + 78), fill=(236, 228, 212), width=3)
def cuadro(i):
    t = i / FPS; rg = np.random.default_rng(i)
    if t >= 11.9: return cierre(t, rg)
    L = lampara(t); k = 'V' if t < 5.2 or t >= 11.42 else 'B' if t < 8.1 else 'C'; w, l = Z[k + 'w'], Z[k + 'l']
    vent = .86 - .42 * sv(7.6, 9.4, t); vent *= not 10.85 <= t < 11.42; a = w * L * 1.3 + l * vent + Z['gw'] * .36 * L + Z['gl'] * .40 * vent
    if k == 'C': a = a + Z['C'] * Z['cara'] * (3.3 + 1.2 * (t >= 10.85)) * sv(8.35, 9.35, t)
    im = Image.fromarray(np.clip(a, 0, 255).astype(np.uint8))
    # cámara: avanza casi sin notarse y en el tercer silencio se va hacia la puerta
    if t < 7.4: z = 1.02 + .012 * t; cx, cy = 540 + 5 * t, 960 - 6 * t
    else: e = sv(7.4, 11.3, t); z = 1.14 + .98 * e; cx = 590 + (705 - 590) * sv(7.4, 10.2, t); cy = 880 + (640 - 880) * sv(7.4, 10.4, t)
    if 10.85 <= t < 11.42: z = 3.1 + .9 * (t - 10.85); cx, cy = 700, 500
    cx += 2.6 * np.sin(t * 1.9) + 1.2 * np.sin(t * 5.1); cy += 2.2 * np.sin(t * 2.3 + 1); ww, hh = W / z, H / z; cx = np.clip(cx, ww / 2, W - ww / 2); cy = np.clip(cy, hh / 2, H - hh / 2)
    a = np.asarray(im.transform((W, H), Image.AFFINE, (1 / z, 0, cx - ww / 2, 0, 1 / z, cy - hh / 2), Image.BICUBIC), np.float32) * Z['pie'] * Z['tec'] * sv(0, .45, t)
    gx, gy = rg.integers(0, 200, 2); n = Z['G'][gy:gy + H, gx:gx + W, None]; a = a + n * (2.6 + a.mean(2, keepdims=True) * .055)
    o = Image.new('RGB', (W, H)); d = ImageDraw.Draw(o); on = sv(.1, .5, t)
    if int(t * 1.25 * 2) % 2 == 0: d.ellipse((72, 142, 88, 158), fill=(216, 38, 28))
    d.text((103, 133), 'REC', font=MONO, fill=(170, 165, 155)); sg = int(np.interp(t, (0, 2.2, 4.9, 7.4, 11.9), (3, 12, 31, 58, 62.9))); d.text((1008, 133), f'03:{7 + sg // 60:02d}:{sg % 60:02d}', font=MONO, fill=(170, 165, 155), anchor='ra')
    onda(d, t)
    def dos(a1, b1, l1, l2, c2=HUESO):
        v = sv(a1, a1 + .18, t) * (1 - sv(b1 - .15, b1, t))
        if v > 0: texto(d, (70, 196), l1, F('serif', 96), HUESO, v); texto(d, (70, 290), l2, F('serif', 96), c2, v * (sv(a1 + .35, a1 + .5, t) if l2 == 'Nada.' else 1))
    dos(.45, 2.2, 'BizzCut encontró', '3 silencios.'); dos(2.25, 3.6, 'Silencio 1.', 'Nada.'); dos(4.95, 6.5, 'Silencio 2.', 'Nada.'); dos(7.45, 9.3, 'Silencio 3.', '')
    a = a + np.asarray(o, np.float32) * on; return np.clip(a, 0, 255).astype(np.uint8)
def cierre(t, rg):
    o = Image.new('RGB', (W, H)); d = ImageDraw.Draw(o); u = t - 11.9
    v1, v2, v3, v4 = sv(.35, .6, u), sv(.9, 1.15, u), sv(1.75, 2.0, u), sv(2.05, 2.3, u); p = .90 + .10 * np.sin(u * 3.4)
    f, fi = F('serif', 138), F('cursiva', 138); texto(d, (70, 620), 'En el último,', f, HUESO, v1); texto(d, (70, 756), 'alguien ', f, HUESO, v2); texto(d, (70 + d.textlength('alguien ', font=f), 756), 'respira.', fi, ROJO, v2 * p)
    g = F('serif', 62); texto(d, (72, 1010), 'BizzCut los corta. Por tu bien.', g, HUESO, v3 * .9)
    if v4 > 0:
        s = F('sans', 40); c = tuple(int(x * v4) for x in HUESO); d.text((72, 1168), 'Comenta', font=s, fill=c); x = 72 + d.textlength('Comenta ', font=s) + 8; wz = d.textlength('SILENCIO', font=s); d.rounded_rectangle((x, 1156, x + wz + 44, 1228), 16, fill=tuple(int(q * v4) for q in ROJO)); d.text((x + 22, 1168), 'SILENCIO', font=s, fill=c); d.text((x + wz + 62, 1168), 'y te lo envío', font=s, fill=c)
    a = np.asarray(o, np.float32); gx, gy = rg.integers(0, 200, 2); return np.clip(a + Z['G'][gy:gy + H, gx:gx + W, None] * 2.4, 0, 255).astype(np.uint8)
if __name__ == '__main__':
    if sys.argv[1] == 'hoja':
        prepara(); carga(); S = Image.new('RGB', (6 * 366, 2 * 648)); [S.paste(Image.fromarray(cuadro(int(t * 30))).resize((360, 640), 3), (k % 6 * 366, k // 6 * 648)) for k, t in enumerate((1.4, 3.1, 5.2, 6.1, 7.9, 9.0, 9.6, 10.5, 11.1, 11.6, 13.3, 15))]; S.save(sys.argv[2], quality=92)
    else:
        p = subprocess.Popen(['ffmpeg', '-v', 'error', '-y', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-s', f'{W}x{H}', '-r', '30', '-i', '-', '-i', T + 'audio.wav', '-vf', 'scale=out_color_matrix=bt709:out_range=tv,format=yuv420p', '-c:v', 'libx264', '-preset', 'slow', '-crf', '17', '-profile:v', 'high', '-level', '4.0', '-maxrate', '20M', '-bufsize', '25M', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-colorspace', 'bt709', '-color_range', 'tv', '-af', 'loudnorm=I=-16:TP=-1.5:LRA=20', '-ar', '48000', '-c:a', 'aac', '-b:a', '320k', '-shortest', '-movflags', '+faststart', sys.argv[2]], stdin=subprocess.PIPE)
        with Pool(4, carga) as P:
            for k, a in enumerate(P.imap(cuadro, range(NF), 2)):
                p.stdin.write(a.tobytes())
                if k % 45 == 0: print(f'{k * 100 // NF}%', flush=True)
        p.stdin.close(); print('listo', p.wait())
