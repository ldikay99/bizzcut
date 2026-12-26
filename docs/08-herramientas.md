# Herramientas: render, descargar y comprimir

Tres herramientas de `kit/herramientas/` que no dependen del estilo. Todas se corren desde la raíz del repo.

| Tengo | Quiero | Uso |
|---|---|---|
| Una pieza HTML | El video | `render.js` |
| Solo un enlace a un video de una red | El archivo, para trabajar con él | `descargar.py` |
| Un video que pesa demasiado | El mismo video, liviano | `comprimir.py` |

**Si llega solo un enlace** (YouTube, Instagram, Facebook, X, Threads, TikTok…), primero se baja con `descargar.py` y después se trabaja con el archivo. No se describe ni se copia un video a partir de su página.

**Si el video es generado y sin personas,** no uses `render.js`: `kit/estudio/` trae su propio exportador, que codifica dentro del navegador sin capturar cada cuadro y saca varios videos a la vez (`kit/estudio/LEEME.md`). `render.js` queda para las piezas HTML, las capas transparentes y las escenas que se montan sobre una persona.

## render.js

```bash
node kit/herramientas/render.js proyectos/<p> pieza.html proyectos/<p>/salida/pieza.mp4            # 30 fps
node kit/herramientas/render.js proyectos/<p> pieza.html proyectos/<p>/salida/pieza_60.mp4 --fps 60
GPU_VULKAN=1 node kit/herramientas/render.js …        # con la GPU (RX 560 por Vulkan)
node kit/herramientas/render.js … --cpu               # sin GPU
```

- `--fps 24|30|60` (30 por defecto). A 60 se piden 60 instantes reales a la línea de tiempo: no se duplican cuadros.
- **Nivel H.264:** el más bajo en el que caben tamaño y fps. 1080×1920 a 30 fps entra en 4.0; a 60 fps no (489 600 macrobloques por segundo contra 245 760), y sale en 4.2. La verificación final exige el nivel que toca, los fps, yuv420p, BT.709 y el número exacto de fotogramas.
- `--workers N`: cuántos Chrome dibujan a la vez. Por defecto, uno por cada dos núcleos (4 en este equipo), menos si falta memoria. Con `--workers 1` el resultado es el de un recorrido seguido de principio a fin.
- `--doble`: captura de control en todos los fotogramas (se repite hasta que dos seguidas salgan idénticas). Es lo que antes se hacía siempre. Úsalo si aparece un fotograma con ruido o piezas corridas.
- `--rapido` se sigue aceptando y ya no cambia nada: la captura simple es lo normal.
- Siguen igual: `--alfa`, `--fotos`/`--carpeta`, `--frames`, `--crf`, `--png`, `--sin-camara`, `--escenas`/`--destino`, `--portada`.
- El registro muestra porcentaje, fotogramas por segundo y tiempo restante (una línea cada 5 s si no es una terminal).

### Tiempos medidos
`proyectos/skydive-estilo/reel_final.html`, 1080×1920, 28,4 s. RX 560, 8 núcleos. La calidad es contra el render anterior, cuadro a cuadro con `ssim` y `psnr` de ffmpeg (a 60 fps, los cuadros pares contra los 852 del viejo). Dos renders del método anterior entre sí dan SSIM 0,9987 y PSNR mínimo 47 dB: ese es el piso.

