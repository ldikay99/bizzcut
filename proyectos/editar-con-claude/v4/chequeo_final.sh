#!/bin/bash
# Comprobaciones finales del reel v4 (sin abrir reproductores).
set -e; cd "$(dirname "$0")"; V=../salida/editar_con_claude_v4.mp4; PY=/home/dikay/Documentos/bizzcut/motor/.venv/bin/python
echo "== formato"; ffprobe -v error -show_entries stream=codec_name,profile,level,pix_fmt,color_space,color_transfer,color_primaries,color_range,width,height,r_frame_rate,nb_frames -show_entries format=duration -of compact $V
echo "== sonoridad"; ffmpeg -nostats -i $V -af ebur128=peak=true -f null - 2>&1 | grep -A12 "Summary" | grep -E "I:|LRA:|Peak:"
echo "== negros / en blanco"; ffmpeg -v info -i $V -vf "blackdetect=d=0.03:pix_th=0.08" -an -f null - 2>&1 | grep -c black_start || true
nice $PY -I - $V <<'PY'
import subprocess, sys, numpy as np
V = sys.argv[1]
raw = subprocess.run(["ffmpeg", "-v", "error", "-i", V, "-vf", "scale=270:480", "-f", "rawvideo", "-pix_fmt", "gray", "-"], capture_output=True).stdout
F = np.frombuffer(raw, np.uint8).reshape(-1, 480, 270).astype(np.float32)
sd = F.reshape(len(F), -1).std(1); mu = F.reshape(len(F), -1).mean(1)
mal = [(i, round(float(mu[i]), 1), round(float(sd[i]), 1)) for i in range(len(F)) if sd[i] < 6 or mu[i] < 12 or mu[i] > 245]
print("cuadros:", len(F), "· planos/negros/blancos:", len(mal), mal[:10], "· desviación mínima", round(float(sd.min()), 1))
PY
echo "== hoja 2 fps"; ffmpeg -v error -y -i $V -vf "fps=2,scale=216:384,tile=9x5:padding=4:color=white" -frames:v 1 ../salida/editar_con_claude_v4_hoja_2fps.jpg && echo ../salida/editar_con_claude_v4_hoja_2fps.jpg
echo "== ojos cuadro a cuadro (render final)"; nice $PY -I ojos.py video $V tramos_final.json ../salida/editar_con_claude_v4.ojos.json 2>&1 | grep -v "WARN\|^W0\|^I0\|INFO" | tail -20
echo "== sonrisa CTA (render final)"; nice $PY -I sonrisa.py video $V 20.70 22.80 ../salida/editar_con_claude_v4.cta.json 2>&1 | grep "^n="
echo "== persona del fondo"; nice $PY -I fondo_final.py $V 2>&1 | grep -v "WARN\|^W0\|^I0"
echo "== cara pisada (control de componer)"; cat mudo.mp4.control.json
