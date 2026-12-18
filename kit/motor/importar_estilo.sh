#!/usr/bin/env bash
# Copia el estilo medido "st_caso-cliente-violeta" a los estilos de reel-studio de esta máquina.
# Después aparece en list_styles y se aplica con apply_style (MCP, REST o el CLI `reel`).
set -euo pipefail
AQUI="$(cd "$(dirname "$0")" && pwd)"
ESTADO="${REEL_STATE_DIR:-$HOME/.reel-studio}"
# reel-studio guarda los estilos del dueño local en styles/<sha256("owner:owner")[:24]>
DEST="$ESTADO/styles/f4d6039ddba712ae823ba3c9"
mkdir -p "$DEST"
cp "$AQUI/st_caso-cliente-violeta.json" "$DEST/"
echo "  ✓ estilo st_caso-cliente-violeta importado en $DEST (reinicia el servidor de reel-studio si estaba abierto)"
