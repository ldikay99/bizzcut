#!/usr/bin/env python3
"""Videos 06 a 10: genera los efectos de <carpeta>/sonido.json, los lleva a -17 LUFS (±1) con pico real <= -1 dBTP
y los une al video mudo. Uso (desde la raíz del repo, con el python de challenge/kit/sonido/.venv):
    _comun/sonar_b.py 06_plano [video_mudo.mp4]
Busca la ganancia previa al limitador que deja la mezcla en -17 LUFS; el limitador trabaja a 192 kHz (techo -1,9 dBFS) para que tampoco se pase el pico real entre muestras."""
import subprocess, sys, os, re, shutil
raiz = os.path.abspath(os.path.join(os.path.dirname(__file__), '../../../..')); d = os.path.join(raiz, 'proyectos/lanzamiento/videos', sys.argv[1])
mudo = sys.argv[2] if len(sys.argv) > 2 else os.path.join(d, 'salida/video_sin_sonido.mp4')
print(subprocess.run([sys.executable, 'kit/herramientas/sonido.py', os.path.join(d, 'sonido.json'), '--sin-prueba'], cwd=raiz, capture_output=True, text=True).stdout)
wav = os.path.join(d, 'trabajo/sfx.wav'); fin = os.path.join(d, 'trabajo/sfx_final.wav')
def mide(f):
    e = subprocess.run(['ffmpeg', '-nostats', '-i', f, '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True).stderr
    r = e[e.rfind('Summary:'):]; return float(re.search(r'I:\s+(-?[\d.]+)', r).group(1)), float(re.search(r'Peak:\s+(-?[\d.]+)', r).group(1)), float(re.search(r'LRA:\s+(-?[\d.]+)', r).group(1))
def hace(g, sal): subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-af', f'volume={g:.2f}dB,aresample=192000,alimiter=limit=0.76:attack=5:release=60:level=disabled,aresample=48000', '-ar', '48000', '-c:a', 'pcm_s24le', sal], check=True)
g = 8.0
for _ in range(8):
    hace(g, fin); i, p, lra = mide(fin)
    if abs(i + 17) < .25: break
    g += (-17 - i)
print(f'ganancia antes del limitador: +{g:.1f} dB · efectos {i:.1f} LUFS · pico real {p:.1f} dBTP · LRA {lra:.1f}')
sal = os.path.join(d, 'salida/video.mp4')
subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', mudo, '-i', fin, '-map', '0:v', '-map', '1:a', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '192k', '-ar', '48000', '-shortest', '-movflags', '+faststart', sal], check=True)
i, p, lra = mide(sal); print(f'salida/video.mp4 (AAC): {i:.1f} LUFS · pico real {p:.1f} dBTP · LRA {lra:.1f}')
print(subprocess.run(['ffprobe', '-v', 'error', '-show_entries', 'stream=codec_name,profile,level,pix_fmt,width,height,r_frame_rate,nb_frames,color_space,color_transfer,color_primaries,sample_rate,channels:format=duration', '-of', 'default=nw=1', sal], capture_output=True, text=True).stdout.replace('\n', ' '))
