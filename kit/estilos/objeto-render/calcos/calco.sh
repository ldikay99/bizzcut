#!/usr/bin/env bash
# HTML → PNG transparente para pegarlo como calcomanía: calco.sh archivo.html#opciones salida.png ancho alto [escala]
google-chrome --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=${5:-4} --window-size=$3,$4 --default-background-color=00000000 \
 --virtual-time-budget=3000 --allow-file-access-from-files --screenshot="$2" "file://$(realpath "${1%%#*}")#${1#*#}" 2>/dev/null
