#!/usr/bin/env bash
# Vuelve a fabricar los paneles del README: ./generar.sh [panel...]
cd "$(dirname "$0")"; P=("$@"); [ $# = 0 ] && P=(muro imagenes reels promos producto clases tutoriales laboratorio estilos carruseles videos)
node ../../kit/estilos/objeto-3d/rapido.mjs --tam 1920x1000 --salida paneles/ "${P[@]/#/vitrina.html#}"
