"""Lámina del storyboard de 30 s: los 15 s nuevos (Copo) en grande y la parte aprobada en pequeño."""
import os, subprocess
from PIL import Image, ImageDraw, ImageFont
A = os.path.dirname(os.path.abspath(__file__)); V = A + '/../../que-hay-adentro/trabajo/f/archivo.ttf'; TR = A + '/trabajo'
T = [('0 – 2,5', 'Se graba', 'Copo se graba con el celular y se traba.', 'Viento suave, pitido de grabar, pasos en la nieve'),
     ('2,5 – 5', 'Editar es eterno', 'Cae la noche de golpe. La nieve lo tapa hasta la nariz.', 'Reloj, nieve que se acumula, hielo que cruje'),
     ('5 – 7', 'Solo pídelo', 'Escribe lo que quiere, como un mensaje.', 'Marcador sobre papel, cascabel'),
     ('7 – 10,5', 'Se edita solo', 'Los «eeeh» saltan y lo bueno se junta. El reloj baja de 2:40 a 0:30.', 'Tijera, clics de cinta, números que giran'),
     ('10,5 – 13', 'El resultado', 'El mismo video: sin pausas y con subtítulos.', 'Remate musical, globitos de texto'),
     ('13 – 15', 'Qué es', 'Cae el regalo con su etiqueta. La cámara se acerca a él y empieza tu parte.', 'Golpe de caja en la nieve, campanas')]
P = [(.4, 'ábrelo antes del 24'), (2.2, 'se abre'), (4.5, 'edita en frío'), (6.4, 'publica en caliente'), (8.5, 'se enciende'), (None, 'la carta cambia'), (12.27, 'el comentario'), (13.33, 'Comenta FRÍO')]
def f(t, p): q = ImageFont.truetype(V, t); q.set_variation_by_axes([p] if len(q.get_variation_axes()) == 1 else [p, 100]); return q
cw, ch, m, tx = 900, 1600, 56, 270; X = m + 3 * (cw + m); sw = (X - m * 2 - 7 * 24) // 8; sh = sw * 16 // 9; y2 = 190 + 2 * (ch + tx); Y = y2 + 130 + sh + 90
i = Image.new('RGB', (X, Y), '#ffffff'); d = ImageDraw.Draw(i)
d.text((m, 50), 'Copo graba su primer video', font=f(84, 800), fill='#141414'); d.text((X - m, 82), '15 s nuevos + 15 s aprobados', font=f(42, 500), fill='#555555', anchor='ra')
for k, (t, n, q, so) in enumerate(T):
    x, y = m + (k % 3) * (cw + m), 190 + (k // 3) * (ch + tx); i.paste(Image.open(f'{TR}/{k + 1}.jpg').convert('RGB').resize((cw, ch), 1), (x, y)); y += ch + 18
    d.text((x, y), f'{k + 1}. {n}', font=f(48, 800), fill='#141414'); d.text((x + cw, y + 8), t + ' s', font=f(36, 650), fill='#c5142a', anchor='ra'); y += 64
    for txt, fu, col in ((q, f(36, 450), '#333333'), ('Sonido: ' + so, f(30, 500), '#757575')):
        l = ''
        for p in txt.split() + [None]:
            if p is None or d.textlength((l + ' ' + p).strip(), font=fu) > cw: d.text((x, y), l, font=fu, fill=col); y += int(fu.size * 1.26); l = ''
            l = (l + ' ' + (p or '')).strip()
        y += 4
d.text((m, y2 + 20), 'Y sigue lo que ya aprobaste', font=f(58, 800), fill='#141414'); d.text((X - m, y2 + 40), '15 – 30 s · solo cambia la carta', font=f(38, 650), fill='#c5142a', anchor='ra')
for k, (t, n) in enumerate(P):
    if t is None: im = Image.open(TR + '/carta/6.jpg')
    else: subprocess.run(['ffmpeg', '-v', 'error', '-y', '-ss', str(t), '-i', A + '/../versiones/navidad_v2_aprobada/navidad.mp4', '-frames:v', '1', TR + f'/ap{k}.png'], check=True); im = Image.open(TR + f'/ap{k}.png')
    x, y = m + k * (sw + 24), y2 + 120; i.paste(im.convert('RGB').resize((sw, sh), 1), (x, y))
    if t is None: d.rectangle((x - 6, y - 6, x + sw + 5, y + sh + 5), outline='#c5142a', width=7)
    d.text((x, y + sh + 14), n, font=f(31, 600), fill='#c5142a' if t is None else '#333333')
i.save(A + '/../salida/storyboard_copo_30s.jpg', quality=92, subsampling=0); print(i.size)
