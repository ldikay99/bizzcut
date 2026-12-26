"""¿La mezcla suena a estática? Mide lo que queda entre 4 y 16 kHz entre golpe y golpe, donde el oído nota el siseo.
  python piso.py <video o audio> [desde-hasta]
Un fondo de aire, viento o neón, o un whoosh pegado al siguiente, sube ese piso y suena a radio mal sintonizada. Entre golpes tiene que haber silencio."""
import subprocess, sys
import sin_wmi
import numpy as np
from scipy.signal import butter, sosfilt
SR, VENTANA, BIEN, MAL = 48000, .05, -62, -46      # medido: la mezcla que gustó daba −73 y la rechazada por «estática», −41


def bandas(y):
    """→ nivel en dB de 4 a 16 kHz, en ventanas de 50 ms."""
    z = sosfilt(butter(4, [4000, 16000], "band", fs=SR, output="sos"), y, axis=0); n = int(VENTANA*SR); k = len(z)//n
    return 10*np.log10(np.maximum((z[:k*n].reshape(k, n, -1)**2).mean((1, 2)), 1e-12))


def piso(y):
    """→ (piso, tramos): el piso es el nivel del cuarto más callado de la pieza; tramos = dónde pasa 1,5 s seguidos sin bajar de MAL."""
    b = bandas(y); alto = b > MAL; tr, i = [], 0
    while i < len(alto):
        j = i
        while j < len(alto) and alto[j]: j += 1
        if (j-i)*VENTANA >= 1.5: tr.append((i*VENTANA, j*VENTANA, float(np.percentile(b[i:j], 20))))
        i = j+1
    return float(np.percentile(b, 25)), tr


def aviso(y):
    p, tr = piso(y); t = [f"siseo seguido de {a:.1f} a {b:.1f} s ({n:.0f} dB): quita el fondo o acorta el aire" for a, b, n in tr]
    if p > BIEN: t.append(f"el piso agudo entre golpes está en {p:.0f} dB y no debe pasar de {BIEN}: suena a estática. Quita aire y fondos")
    return p, t


if __name__ == "__main__":
    sys.stdout.reconfigure(encoding="utf-8")
    if len(sys.argv) < 2: raise SystemExit(__doc__)
    r = subprocess.run(["ffmpeg", "-v", "error", "-i", sys.argv[1], "-vn", "-ac", "2", "-ar", str(SR), "-f", "f32le", "-"], stdout=subprocess.PIPE); y = np.frombuffer(r.stdout, "float32").reshape(-1, 2)
    if not len(y): raise SystemExit("Ese archivo no tiene sonido")
    if len(sys.argv) > 2: a, b = map(float, sys.argv[2].split("-")); y = y[int(a*SR):int(b*SR)]
    p, t = aviso(y); print(f"Piso de 4 a 16 kHz entre golpes: {p:.0f} dB (bien: {BIEN} o menos)"); print("\n".join("  ⚠ "+x for x in t) or "  ✓ Entre golpe y golpe hay silencio")
