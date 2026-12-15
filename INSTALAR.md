# Instalar

## Lo rápido (macOS o Linux)

```bash
gh repo clone ldikay99/bizzcut
cd bizzcut
./instalar.sh
```

`instalar.sh` se puede correr las veces que haga falta. Hace esto:

1. **Programas del sistema.** En macOS los instala con Homebrew (https://brew.sh); en Linux avisa si falta alguno:
   - **ffmpeg:** corta, une y codifica el video;
   - **Node.js 18 o más nuevo:** para el renderizador;
   - **Python 3.10 o más nuevo;**
   - **Google Chrome:** el renderizador lo usa sin ventana para dibujar cada fotograma;
   - **git.**
2. **Renderizador:** `npm install` en `kit/herramientas` (instala `puppeteer-core`).
3. **Entorno de Python** en `.venv/`:
   - **faster-whisper:** la transcripción con tiempos por palabra; la primera vez descarga el modelo, ~1,5 GB;
   - **Pillow:** las hojas de revisión.
4. **Prueba:** renderiza 3 fotos de la escena de ejemplo en `proyectos/fede/salida/prueba/hoja.jpg`.
5. **reel-studio:**
   - lo clona en `../reel-studio`, al lado de esta carpeta;
   - corre su instalador (`python3 setup_env.py`), que descarga sus modelos y tarda la primera vez;
   - importa el estilo `st_caso-cliente-violeta`.

   Para saltarte este paso: `./instalar.sh --sin-reel`.

## Acceso a los repos

Este repo es privado y personal. reel-studio se clona de la organización **Bizzgrowth**, así que necesitas acceso a ella; sin él, usa `./instalar.sh --sin-reel`: imágenes, promos, clases y tutoriales funcionan igual. La forma más fácil de clonar:

```bash
brew install gh        # o https://cli.github.com
gh auth login
gh repo clone ldikay99/bizzcut
```

## Conectar reel-studio con Claude Code

reel-studio se maneja desde Claude Code por MCP. Una vez instalado:

```bash
cd ../reel-studio/server && pnpm start                                   # deja el servidor corriendo (http://127.0.0.1:5178)
claude mcp add --transport http reel-studio http://127.0.0.1:5178/mcp    # una sola vez
```

Desde entonces Claude tiene las herramientas de reel-studio (`open_project`, `cut_silences`, `apply_style`, `export`…). Las instrucciones completas están en el README de reel-studio y en `docs/05-reel-studio.md`.

## Windows

Funciona con **WSL** (Ubuntu dentro de Windows): se instala WSL, se abre la terminal de Ubuntu y se sigue la parte de Linux. El renderizador también encuentra Chrome de Windows en su ruta de siempre.

## Si algo falla

| Síntoma | Solución |
|---|---|
| `No encuentro Chrome` | Instala Google Chrome o indica la ruta: `CHROME="/ruta/a/chrome" node kit/herramientas/render.js …` |
| El render se queda quieto ("Sin avance en 90 s") | Prueba con `--cpu`, que dibuja sin GPU y es más lento pero seguro |
| Linux con tarjeta AMD vieja: imagen rota o cuelgues | `GPU_VULKAN=1 node kit/herramientas/render.js …` |
| `pip` dice "Can not perform a '--user' install" | `PIP_USER=0 .venv/bin/pip install -r kit/herramientas/requirements.txt` |
| Las tipografías salen distintas | El render espera a que carguen. Revisa que `kit/fuentes/` tenga los `.woff2` |
| No carga GSAP | El render necesita internet: GSAP se carga de cdn.jsdelivr.net |
