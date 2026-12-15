#!/usr/bin/env bash
# Entorno del render 3D: Blender oficial como paquete de Python (~900 MB). No toca el sistema.
set -e; cd "$(dirname "$0")"
command -v uv >/dev/null || { echo "Falta uv: https://docs.astral.sh/uv/"; exit 1; }
[ -d .venv ] || uv venv -q --python 3.11 .venv
uv pip install -q --python .venv/bin/python bpy==4.5.17 pillow && .venv/bin/python -c "import bpy; print('Blender', bpy.app.version_string, 'listo')"
