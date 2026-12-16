#!/bin/bash
# hoja de revisión: ./hoja.sh (junta 1.jpg … 6.jpg en hoja.jpg)
cd "$(dirname "$0")/trabajo" && ffmpeg -v error -y -start_number 1 -i %d.jpg -vf "scale=640:-1,tile=3x2:padding=12" -frames:v 1 -q:v 3 hoja.jpg
