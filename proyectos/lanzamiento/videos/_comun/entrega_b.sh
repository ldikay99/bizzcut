#!/usr/bin/env bash
# Videos 06 a 10: arma salida/ a partir de un render ya revisado.
#   _comun/entrega_b.sh 08_cara video_v1      (usa <carpeta>/trabajo/video_v1.mp4 y <carpeta>/fotosp/f001_0s.png)
# Si ya hay una entrega en salida/, la mueve antes a /tmp/bizzcut-papelera (nunca borra).
set -eu
raiz="$(cd "$(dirname "$0")/../../../.." && pwd)"; d="$raiz/proyectos/lanzamiento/videos/$1"; cd "$raiz"
mkdir -p /tmp/bizzcut-papelera "$d/salida"
for f in video.mp4 video_sin_sonido.mp4 portada.jpg; do [ -e "$d/salida/$f" ] && mv "$d/salida/$f" "/tmp/bizzcut-papelera/$1_$(date +%H%M%S)_$f"; done
cp "$d/trabajo/$2.mp4" "$d/salida/video_sin_sonido.mp4"
ffmpeg -v error -y -i "$d/fotosp/f001_0s.png" -q:v 2 -pix_fmt yuvj444p "$d/salida/portada.jpg"
echo "portada: $(ffprobe -v error -show_entries stream=width,height -of csv=p=0 "$d/salida/portada.jpg")"
challenge/kit/sonido/.venv/bin/python proyectos/lanzamiento/videos/_comun/sonar_b.py "$1" | tail -3
