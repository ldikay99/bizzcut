#!/usr/bin/env bash
# Rehace el tutorial con la voz definitiva (un solo audio continuo):
#   voz/web/audio_arm.mpeg + voz/web/transcripcion_whisper.json (si el audio es más nuevo que la transcripción, se vuelve a transcribir)
#   → corta en escenas por los silencios entre bloques → re-sincroniza → renderiza lo que cambió (bajo el lock) → mezcla y entrega.
set -euo pipefail
cd "$(dirname "$0")"
A=voz/web/audio_arm.mpeg; J=voz/web/transcripcion_whisper.json
if [ ! -f "$J" ] || [ "$A" -nt "$J" ]; then
  /home/dikay/Documentos/bizzcut/motor/.venv/bin/python /home/dikay/Documentos/bizzcut/challenge/kit/montaje/transcribir.py "$A" "$J"
fi
python3 herramientas/tiempos_final.py
video/render.sh
python3 herramientas/final.py
