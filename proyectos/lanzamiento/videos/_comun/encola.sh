#!/usr/bin/env bash
# encola.sh <carpeta del video> <nombre de salida sin .mp4>: pone el render en la cola común y deja el registro en trabajo/
cd /home/dikay/Documentos/bizzcut; V=proyectos/lanzamiento/videos/$1; mkdir -p $V/trabajo
nohup kit/herramientas/turno.sh video node kit/herramientas/render.js $V video.html $V/trabajo/$2.mp4 --cpu --workers 1 > $V/trabajo/$2.log 2>&1 &