| Caso | Antes | Ahora | SSIM medio / mínimo | PSNR medio / mínimo |
|---|---|---|---|---|
| GPU (`GPU_VULKAN=1`), 30 fps | 66,5 s | **24,7 s** | 0,9990 / 0,9974 | 54,8 / 46,6 dB |
| CPU (`--cpu`), 30 fps | 133,3 s | **33,3 s** | 0,9984 / 0,9951 | 50,7 / 39,2 dB |
| CPU, `--workers 1`, 30 fps | 247,7 s | **95,0 s** | 0,9986 / 0,9954 | 51,2 / 39,5 dB |
| GPU, `--workers 1`, 30 fps | sin medir | 63,2 s | | |
| GPU, `--doble`, 30 fps | 66,5 s | 40,1 s | 0,9990 / 0,9974 | 54,7 / 46,5 dB |
| GPU, 60 fps (1704 fotogramas) | no existía | **45,8 s** | 0,9985 / 0,9966 | 51,8 / 38,0 dB |
| CPU, 60 fps | no existía | **65,4 s** | 0,9982 / 0,9945 | 49,9 / 37,9 dB |

Los mínimos de 38 a 39 dB son fotogramas con desenfoque, donde cambia el motor que dibuja (ver «CPU» abajo); se miraron lado a lado y no hay diferencia visible. A 60 fps, en un tramo en movimiento, ningún par de cuadros seguidos salió repetido, y 88 de 90 cuadros pares son byte a byte iguales al cuadro de 30 fps del mismo instante.

Las medidas dependen de qué más esté corriendo: con otro proceso pesado a la vez, los mismos renders tardaron el doble.

### Qué cambió
- **Chrome dibuja sin esperar al refresco de pantalla** (`--disable-frame-rate-limit --disable-gpu-vsync`). Cada captura esperaba unos tres refrescos de una pantalla de 60 Hz que no existe: 85 ms por captura con la página vacía; ahora, unos 35.
- **Una captura por fotograma**, tras un `requestAnimationFrame`. La doble captura queda para el primer fotograma de cada bloque y para `--doble`.
- **Bloques de 16 fotogramas en una cola** que se reparten los Chrome, y **un solo ffmpeg** que codifica en orden. Antes cada proceso tenía su tramo fijo y su ffmpeg, y los tramos se unían al final. Nada pasa por disco.
- **`--cpu` compone con Skia por software** (`--disable-gpu`) en vez de emular una GPU con SwiftShader: el doble de rápido por captura. `CPU_SWIFTSHADER=1` vuelve a lo anterior.
- Se quitó el cálculo del foco por fotograma, que en este render no se guardaba en ningún sitio.

### Por qué una captura basta, y cuándo no
Se compararon las capturas una a una (`VOLCAR=dir` las guarda) contra una referencia de un proceso con doble captura:
- **Sin esperar nada tras el seek:** 1 de 852 capturas salió con un mosaico sin dibujar (cuadritos). Descartado.
- **Con un `requestAnimationFrame`:** en CPU, las 852 capturas son byte a byte idénticas a las de la doble captura. Con GPU, ninguna baja de 59 dB.
- **Con varios procesos**, unos 260 a 590 fotogramas difieren un poco (mínimo 44 dB) del recorrido seguido. No es el render: esta pieza cambia un par de píxeles en la mascota y el cursor según desde qué instante se llega. Pasaba igual con los tramos de antes.

Queda un riesgo: la prueba es sobre una pieza y unas 15 corridas. El fallo de los mosaicos corridos del Día 3 no se reprodujo, pero tampoco se puede descartar con otra pieza más pesada. Si aparece, `--doble --workers 1`.

### Probado y descartado
| Idea | Resultado | Por qué no |
|---|---|---|
| `HeadlessExperimental.beginFrame` | 47 ms por fotograma contra 65 | Solo existe en `chrome-headless-shell`, que no es el Chrome del sistema, y dibuja el texto distinto (32 a 40 dB contra lo aprobado) |
| PNG por la tubería | 38,5 s contra 27,9 | Más CPU en Chrome y en ffmpeg. Sigue en `--png` y en `--alfa` |
| Protocolo por tubería en vez de WebSocket | 42,0 s contra 27,9 | Más lento |
| `--run-all-compositor-stages-before-draw` | 75 s con 4 procesos | Deja la CPU al 99 % |
| Más procesos | 5 → 26,2 s; 6 en CPU → 47,2 s | Con 4 ya se usa el 80 % de la CPU; x264 necesita el resto |
| Presets más rápidos de x264 | `faster` ahorra 10 s de CPU de 175 | Poco, y baja la calidad |
| VAAPI (`h264_vaapi`) | No arranca | El ffmpeg de este equipo (`~/.local/bin`) aborta al cargar libva. No se pudo comparar calidad |
| Screencast y captura en crudo | Sin probar | El protocolo no entrega fotogramas crudos, y el screencast no dice a qué instante corresponde cada cuadro |

