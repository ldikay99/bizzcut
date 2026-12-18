# Oído: escuchar un reel como un diseñador de sonido

`oido.py` mide el audio de una referencia, separa la voz (o el coro de la música) de los efectos, nombra cada efecto, busca los más parecidos en las librerías y arma la mezcla al mismo nivel. Así se copia el diseño de sonido de un reel **sin adivinar**.

## Instalación (una vez)
```bash
python3 -m venv ~/.cache/bizzcut/oido
PIP_USER=0 ~/.cache/bizzcut/oido/bin/pip install --no-user --index-url https://download.pytorch.org/whl/cpu torch torchaudio
PIP_USER=0 ~/.cache/bizzcut/oido/bin/pip install --no-user demucs librosa soundfile scipy pillow
O=~/.cache/bizzcut/oido/bin/python
$O kit/oido/oido.py indexa      # huellas de las librerías (~11 600 sonidos, unos 40 min; se guarda en ~/.cache/bizzcut/oido/huellas.npz)
```
El entorno pesa unos 2 GB y vive fuera del repo. Demucs baja su modelo (80 MB) la primera vez.

## Flujo con una referencia
```bash
cd proyectos/<p>
$O ../../kit/oido/oido.py separa ref/original.mp4 oido/              # voz.wav (voz o coro), sin_voz.wav, bateria, bajo, otros
$O ../../kit/oido/oido.py escucha oido/sin_voz.wav --hoja oido/efectos.png --json oido/efectos.json
#   → cada efecto: tiempo, forma (golpe / golpe con cola / crece), qué es, banda, Hz, dB sobre el fondo, dBFS y duración
# escribe sonido/cues.json: un cue por golpe de IMAGEN (ver proyectos/ig-dg5c/sonido/cues.json)
$O ../../kit/oido/oido.py disena sonido/cues.json oido/sin_voz.wav sonido/receta.json
$O ../../kit/oido/oido.py mezcla sonido/receta.json salida/sfx.wav --dur 33.1
$O ../../kit/oido/oido.py compara salida/sfx.wav oido/sin_voz.wav --hoja salida/comparar_sonido.png
```

## Qué hace cada parte
- **escucha:** pasos de 10 ms. Los ataques salen del flujo espectral y las subidas lentas (risers, whooshes) de la envolvente. El piso es móvil: la música sube el fondo. Los ataques que caen dentro de un mismo sonido se **unen** (un impacto con capas es un solo efecto) y los golpes en rejilla regular se marcan como `ritmo (música)`.
- **qué es:** reglas de oficio, sin modelo. *Crece* ≥ 600 ms = riser o swell; crece corto con ruido = whoosh; brillo que baja = downlifter; ≥ 4 ataques en menos de 0,9 s = glitch; > 55 % de grave = impacto o golpe grave; < 90 ms agudo = click; < 160 ms = pop o tick; agudo largo = brillo o shimmer.
- **huella** (para comparar sonidos): timbre mel de ataque, cuerpo y cola, más forma de la envolvente, movimiento del brillo, duración y ruido. No necesita descargar modelos.
- **disena:** busca primero por **familia** en el nombre del archivo y su carpeta (las librerías nombran bien sus sonidos: `FAMILIAS` en el código) y, dentro de la familia, el de huella más parecida al trozo de la referencia. No repite sonidos.
- **mezcla:** el pico del sonido cae en el `t` del cue, al nivel (dBFS) medido en la referencia más el `db` del cue. Campos opcionales: `largo` (s), `mover_ms`, `pan` (−1..1), `quitar`, `usar` (fijar un archivo).
- **compara:** bandas (sub, grave, medio, agudo, aire), cresta, sonidos por segundo, acentos de la referencia sin pareja a ±80 ms y los dos espectrogramas uno sobre otro.

## Lo aprendido
- **Si la transcripción sale vacía, no hay voz:** lo que suena es música (a veces un coro suave) y diseño de sonido. No sigas transcribiendo.
- `sin_voz.wav` también trae la batería de la música. Por eso los cues salen de la **imagen** (cortes, títulos, clics, destellos, iconos) y la referencia solo da el carácter y el nivel de cada uno.
- Música armada pegando stems sin oírlos sonó «pésima y muy fuerte». Ante la duda, sin música; si va, bajita y comparada con `compara`.
- Las librerías del usuario (`/media/dikay/Archivos/Sounds`, `/media/dikay/Archivos/Samples & Pressets`) son licencias suyas: se usan en piezas, **nunca** van al repo. Lo que se vende sale del banco propio (`kit/sonidos/`).

Ejemplo completo: `proyectos/ig-dg5c/` (reel de ganchos).
