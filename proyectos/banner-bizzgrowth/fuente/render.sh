#!/bin/bash
# Uso: render.sh salida.png  (3000x1000, proporción 3:1)
cd "$(dirname "$0")" && nice -n 15 google-chrome --headless=new --no-sandbox --hide-scrollbars --allow-file-access-from-files --force-device-scale-factor=1 --window-size=3000,1000 --virtual-time-budget=3000 --screenshot="$1" "file://$PWD/banner.html" 2>/dev/null
