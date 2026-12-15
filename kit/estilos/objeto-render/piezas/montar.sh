#!/usr/bin/env bash
# Foto 3D + textos → montar.sh nombre foto.png salida.jpg. Los textos están en textos.html: cambiarlos no pide repetir el render.
set -e; cd "$(dirname "$0")"; t=$(mktemp -d)
google-chrome --headless=new --disable-gpu --hide-scrollbars --force-device-scale-factor=2 --window-size=1080,1920 --default-background-color=00000000 --virtual-time-budget=3000 --allow-file-access-from-files --screenshot="$t/t.png" "file://$PWD/textos.html#$1" 2>/dev/null
../.venv/bin/python - "$2" "$t/t.png" "$3" <<'P'
import sys, random
from PIL import Image, ImageEnhance
f, t, o = sys.argv[1:]; b = Image.open(f).convert('RGB').resize((1080, 1920), Image.LANCZOS)
b = ImageEnhance.Contrast(b).enhance(1.05)
g = Image.effect_noise(b.size, 9).convert('RGB'); b = Image.blend(b, Image.composite(b, g, Image.new('L', b.size, 128)), .07)  # grano de foto
c = Image.open(t).convert('RGBA').resize((1080, 1920), Image.LANCZOS); b.paste(c, (0, 0), c); b.save(o, quality=95, subsampling=0)
P