### El render del challenge
`challenge/kit/herramientas/render.js` es otra versión (reutiliza fotogramas quietos, `--audio`, `.foco.json`) y **no se tocó**. Solo con las banderas de refresco gana un 15 % (79 → 67 s en 300 fotogramas, SSIM 0,9999). El resto del cambio obliga a rehacer su reparto, y `--fps` rompería lo que asume 30 (editor, sonido). No compensa sin probarlo con las clases.

## descargar.py

```bash
python kit/herramientas/descargar.py https://www.instagram.com/p/XXXX/
python kit/herramientas/descargar.py <enlace> --carpeta proyectos/<p>/ref --max-alto 1080
python kit/herramientas/descargar.py <enlace> --cookies-from-browser firefox      # contenido privado
```

- Baja la mejor calidad con audio a `material/descargas/` (no va al repo). Con `--compatible` prefiere H.264 + AAC.
- Junto al video deja un `.json` (título, autor, usuario, duración, descripción, URL, fecha, tamaño) y, si el sitio los tiene, subtítulos `.srt` y su texto corrido `.txt`. Si no hay, se transcribe con `transcribir.py`.
- Usa el yt-dlp de la `.venv` (el del sistema es de 2024 y falla con Instagram). Se actualiza con `PIP_USER=0 .venv/bin/pip install -U "yt-dlp[default]"`.
- **Sesión:** `--cookies-from-browser <navegador>` lee la sesión abierta en ese navegador solo para esa descarga. No se guarda ninguna cookie. `--cookies archivo.txt` solo acepta archivos fuera del repo.
- YouTube a veces responde «confirma que no eres un bot» según la red: la herramienta reintenta sola con el reproductor incrustado. Si tampoco pasa, hace falta la sesión.
- Un video bajado ya está editado: es referencia, no base de un reel.

## comprimir.py

```bash
python kit/herramientas/comprimir.py video.mp4                    # busca la calidad sola (VMAF 95)
python kit/herramientas/comprimir.py video.mp4 --crf 22           # calidad fija, sin búsqueda
python kit/herramientas/comprimir.py video.mp4 --mb 16            # tamaño máximo, a dos pasadas
python kit/herramientas/comprimir.py video.mp4 --codec h265 --escala 720 --fps 24
```

- **Por defecto** prueba trozos del video y elige la compresión más fuerte que mantiene VMAF 95. La búsqueda tarda; `--crf N` la salta.
- **`--mb N`** calcula la tasa para no pasarse y repite una vez si se pasa. Avisa si la tasa es baja para el tamaño de imagen.
- Sale H.264 High, yuv420p, `+faststart`, con las etiquetas de color y la orientación del original. El audio va en AAC, o se copia si ya era AAC más liviano.
- Al terminar imprime tamaño antes y después, ahorro y VMAF contra el original (SSIM si ffmpeg no trae libvmaf).
- Nunca pisa nada: la salida es `<video>_liviano.mp4` y se niega si el nombre ya existe.

Medido con `proyectos/treinta-segundos/salida/video.mp4` (1080×1920, 30 s, 73,6 MB):

| Modo | Resultado | VMAF |
|---|---|---|
| Por defecto (eligió crf 24) | 17,2 MB, 76,6 % menos | 95,2 |
| `--mb 10` | 9,8 MB | 92,8 |
