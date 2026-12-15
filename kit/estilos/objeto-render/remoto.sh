#!/usr/bin/env bash
# Calcula un render en el servidor y trae la imagen. La PC solo hace las calcomanías (necesitan Chrome).
#   ./remoto.sh probar.py <objeto> <salida.png> [ancho alto muestras] [solo]
#   ./remoto.sh piezas/escenas.py <nombre> <salida.png> [escala muestras]
# Otro servidor: RENDER_HOST=alias ./remoto.sh ...   Allá todo vive en ~/render3d. Nunca borra nada.
set -euo pipefail
[ $# -ge 3 ] || { sed -n '2,5p' "$0"; exit 1; }
case $1 in probar.py|piezas/escenas.py) ;; *) echo "Solo probar.py o piezas/escenas.py"; exit 1;; esac
K=$(cd "$(dirname "$0")" && pwd); H=${RENDER_HOST:-legacy-vps}; D=render3d/kit/objeto-render
guion=$1 nombre=$2 salida=$3; shift 3
[ -d "$(dirname "$salida")" ] || { echo "No existe la carpeta de $salida"; exit 1; }
T=$(date +%Y%m%d-%H%M%S)-$$; tmp=$(mktemp -d)
# Si cambia un HTML, un estilo o una fuente, cambia el sello y las calcomanías se rehacen.
SELLO=$(cd "$K" && cat calcos/*.html ../objeto-3d/*.css ../objeto-3d/*.js ../objeto-3d/fuentes/* | sha256sum | cut -c1-16); export SELLO

ssh "$H" 'test -f render3d/entorno.sh' || { echo "En $H falta ~/render3d (o no hay conexión)"; exit 1; }
rsync -a --exclude .venv --exclude __pycache__ --exclude calcos/calco.sh "$K/" "$H:$D/"
rsync -a "$K/calcos/calco_remoto.sh" "$H:$D/calcos/calco.sh"

# Ctrl+C aquí también detiene el render de allá (solo ese proceso).
parar() { trap - INT TERM HUP; echo "Deteniendo el render remoto..."; ssh "$H" "p=\$(cat render3d/trabajos/$T.pid 2>/dev/null) && grep -qs $T /proc/\$p/cmdline && kill \$p" || true; exit 130; }
trap parar INT TERM HUP

remoto() {  # el candado deja un solo render a la vez; el siguiente espera su turno
  ssh "$H" bash -s -- "$(printf '%q ' "$T" "$SELLO" "$guion" "$nombre" "$@")" <<'R'
. ~/render3d/entorno.sh; export TRABAJO=$1 SELLO=$2; g=$3 n=$4; shift 4
echo $$ > "$R3D/trabajos/$TRABAJO.pid"; exec 9>"$R3D/candado"
flock -n 9 || { echo "Hay otro render en curso; espero turno"; flock 9; }
cd "$R3D/kit/objeto-render"; exec nice -n 19 ionice -c3 "$R3D/venv/bin/python" "$g" "$n" "$R3D/salidas/$TRABAJO.png" "$@" </dev/null
R
}

for intento in 1 2 3 4 5 6 7 8; do
  if remoto "$@" > >(tee "$tmp/log" | grep --line-buffered -E 'espero turno| s$') 2>&1 & wait $!; then ok=1; break; fi
  # ¿Falló porque falta una calcomanía? Se hace aquí, se manda y se reintenta (tarda segundos: falla antes de calcular).
  falta=$(ssh "$H" "f=render3d/trabajos/$T.falta; [ -s \$f ] && cat \$f && mv \$f \$f.$intento" || true)
  [ -n "$falta" ] || break
  IFS=$'\t' read -r arch an al es <<< "$falta"
  k=$("$K/calcos/calco_remoto.sh" --clave "$arch" - "$an" "$al" "$es")
  echo "Calcomanía ${arch%%#*} ${an}x$al"
  "$K/calcos/calco.sh" "$K/calcos/$arch" "$tmp/$k.png" "$an" "$al" "$es"
  [ -s "$tmp/$k.png" ] || { echo "Chrome no generó la calcomanía"; exit 1; }
  rsync -a "$tmp/$k.png" "$H:render3d/calcos/"
done
[ "${ok:-}" ] || { sleep .5; echo "Falló el render remoto:"; tail -25 "$tmp/log"; exit 1; }
rsync -a "$H:render3d/salidas/$T.png" "$salida"; echo "$salida"
