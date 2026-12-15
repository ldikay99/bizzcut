#!/usr/bin/env bash
# Renderiza por la cola los videos de ejemplo de los siete estilos que aún no estén en salida/.
# Pide UN solo turno y hace en él todos los que falten (unos 45 s cada uno), para no volver a la fila siete veces.
# Uso: proyectos/lanzamiento/expansion/render_ejemplos.sh   (desde cualquier sitio; registro en render_ejemplos.log)
cd "$(dirname "$0")/../../.." || exit 1
S=proyectos/lanzamiento/expansion/salida; mkdir -p "$S"
echo "=== $(date +%H:%M:%S) esperando turno ==="
kit/herramientas/turno.sh video bash -c '
  for e in editorial-suizo papel-recortado cuaderno-marcador datos-historia semitono-retro interfaz-ampliada isometrico; do
    echo "=== $e · $(date +%H:%M:%S) ==="
    if [ -f '"$S"'/$e.mp4 ]; then echo "ya existe"; else node kit/herramientas/render.js kit/estilos/$e ejemplo_video.html '"$S"'/$e.mp4 --cpu --workers 1; fi
  done'
echo "=== COLA TERMINADA · $(date +%H:%M:%S) ==="
