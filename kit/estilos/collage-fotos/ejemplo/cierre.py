"""Ejemplo: un cierre con llamada a la acción. El cuchillo corta el silencio de una línea de tiempo.
  cierre.py foto 2.6   |   cierre.py video   |   cierre.py capa   (la capa es transparente, para ponerla sobre otro video).
Guarda en ./salida/: córrelo desde la carpeta de tu proyecto. Fotos de ejemplo: CC0 (rawpixel, StockSnap)."""
import os, sys
A = os.path.dirname(os.path.abspath(__file__)); sys.path.insert(0, os.path.dirname(A))
from collage import *
R = A + '/rec/'; SAL = os.getcwd() + '/salida/'; GOLPES = (.60, .93); Y = 900
@lru_cache(None)
def clip(n, an, al, col):
    """Un pedazo de línea de tiempo: foto real con su borde de color, como un clip."""
    i = np.zeros((al, an, 4), np.uint8); i[..., 3] = 255; i[..., :3] = color(col); m = 12
    if n: f = lee(f'{R}toma_{n}.jpg')[..., :3]; e = max((an - 2 * m) / f.shape[1], (al - 2 * m) / f.shape[0]); f = cv2.resize(f, None, fx=e, fy=e, interpolation=cv2.INTER_AREA); y, x = (f.shape[0] - al + 2 * m) // 2, (f.shape[1] - an + 2 * m) // 2; i[m:-m, m:-m, :3] = f[y:y + al - 2 * m, x:x + an - 2 * m]
    else: i[al // 2 - 3:al // 2 + 3, 26:-26, :3] = color('#8d867a'); r = np.random.default_rng(1); [cv2.line(i, (x, al // 2 - int(h)), (x, al // 2 + int(h)), (*map(int, color('#8d867a')), 255), 5) for x, h in zip(range(30, an - 25, 17), r.uniform(4, 15, 40))]; q = Image.fromarray(i); ImageDraw.Draw(q).text((an / 2, al * .30), 'silencio', font=ImageFont.truetype(f'{AQUI}/fuentes/caveat-brush.ttf', 62), fill=(90, 100, 110, 255), anchor='mm'); i = np.array(q)
    return i
def cuadro(t, fondo=True):
    h = Hoja(); fondo and h.rayos('#7a2cff', '#9a5cff', 540, Y, 14, .2 + .03 * t)
    cae_ = max(0, t - GOLPES[1]); u = sal((cae_ - .12) / .30); junta = 122 * u                              # se va el silencio y los clips se juntan
    for k, (n, x, col, s) in enumerate((('sandia', 215, '#25d0b6', 1), ('aguacate', 865, '#ff2f87', -1))):
        a, b, c = tiembla(t, 10 + k); g = (-2, 2)[k] * (1 - u) + (1, -1)[k] * 1.5 * np.sin(min(1, cae_ * 4) * np.pi); h.pega(clip(n, 400, 440, col), x + s * junta + a, Y + b, 400, g + c, 9, 20)
    if cae_ < .8: v = cae_ / .8; a, b, c = tiembla(t, 20); h.pega(clip(None, 250, 440, '#cfc7b8'), 540 + a + 60 * v, Y + b + (1500 * v * v - 160 * v if v else 0), 250, c + 55 * v, 9, 18 + 40 * v)
    for x, g in zip((415, 665), GOLPES): s_ = t - g; 0 <= s_ < .8 and h.gotas(x, Y, ('#cfc7b8', '#ffffff', '#8d867a'), s_, 22, int(x), (30, 110))
    for j, (x, g) in enumerate(zip((415, 665), GOLPES)):                                                    # el cuchillo: se alza, cae, se va
        s_ = t - g; y = {True: mezcla(-500, Y - 330, sal((s_ + .33) / .2)), False: Y + 300 - 1900 * entra((s_ - .10) / .28)}[s_ < 0]
        if -.33 <= s_ < .38: h.pega(R + 'cuchillo.png', x, y, 860, -90 + 35.4 + (4 if s_ < 0 else 0), 8, 34, ax=.995, ay=.99)
    q = t - 1.25; h.letras('UN BUEN', 330, 185, q, (NEGRO, BLANCO), 720); h.letras('CORTE', 535, 250, q - .30, (AMARILLO, ROSA, BLANCO), 900, s_=9); h.letras('LO CAMBIA TODO', 1215, 170, q - .62, (BLANCO, NEGRO, ROSA), 980, s_=12)
    z = cae(t, 2.45); z and h.tira('Comenta CORTE y te envío el link', 540, 1365, 80, -1.5 + z[1] * .3, '#ffd400', dist=z[2])
    z = cae(t, 2.65); z and h.tira('BizzCut · tu editor de video con IA', 540, 1500, 56, 1 - z[1] * .3, dist=z[2])
    for k, g in enumerate(GOLPES): h.sacude(t - g, .7) if 0 <= t - g < .2 else None
    return h
def capa(t): return cuadro(t, False)
if __name__ == '__main__':
    m = sys.argv[1]
    if m == 'foto':
        for v in sys.argv[2:]: imagen(cuadro(float(v)), f'{SAL}cierre_{v}.jpg')
    elif m == 'video': video(cuadro, 4.5, SAL + 'cierre.mp4', GOLPES, 3)
    else: video(capa, 4.5, SAL + 'capa.mov', GOLPES, 3)
