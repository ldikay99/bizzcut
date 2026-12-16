#!/bin/bash
# fotos de control: ./fotos.sh "0,1.5,3" carpeta
cd "$(dirname "$0")/../../.." && ESPERA=300 node kit/herramientas/render.js proyectos/estaciones-bizzcut copo/video_copo.html - --cpu --fotos "$1" --carpeta "$2"
