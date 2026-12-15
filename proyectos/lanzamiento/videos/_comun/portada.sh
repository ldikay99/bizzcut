#!/usr/bin/env bash
# Videos 01 a 05: saca salida/portada.jpg (1080x1920) de video.html en modo portada.
# Cada video.html define su portada al final: si window.__PORTADA existe, deja la escena compuesta como foto de publicación.
#   _comun/portada.sh 01_tiempo
set -eu
raiz="$(cd "$(dirname "$0")/../../../.." && pwd)"; rel="proyectos/lanzamiento/videos/$1"; d="$raiz/$rel"
cd "$raiz"
sed '0,/<script/s//<script>window.__PORTADA = 1;<\/script>\n<script/' "$d/video.html" > "$d/_portada.html"
tmp="$(mktemp -d)"
kit/herramientas/turno.sh foto node kit/herramientas/render.js "$rel" _portada.html - --cpu --fotos 0 --carpeta "$tmp" > /dev/null
ffmpeg -v error -y -i "$tmp"/f001_0s.png -q:v 2 -pix_fmt yuvj444p "$d/salida/portada.jpg"
mkdir -p /tmp/bizzcut-papelera && mv "$d/_portada.html" "/tmp/bizzcut-papelera/_portada_$1_$$.html"
ffprobe -v error -show_entries stream=width,height -of csv=p=0 "$d/salida/portada.jpg"
