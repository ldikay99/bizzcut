"""Lámina del storyboard navideño de BizzCut."""
import os
from PIL import Image, ImageDraw, ImageFont
A = os.path.dirname(os.path.abspath(__file__)); V = A + '/../../que-hay-adentro/trabajo/f/archivo.ttf'
T = [('0,0 – 1,6', 'El regalo', 'La caja tiembla y se le escapa luz. El 24 cae de golpe en terciopelo.', 'Cascabel, viento suave y tres golpecitos en la caja'),
     ('1,6 – 3,2', 'Se abre', 'La tapa sale volando, explota la nieve y sube BizzCut congelado.', 'Cartón, estallido de nieve y campanas'),
     ('3,2 – 5,0', 'Edita en FRÍO', 'La nieve arma las letras, crecen los carámbanos y cae el gorro.', 'Hielo que cruje y copos que se compactan'),
     ('5,0 – 7,0', 'Publica en CALIENTE', 'El azul se vuelve rojo. Cae carbón de Navidad y se prende en fuego.', 'Golpes de piedra, llamarada y brasas'),
     ('7,0 – 8,8', 'Se enciende', 'Se derrite el hielo, prenden los bombillos uno a uno y edita solo.', 'Gotas, vapor, clics de bombillo y botones'),
     ('8,8 – 11,0', 'Querido Santa', 'La carta se escribe sola y salen los tres resultados.', 'Papel, marcador y tres toques de campanita'),
     ('11,0 – 12,8', 'El comentario', 'Se escribe FRÍO en hielo, un clic en Publicar y el hielo se quiebra.', 'Teclas, clic, hielo roto y fuego'),
     ('12,8 – 15,0', 'El cierre', 'Frase fija más de 2 segundos. La tapa vuelve a caer y el video repite.', 'Remate musical, cascabeles y tapa')]
def f(t, p): q = ImageFont.truetype(V, t); q.set_variation_by_axes([p] if len(q.get_variation_axes()) == 1 else [p, 100]); return q
cw, ch, m, tx = 675, 1200, 48, 262; X = m + 4 * (cw + m); Y = 200 + 2 * (ch + tx); i = Image.new('RGB', (X, Y), '#ffffff'); d = ImageDraw.Draw(i)
d.text((m, 56), 'BizzCut · Navidad', font=f(84, 800), fill='#141414'); d.text((X - m, 86), '15 segundos · vertical 9:16 · sonido realista', font=f(40, 500), fill='#555555', anchor='ra')
for k, (t, n, q, so) in enumerate(T):
    x, y = m + (k % 4) * (cw + m), 190 + (k // 4) * (ch + tx); i.paste(Image.open(f'{A}/trabajo/{k + 1}.png').convert('RGB').resize((cw, ch), 1), (x, y)); y += ch + 18
    d.text((x, y), f'{k + 1}. {n}', font=f(42, 800), fill='#141414'); d.text((x + cw, y + 6), t + ' s', font=f(32, 650), fill='#c5142a', anchor='ra'); y += 58
    for txt, fu, col in ((q, f(32, 450), '#333333'), ('Sonido: ' + so, f(28, 500), '#757575')):
        l = ''
        for p in txt.split() + [None]:
            if p is None or d.textlength((l + ' ' + p).strip(), font=fu) > cw: d.text((x, y), l, font=fu, fill=col); y += int(fu.size * 1.26); l = ''
            l = (l + ' ' + (p or '')).strip()
        y += 4
i.save(A + '/storyboard_navidad.jpg', quality=93, subsampling=0); print(i.size)
