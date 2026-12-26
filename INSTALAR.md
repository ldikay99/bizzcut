# Instalar

**¿Nunca abriste la terminal?** Sigue `docs/guia-equipo.md`, que va paso por paso y empieza por Mac.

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
5. **El motor** (`motor/`, ya viene dentro del repo):
   - corre su instalador (`setup_env.py`), que crea `motor/.venv` y descarga sus modelos; tarda la primera vez;
   - importa el estilo `st_caso-cliente-violeta`.

   Para saltarte este paso: `./instalar.sh --sin-motor`.
6. **El estilo cine-producto:** Blender como paquete de Python (unos 900 MB) y su banco de sonidos, que se baja y se construye en `~/.cache/bizzcut/banco`. En macOS va incluido (`--sin-cine` para saltarlo); en Linux se pide con `--con-cine`.

## Acceso al repo

Todo viene en el repo, motor incluido. La forma más fácil de clonar, con tu propia cuenta de GitHub:

```bash
brew install gh        # o https://cli.github.com
gh auth login
gh repo clone ldikay99/bizzcut
```

## Conectar el editor del motor con Claude Code

El editor del motor también se maneja desde Claude Code por MCP. Una vez instalado:

```bash
cd motor/server && pnpm start                                            # deja el servidor corriendo (http://127.0.0.1:5178)
claude mcp add --transport http reel-studio http://127.0.0.1:5178/mcp    # una sola vez
```

Desde entonces Claude tiene sus herramientas (`open_project`, `cut_silences`, `apply_style`, `export`…). Para lo que se hace por línea de comandos (`python -m studio …`), ver `docs/05-motor.md`.

## Windows

Sin WSL, desde PowerShell, en la carpeta del repo:

```powershell
powershell -ExecutionPolicy Bypass -File instalar.ps1            # todo
powershell -ExecutionPolicy Bypass -File instalar.ps1 -Revisar   # solo dice qué falta
```

Hace los mismos pasos que `instalar.sh` e instala con winget lo que falte. Opciones: `-SinMotor`, `-SinCine`. Diferencias con Linux y macOS:
- Python está en `.venv\Scripts\python.exe` (no en `.venv/bin/python`).
- Los guiones `.sh` del repo se corren desde Git Bash, que viene con Git. `turno.sh` no hace cola: un render a la vez.
- Algunos proyectos viejos traen escrita la ruta del computador donde se hicieron. `instalar.sh` la cambia; `instalar.ps1` no toca esos archivos.

También funciona con **WSL** (Ubuntu dentro de Windows), siguiendo la parte de Linux.

## Si algo falla

| Síntoma | Solución |
|---|---|
| `No encuentro Chrome` | Instala Google Chrome o indica la ruta: `CHROME="/ruta/a/chrome" node kit/herramientas/render.js …` |
| El render se queda quieto ("Sin avance en 90 s") | Prueba con `--cpu`, que dibuja sin GPU y es más lento pero seguro |
| Linux con tarjeta AMD vieja: imagen rota o cuelgues | `GPU_VULKAN=1 node kit/herramientas/render.js …` |
| `pip` dice "Can not perform a '--user' install" | `PIP_USER=0 .venv/bin/pip install -r kit/herramientas/requirements.txt` |
| Las tipografías salen distintas | El render espera a que carguen. Revisa que `kit/fuentes/` tenga los `.woff2` |
| «Blender» o los sonidos dicen que faltan | `node kit/estilos/cine-producto/cine.mjs instala blender` · `… instala sonido` |
| Windows: un programa de Python se queda quieto al empezar, sin gastar procesador | El servicio de Windows «Instrumental de administración» (WMI) está atascado: reinicia el computador |
| No carga GSAP | El render necesita internet: GSAP se carga de cdn.jsdelivr.net |
