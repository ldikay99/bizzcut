---
name: montaje-soporte
description: Arma la versión con apoyos de una clase ya recortada del AI Challenge. Hace la copia "_soporte" del proyecto FilmCraft que recortó el usuario, crea apoyos sincronizados con lo que Dayanne dice de verdad, y la pasa a un recuadro en la esquina con cortes en los silencios. Úsala cuando el usuario diga que ya recortó las tomas de un día y pida "meter los apoyos", "la copia con soportes", "posicionar la cámara" o "editar la clase".
---

# Montaje con apoyos y cámara en esquina

Es el flujo que se aprobó en el Día 3 ("quedó perfecta"). El usuario recorta las tomas él mismo en `Dia_NN/Dia_NN.fcproj`. Ese archivo **nunca se toca**. Todo va en una copia `Dia_NN/dia_NN_soporte.fcproj`.

Herramientas: `kit/montaje/` (`transcribir.py`, `linea.py`, `ver.py`, `armar_soporte.py`, `revisar_destellos.py`). El ejemplo completo está en `proyectos/dia-03-skills-agentes/` (`plan_montaje.json`, `MAPA_V2.md`, `beats/`, `comun/comun3.py`).

## 1. Qué dijo de verdad (no el guion)
Dayanne improvisa: cambia ejemplos y nombres, e incluso inventa su propio proyecto en pantalla. Los apoyos salen de **lo que grabó**.
1. Busca los ids de los medios con `filmcraft-cli --project Dia_NN/Dia_NN.fcproj inspect project`. Cada toma es una cámara o una grabación de pantalla.
2. Transcribe cada toma:
   `../../reel-studio/.venv/bin/python kit/montaje/transcribir.py toma.mp4 toma.json …`
   Es la única venv con faster-whisper.
3. Pasa las transcripciones a tiempo de montaje:
   `python3 kit/montaje/linea.py Dia_NN/Dia_NN.fcproj tomas.json proyectos/dia-NN-slug/beats/linea.json`
   `tomas.json` es `{id_medio: transcripción}`.
4. Lee el día completo con `python3 kit/montaje/ver.py beats/linea.json A B`. El usuario lo oye bien; tú solo ves la transcripción. Si una palabra no cuadra, es error de whisper, no de ella.
5. Mira los fotogramas de sus tomas de pantalla. Si construyó algo (una web, una plataforma, una carpeta), los apoyos replican **ese** mundo: nombre, colores, archivos y clientes. Si el usuario consigue el proyecto real, se usan capturas reales.

## 2. Mapa de escenas (`MAPA_Vn.md`)
- **Escenas:** una por tramo de 15 a 80 s, con su ventana exacta `A–B` en segundos del montaje y sus beats en `beats/vN_NN.txt`.
  - Cubre todo lo que se entiende mejor viéndolo.
  - Donde se equivoca, se traba o la pantalla no se lee, el apoyo muestra **lo correcto**: el comando bien escrito, el nombre bien dicho.
  - Nunca escribas su frase literal en pantalla (`no-ser-literal`).
- **Esquina de Dayanne:** se decide por escena, según dónde quede espacio libre en esa escena, y se anota en la cabecera de cada `.py`.
  - **Usa las cuatro esquinas** (`BR`, `BL`, `TR`, `TL`) y **alterna izquierda y derecha** a lo largo de la clase, como en las clases que montó el usuario.
  - Que no quede pegada a un solo lado: en el Día 4 estuvo siempre a la derecha y el usuario lo notó ("siempre las movía").
  - Al encargar cada escena, dile al animador qué esquina dejar libre. Reparte el contenido para que haya escenas con la izquierda libre y escenas con la derecha libre.
  - En las tomas de pantalla, su burbuja original se queda donde estaba.
  - Si el recuadro tapa algo clave (un total, un botón), la esquina cambia **dentro** de la escena con `tramos`, siempre en un silencio.
- **Saltos de lógica del corte** (algo que parece fuera de orden): un apoyo puente que conecte lo anterior con lo nuevo. Por ejemplo: el dashboard que se acaba de ver, y luego VS Code.

