#!/usr/bin/env bash
# Videos 06 a 10: agrega salida/video_con_musica.mp4 (efectos + música original de kit/sonidos/musica).
#   _comun/musica_b.sh 06_plano paso_a_paso
# La música entra 9 dB por debajo de su nivel (queda cerca de -23 LUFS), con salida de 1,2 s al final;
# los efectos mandan. Limitador con sobremuestreo para no pasar de -1 dBTP. No toca video.mp4.
set -eu
raiz="$(cd "$(dirname "$0")/../../../.." && pwd)"; d="$raiz/proyectos/lanzamiento/videos/$1"; cd "$raiz"
m="kit/sonidos/musica/$2/$2.wav"; s="$d/salida"
[ -e "$s/video_con_musica.mp4" ] && { mkdir -p /tmp/bizzcut-papelera; mv "$s/video_con_musica.mp4" "/tmp/bizzcut-papelera/$1_$(date +%H%M%S)_video_con_musica.mp4"; }
dur=$(ffprobe -v error -show_entries format=duration -of csv=p=0 "$s/video_sin_sonido.mp4")
ini=$(python3 -c "print(max(0,$dur-1.2))")
ffmpeg -v error -y -i "$s/video.mp4" -i "$m" -filter_complex \
 "[1:a]atrim=0:$dur,volume=-9dB,afade=t=in:d=0.15,afade=t=out:st=$ini:d=1.2[mu];[0:a][mu]amix=inputs=2:normalize=0,volume=${3:-0}dB,aresample=192000,alimiter=limit=${4:-0.76}:attack=5:release=60:level=disabled,aresample=48000[a]" \
 -map 0:v -map "[a]" -c:v copy -c:a aac -b:a 192k -t "$dur" "$s/video_con_musica.mp4"
echo "$1 · $2 · $(ffmpeg -hide_banner -nostats -i "$s/video_con_musica.mp4" -af ebur128=peak=true -f null - 2>&1 | grep -E '^ +I:|Peak:' | tail -2 | tr -s ' ' | tr '\n' ' ') · $(ffprobe -v error -select_streams v -show_entries stream=nb_frames -of csv=p=0 "$s/video_con_musica.mp4") fotogramas"
