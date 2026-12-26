#!/usr/bin/env bash
# Instala todo lo que necesita Bizzcut (macOS o Linux). Se puede correr las veces que quieras.
#   ./instalar.sh                 kit + motor (bizzcut/motor, ya viene en el repo)
#   ./instalar.sh --sin-motor     solo el kit
#   --con-cine / --sin-cine       Blender y sonidos del estilo cine-producto. En macOS se instalan solos; en Linux, si lo pides
# En Windows: instalar.ps1
set -euo pipefail
cd "$(dirname "$0")"
ok() { printf '  \033[32m✓\033[0m %s\n' "$1"; }
falta() { printf '  \033[31m✗\033[0m %s\n' "$1"; FALTA=1; }
FALTA=0
PY=python3

# Rutas: los scripts traen la ruta de la PC donde se crearon. Si el repo vive en otra carpeta, se ajustan aquí.
AQUI="$(pwd)"; ORIG="/home/dikay/Documentos/bizzcut"
if [[ "$AQUI" != "$ORIG" ]]; then
  git grep -lI "$ORIG" -- . ':!instalar.sh' | while read -r f; do perl -pi -e "s#\\Q$ORIG\\E#$AQUI#g" "$f"; done || true   # la segunda vez ya no queda ninguna y git grep devuelve 1
  echo "Rutas ajustadas a $AQUI"
fi

echo "1/5 · Programas del sistema"
if [[ "$(uname)" == "Darwin" ]]; then
  # recién instalado, Homebrew no está en el PATH hasta abrir otra terminal: se busca donde queda (chip Apple / Intel)
  if ! command -v brew >/dev/null; then for b in /opt/homebrew/bin/brew /usr/local/bin/brew; do if [[ -x "$b" ]]; then eval "$("$b" shellenv)"; break; fi; done; fi
  command -v brew >/dev/null || { echo "Instala Homebrew primero: https://brew.sh (los pasos están en docs/guia-equipo.md)"; exit 1; }
  for p in ffmpeg node python@3.12 git uv; do brew list "$p" >/dev/null 2>&1 || brew install "$p"; done
  [[ -d "/Applications/Google Chrome.app" ]] || brew install --cask google-chrome
  # el python3 que trae macOS es viejo y no sirve: se usa el de Homebrew
  PY="$(brew --prefix python@3.12)/bin/python3.12"
  if [[ -x .venv/bin/python ]] && ! .venv/bin/python -c 'import sys; sys.exit(sys.version_info < (3, 10))'; then
    mkdir -p "$HOME/.cache/bizzcut"; mv .venv "$HOME/.cache/bizzcut/venv_viejo_$(date +%Y%m%d%H%M%S)"; echo "  El entorno anterior era de un Python viejo: lo aparté en ~/.cache/bizzcut y hago uno nuevo"
  fi
else
  for p in ffmpeg node npm python3 git; do command -v "$p" >/dev/null || falta "$p (instálalo con: sudo apt install ffmpeg nodejs npm python3 python3-venv git)"; done
  command -v google-chrome >/dev/null || command -v chromium >/dev/null || falta "Google Chrome (https://www.google.com/chrome/)"
fi
[[ $FALTA == 0 ]] || exit 1
ok "ffmpeg $(ffmpeg -version | head -1 | cut -d' ' -f3) · node $(node -v) · $("$PY" --version)"

echo "2/5 · Renderizador (Node)"
(cd kit/herramientas && npm install --silent --no-fund --no-audit) && ok "puppeteer-core instalado"
(cd challenge/kit/herramientas && npm install --silent --no-fund --no-audit) && ok "renderizador del kit del challenge (challenge/kit) instalado"

echo "3/5 · Entorno de Python (.venv): transcripción, armado y revisión"
[[ -d .venv ]] || "$PY" -m venv .venv
PIP_USER=0 .venv/bin/pip install -q --upgrade pip
PIP_USER=0 .venv/bin/pip install -q -r kit/herramientas/requirements.txt && ok "faster-whisper y pillow instalados"

echo "4/5 · Prueba de render (3 fotos de la escena de ejemplo)"
node kit/herramientas/render.js proyectos/fede escena_bandeja.html - --fotos 2,9.5,11 --carpeta proyectos/fede/salida/prueba >/dev/null \
  && ok "render OK → proyectos/fede/salida/prueba/hoja.jpg" || falta "el render falló: corre a mano node kit/herramientas/render.js proyectos/fede escena_bandeja.html - --fotos 2 --carpeta /tmp/x"

echo "5/5 · motor (bizzcut/motor: recorte de persona, cuerpo, profundidad, objetos, cortes, sonido, editor y MCP)"
if [[ " $* " == *" --sin-motor "* ]]; then echo "  (omitido)"
else
  echo "  Instalando el motor (la primera vez descarga modelos; tarda)…"
  (cd motor && PIP_USER=0 PIP_CONFIG_FILE=/dev/null "$PY" setup_env.py) && ok "motor listo en $(pwd)/motor"
  ./kit/motor/importar_estilo.sh
fi

if [[ " $* " == *" --con-cine "* ]] || { [[ "$(uname)" == "Darwin" ]] && [[ " $* " != *" --sin-cine "* ]]; }; then
  echo "Extra · estilo cine-producto: Blender (unos 900 MB) y banco de sonidos (se bajan una sola vez)"
  if node kit/estilos/cine-producto/cine.mjs instala blender; then ok "Blender listo"; else falta "Blender no se instaló: repite node kit/estilos/cine-producto/cine.mjs instala blender"; fi
  if node kit/estilos/cine-producto/cine.mjs instala sonido; then ok "sonidos listos"; else falta "los sonidos no se instalaron: repite node kit/estilos/cine-producto/cine.mjs instala sonido"; fi
fi
echo
[[ $FALTA == 0 ]] && echo "Todo listo. Empieza por docs/01-flujo.md (o pídele a tu Claude: \"editemos un reel nuevo con el estilo caso-cliente\")."