## 3. Escenas (agentes `animador`, máximo 3 a la vez y solo con permiso)
Cada animador recibe: la ventana A–B, los beats con tiempos, la línea del mapa, la esquina libre y los componentes compartidos del día (`comun/comunN.py`).

Exígele lo que ya falló una vez:
- **Composición grande:** títulos de 90 a 110 px, contenido que llene del 70 al 85 % del alto y nada amontonado arriba. Deja libre el recuadro de 468×350 + 32 de margen.
- **Tiempos de su voz:** cada cambio cae en la palabra que lo dice, en segundos relativos a A.
- **Clases CSS únicas por escena,** o con prefijo: una clase compartida que choca con una de la escena rompe el diseño. Revísalo en la foto.
- **Si se muestran prompts que no caben,** pon `nota_desc()` ("Prompts completos en la descripción") y escribe los prompts completos en `proyectos/dia-NN-slug/prompts_descripcion.md`.
- **Realismo:** pantallas que parezcan un computador de verdad (ver `kit/README.md`). Nada de cajas HTML genéricas.

Revisa con `./fotos.sh`, renderiza tú, de a una escena, con `bash ./render.sh NOMBRE`. Usa **un solo proceso** con doble captura: con 2 o más procesos, Chrome dejaba franjas de mosaicos corridos y la GPU ruido suelto y verifica: nivel 40, BT.709, fotogramas exactos y 0 reinicios de GPU en journalctl. Después pasa:
`python3 kit/montaje/revisar_destellos.py salida/vN_*.mp4`
y mira cada aviso en una hoja de fotogramas por número.

Los apoyos van a `Dia_NN/apoyos_vN/`. Nunca pises los anteriores sin preguntar.

## 4. Armar la copia
`plan_montaje.json` lleva lo que cambia de un día a otro, y nada más:
- **`camaras`:** el centro horizontal de Dayanne en px para cada cámara. Mídelo en un fotograma.
- **`pantallas`:** la burbuja de su cámara incrustada en cada toma de pantalla (x0, y0, x1, y1).
- **`apoyos`:** cada uno con `mp4`, `a`, `b`, `esq` o `tramos`, y `a_fijo`/`b_fijo` cuando dos apoyos se tocan.

Ejecuta: `python3 kit/montaje/armar_soporte.py proyectos/dia-NN-slug/plan_montaje.json`. Si la copia ya existe, pregunta antes de usar `--pisar`. El script:
1. copia el corte e importa los mp4;
2. parte la cámara y su audio en los silencios más cercanos (±0,6 s);
3. pone el recuadro: escala **50 exacta**, recorte redondeado y sombra;
4. pone los apoyos en V1;
5. si un apoyo queda corto, **congela su último fotograma con `frame_hold` nativo**. Nunca con velocidades lentas: daban destellos al reproducir;
6. verifica que no haya recuadros sin apoyo debajo, ni apoyos tapados por la cámara a pantalla completa, ni audio desenlazado.

Revisa con `filmcraft-cli --project COPIA render --seconds S --out f.png --scale 0.25` en cada cambio de esquina y en cada final de apoyo. Para tramos largos: `filmcraft-cli --project COPIA export x.mp4 --start A --end B --scale 0.25 --no-audio` y luego `revisar_destellos.py`.

## Reglas que no se negocian
- **Cortes directos:** el recuadro no se anima, cambia en un corte y siempre en un silencio.
- **Día entregado:** si se vuelve a renderizar un día ya entregado, congela su kit en `proyectos/dia-NN/kit_congelado/` (base.css y motor.js). Así los cambios del kit no le mueven el aspecto.
- **Escala:** nunca entre 33 y 50 %. FilmCraft remuestrea dos veces y desenfoca.
- **Vínculo:** video y audio enlazados comparten el mismo `link`. Al partir uno, se parten los dos con un `link` nuevo.
- **Privacidad:** cero datos personales del usuario en pantalla y nunca mencionar a Jonathan.
- **Al entregar:**
  - las rutas completas;
  - qué es réplica y qué es real;
  - qué textos de las gráficas son ilustrativos;
  - que no lo viste de corrido, solo por fotogramas.
