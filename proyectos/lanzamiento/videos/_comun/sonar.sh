#!/usr/bin/env bash
# Videos 01 a 05: genera los efectos de <carpeta>/sonido.json, los une al video mudo y mide el resultado.
#   _comun/sonar.sh 01_tiempo
# Mezcla final como la de IDEA: compresión suave + limitador, llevada a -17 LUFS (±1) con pico real de -1 dBTP como máximo.
# Los efectos sueltos quedan muy bajos si solo se normaliza el pico; por eso se ajusta la ganancia midiendo hasta llegar.
set -eu
raiz="$(cd "$(dirname "$0")/../../../.." && pwd)"; d="$raiz/proyectos/lanzamiento/videos/$1"
cd "$raiz"
challenge/kit/sonido/.venv/bin/python kit/herramientas/sonido.py "$d/sonido.json" --sin-prueba
python3 - "$d" <<'PY'
import subprocess, sys, re
d = sys.argv[1]; g = 10.0
def medir(f):
    e = subprocess.run(['ffmpeg', '-nostats', '-i', f, '-af', 'ebur128=peak=true', '-f', 'null', '-'], capture_output=True, text=True).stderr
    fin = e[e.rindex('Summary:'):]
    return float(re.search(r'I:\s+(-?[\d.]+) LUFS', fin).group(1)), float(re.search(r'Peak:\s+(-?[\d.]+) dBFS', fin).group(1))
lim = -2.0
for k in range(12):
    cadena = f'acompressor=threshold=-26dB:ratio=3:attack=4:release=140:knee=6,volume={g:.2f}dB,aresample=192000,alimiter=limit={10 ** (lim / 20):.4f}:attack=2:release=90:level=disabled,aresample=48000'
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', d + '/sfx.wav', '-af', cadena, '-ar', '48000', d + '/mezcla.wav'], check=True)
    I, P = medir(d + '/mezcla.wav'); print(f'  pasada {k + 1}: ganancia {g:+.1f} dB, techo {lim:.1f} dB -> {I:.1f} LUFS, pico real {P:.1f} dBTP')
    if abs(I + 17) <= 0.3 and P <= -1.4: break
    if P > -1.4: lim -= (P + 1.4) + 0.1
    g += (-17 - I) * 1.15
PY
ffmpeg -v error -y -i "$d/salida/video_sin_sonido.mp4" -i "$d/mezcla.wav" -map 0:v -map 1:a -c:v copy -c:a aac -b:a 256k -ar 48000 -shortest -movflags +faststart "$d/salida/video.mp4"
echo "--- medidas de $1/salida/video.mp4"
ffprobe -v error -show_entries stream=codec_name,profile,level,pix_fmt,width,height,r_frame_rate,nb_frames,sample_rate,channels:format=duration -of default=nw=1 "$d/salida/video.mp4" | tr '\n' ' '; echo
ffmpeg -nostats -i "$d/salida/video.mp4" -af ebur128=peak=true -f null - 2>&1 | grep -E "^\s+(I|LRA|Peak):" | tr -s ' ' | tr '\n' ' '; echo
