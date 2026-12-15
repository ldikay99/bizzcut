#!/usr/bin/env bash
# Calcula el vaso en el servidor: en_legacy.sh salida.png escala muestras millones_de_rayos
set -e; cd "$(dirname "$0")"; rsync -a vaso.py rayos.py legacy-vps:render3d/kit/vaso/; n=vaso-$(date +%H%M%S).png
ssh legacy-vps ". ~/render3d/entorno.sh; cd \$R3D/kit/vaso; export KIT3D=\$R3D/kit/objeto-render RAYOS=$4; exec 9>\$R3D/candado; flock 9; exec nice -n 19 ionice -c3 \$R3D/venv/bin/python vaso.py \$R3D/salidas/$n $2 $3 --rayos" 2>&1 | grep -E ' s |Error|error|line' || true
rsync -a "legacy-vps:render3d/salidas/$n" "$1"
