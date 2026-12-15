#!/usr/bin/env bash
# sacar.sh <carpeta_carrusel> <N>  → salida/01.jpg…  + avisos + hojas de a dos en el scratch
set -eu
C="$(cd "$1" && pwd)"; N="$2"; R=/home/dikay/Documentos/bizzcut; S=/tmp/claude-1000/s/963265026173/scratchpad/$(basename "$C")
args=(); for i in $(seq -w 1 "$N"); do args+=("$C/carrusel.html#$(printf %02d $((10#$i)))"); done
"$R/kit/herramientas/turno.sh" foto node "$R/kit/estilos/objeto-3d/rapido.mjs" --tam 1080x1350 --salida "$C/salida/" "${args[@]}" | tail -n 2
node "$(dirname "$0")/revisar.mjs" "$C/carrusel.html" "$N"
mkdir -p "$S"; i=1; while [ $i -le "$N" ]; do a=$(printf %02d $i); b=$(printf %02d $((i+1)));
 if [ -f "$C/salida/$b.jpg" ] && [ $((i+1)) -le "$N" ]; then ffmpeg -loglevel error -y -i "$C/salida/$a.jpg" -i "$C/salida/$b.jpg" -filter_complex "[0][1]hstack,scale=1568:-1" -q:v 3 "$S/$a-$b.jpg"; else ffmpeg -loglevel error -y -i "$C/salida/$a.jpg" -vf scale=784:-1 -q:v 3 "$S/$a.jpg"; fi; i=$((i+2)); done; ls "$S"
