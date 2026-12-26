# Encajar la voz real en un video ya renderizado

Sirve para los videos cuyas escenas se animan sobre las palabras de `video/tiempos.json`
(campo `pal` de cada escena, que se consulta con `w("palabra")`). Se usó en los videos de producto
`producto-*` de diciembre de 2026.

1. Los audios van en una carpeta, uno por bloque: `01.mp3`, `02.mp3`… en el orden de las escenas.
2. Transcribe cada audio con sus tiempos por palabra:
   `python -I challenge/kit/montaje/transcribir.py a/01.mp3 <proyecto>/voz/real/01.json …`, desde la raíz del repo y con el Python de `.venv` (en Windows, `.venv\Scripts\python`)
3. Genera los tiempos nuevos: las palabras del guion con los tiempos reales y la duración de cada escena ajustada a la voz.
   `python -I alinear.py <proyecto>/video <carpeta_audios> 01,02,… tiempos_nuevos.json plan.json`
   Luego respalda `video/tiempos.json` y copia encima `tiempos_nuevos.json`.
4. `bash video/render.sh`: solo vuelve a renderizar las escenas que cambiaron, y reutiliza los fotogramas quietos.
5. Une las escenas y la voz, nivelada a −14 LUFS en AAC:
   `python3 montar.py <proyecto>/video plan.json salida/<video>.mp4`
