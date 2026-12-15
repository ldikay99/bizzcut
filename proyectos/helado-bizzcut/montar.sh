#!/usr/bin/env bash
# montar.sh foto.png salida.jpg → una sola imagen de 1920×1080
set -e; cd "$(dirname "$0")"; t=$(mktemp -d)
google-chrome --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=1 --window-size=1920,1080 --default-background-color=00000000 --virtual-time-budget=3000 --allow-file-access-from-files --screenshot="$t/t.png" "file://$PWD/textos.html" 2>/dev/null
../../kit/estilos/objeto-render/.venv/bin/python - "$1" "$t/t.png" "$2" <<'P'
import sys; from PIL import Image
b = Image.open(sys.argv[1]).convert('RGB').resize((1920, 1080), Image.LANCZOS); c = Image.open(sys.argv[2]).convert('RGBA'); b.paste(c, (0, 0), c); b.save(sys.argv[3], quality=95, subsampling=0)
P
