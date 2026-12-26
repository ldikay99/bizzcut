#!/usr/bin/env bash
# Reparte el equipo cuando varios trabajan a la vez: un solo render de video y dos tandas de fotos como máximo.
#   turno.sh video node kit/herramientas/render.js … --workers 1
#   turno.sh foto  node kit/herramientas/render.js … --fotos 1,2 --carpeta dir
set -u
tipo="$1"; shift
command -v flock >/dev/null || exec nice -n 12 "$@"   # macOS y Windows no traen flock: corre directo, sin cola
if [[ "$tipo" == video ]]; then exec flock /tmp/bizzcut-rend.lock nice -n 15 ionice -c3 "$@"; fi
while true; do
  for k in 1 2; do
    exec 9>"/tmp/bizzcut-foto$k.lock"
    if flock -n 9; then nice -n 12 "$@"; exit $?; fi
  done
  sleep 2
done
