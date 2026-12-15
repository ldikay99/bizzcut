#!/usr/bin/env bash
# ./fotos.sh 03_preparar 1,4.5,9  → salida/fotos/03_preparar/hoja.jpg (revisión rápida, sin video)
set -euo pipefail
cd "$(dirname "$0")"
python3 "escenas/$1.py" >/dev/null
mkdir -p /tmp/bizzcut-papelera; [ -d "salida/fotos/$1" ] && mv "salida/fotos/$1" "/tmp/bizzcut-papelera/fotos_$1_$$_$(date +%s)"
nice -n 15 ionice -c3 flock /tmp/bizzcut-rend.lock node /home/dikay/Documentos/bizzcut/challenge/kit/herramientas/render.js . "$1.html" --fotos "$2" --carpeta "salida/fotos/$1"
