"""Hojas de revisión: así se revisa un video SIN reproducirlo (la IA mira imágenes, no video).

Uso (desde la raíz del repo, con el entorno activado):
    python kit/herramientas/revisar.py salida/final.mp4                       # hoja con un fotograma cada 2 s
    python kit/herramientas/revisar.py salida/final.mp4 --cada 1              # más denso
    python kit/herramientas/revisar.py salida/final.mp4 --uniones 24,37.1     # fotograma por fotograma alrededor de cada corte
    python kit/herramientas/revisar.py salida/final.mp4 --en 3.2,10.5 --grande # fotogramas sueltos a tamaño completo
    python kit/herramientas/revisar.py salida/final.mp4 --zonas               # + la interfaz de Reels/TikTok marcada en rojo

--zonas pinta en rojo lo que tapa la interfaz de las redes (arriba, abajo y la columna de botones a la derecha): ningún
subtítulo ni dato importante puede quedar ahí. Son las mismas medidas que CC.ZONA en kit/estilos/caso-cliente/caso.js.

Deja las imágenes junto al video, en <video>_revision/ (hoja.jpg, union_24.0.jpg, f_3.2.png…).
Cada miniatura lleva su tiempo escrito encima.
"""
import argparse
import io
import pathlib
import subprocess

# La consola de Windows no siempre es UTF-8: sin esto, una tilde o una flecha detiene el programa.
for _s in (__import__("sys").stdout, __import__("sys").stderr):
    if hasattr(_s, "reconfigure"):
        _s.reconfigure(encoding="utf-8", errors="replace")


from PIL import Image, ImageDraw, ImageFont


def fotograma(video, t, ancho, con_zonas=False):
    r = subprocess.run(["ffmpeg", "-nostdin", "-v", "error", "-ss", f"{t:.3f}", "-i", str(video), "-frames:v", "1",
                        "-vf", f"scale={ancho}:-2", "-f", "image2pipe", "-c:v", "png", "-"], capture_output=True)
    if not r.stdout:
        return None
    im = Image.open(io.BytesIO(r.stdout)).convert("RGB")
    return zonas(im) if con_zonas else im


def fuente(tam):
    for f in ["/System/Library/Fonts/Supplemental/Arial Bold.ttf", "/Library/Fonts/Arial Bold.ttf",
              "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf", "C:/Windows/Fonts/arialbd.ttf"]:
        if pathlib.Path(f).exists():
            return ImageFont.truetype(f, tam)
    return ImageFont.load_default()


ZONA = {"izq": 64, "der": 940, "arriba": 270, "abajo": 1500}   # igual que caso-cliente (reel medido); las piezas en HTML usan 1440: docs/06-piezas-html.md


def zonas(img):
    """Marca en rojo translúcido lo que tapa la interfaz de Reels/TikTok/Shorts."""
    k = img.width / 1080
    capa = Image.new("RGBA", img.size, (0, 0, 0, 0))
    d = ImageDraw.Draw(capa)
    rojo = (255, 40, 60, 90)
    d.rectangle((0, 0, img.width, ZONA["arriba"] * k), fill=rojo)
    d.rectangle((0, ZONA["abajo"] * k, img.width, img.height), fill=rojo)
    d.rectangle((ZONA["der"] * k, ZONA["arriba"] * k, img.width, ZONA["abajo"] * k), fill=rojo)
    d.rectangle((0, ZONA["arriba"] * k, ZONA["izq"] * k, ZONA["abajo"] * k), fill=rojo)
    return Image.alpha_composite(img.convert("RGBA"), capa).convert("RGB")


def rotular(img, texto):
    d = ImageDraw.Draw(img)
    f = fuente(max(14, img.width // 11))
    x0, y0, x1, y1 = d.textbbox((6, 4), texto, font=f)
    d.rectangle((x0 - 4, y0 - 3, x1 + 4, y1 + 3), fill=(0, 0, 0))
    d.text((6, 4), texto, fill=(255, 255, 255), font=f)
    return img


def hoja(imgs, cols, destino):
    imgs = [i for i in imgs if i]
    w, h = imgs[0].size
    filas = -(-len(imgs) // cols)
    out = Image.new("RGB", (cols * (w + 4), filas * (h + 4)), (25, 25, 25))
    for k, im in enumerate(imgs):
        out.paste(im, ((k % cols) * (w + 4), (k // cols) * (h + 4)))
    out.save(destino, quality=88)
    print(f"  → {destino}")


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("video")
    ap.add_argument("--cada", type=float, default=2.0)
    ap.add_argument("--uniones", help="tiempos de corte, separados por comas")
    ap.add_argument("--en", help="tiempos sueltos, separados por comas")
    ap.add_argument("--grande", action="store_true", help="con --en: a tamaño completo")
    ap.add_argument("--zonas", action="store_true", help="marca en rojo la interfaz de Reels/TikTok (zona no segura)")
    a = ap.parse_args()
    v = pathlib.Path(a.video)
    dest = v.with_name(v.stem + "_revision")
    dest.mkdir(exist_ok=True)
    dur = float(subprocess.run(["ffprobe", "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", str(v)],
                               capture_output=True, text=True, encoding="utf-8", errors="replace").stdout)
    if a.en:
        for t in [float(x) for x in a.en.split(",")]:
            im = fotograma(v, t, 1080 if a.grande else 540, a.zonas)
            if im:
                im.save(dest / f"f_{t}.png")
                print(f"  → {dest / f'f_{t}.png'}")
        return
    if a.uniones:
        for c in [float(x) for x in a.uniones.split(",")]:
            ts = [c + k / 30 for k in range(-6, 12)]   # de 0,2 s antes a 0,4 s después, cuadro por cuadro
            hoja([rotular(i, f"{t:.2f}") for t in ts if (i := fotograma(v, t, 180, a.zonas))], 9, dest / f"union_{c}.jpg")
        return
    ts, t = [], 0.0
    while t < dur - 0.05:
        ts.append(t)
        t += a.cada
    hoja([rotular(i, f"{t:.1f}s") for t in ts if (i := fotograma(v, t, 240, a.zonas))], 8, dest / ("hoja_zonas.jpg" if a.zonas else "hoja.jpg"))


if __name__ == "__main__":
    main()
