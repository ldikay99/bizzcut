#!/bin/sh
# Reel Studio container start: models / music on first start (volumes), the machine profile once, then the server.
#   REEL_FETCH_MODELS=0   do not download missing models (models.json)      default 1
#   REEL_FETCH_MUSIC=0    do not download the music library                default 1
#   REEL_HW_AT_START=0    do not measure the machine before the first start default 1 (about 20 s, once per hostname)
set -eu
PY="${REEL_PYTHON:-/opt/venv/bin/python}"
ROOT="${REEL_ROOT:-/app}"
STATE="${REEL_STATE_DIR:-$HOME/.reel-studio}"
say() { printf 'reel-studio: %s\n' "$*" >&2; }

# NVIDIA image: the CUDA / cuDNN libraries of the pip wheels (ONNX Runtime CUDA and faster-whisper share them)
if [ "${REEL_VARIANT:-cpu}" = cuda ]; then
  libs=$(find /opt/venv/lib -path '*/site-packages/nvidia/*/lib' -type d 2>/dev/null | tr '\n' ':')
  export LD_LIBRARY_PATH="${libs}${LD_LIBRARY_PATH:-}"
fi

mkdir -p "$STATE" "$HOME/.cache" 2>/dev/null || true
for d in "$STATE" "$ROOT/vendor/models" "$ROOT/library/music"; do
  [ -w "$d" ] || say "warning: $d is not writable by uid $(id -u) (fix the volume owner: docs/DOCKER.md)"
done
IFS_OLD=$IFS; IFS=';'
for r in ${MEDIA_ROOTS:-/media}; do
  [ -d "$r" ] || say "warning: media folder $r is missing (mount it: REEL_MEDIA_DIR in .env)"
  [ -d "$r" ] && [ ! -w "$r" ] && say "note: media folder $r is read-only - projects cannot be saved there"
done
IFS=$IFS_OLD

if [ "${REEL_FETCH_MODELS:-1}" != 0 ]; then
  # verified once per models.json (sha256 of ~200 MB costs a second or two): a stamp in the models volume
  stamp="$ROOT/vendor/models/.verified-$(sha256sum "$ROOT/models.json" | cut -c1-16)"
  if [ ! -f "$stamp" ]; then
    if "$PY" "$ROOT/tools/fetch_models.py" >&2; then rm -f "$ROOT"/vendor/models/.verified-*; touch "$stamp" 2>/dev/null || true
    else say "warning: some models could not be installed (offline?) - the engine falls back where it can"; fi
  fi
fi
if [ "${REEL_FETCH_MUSIC:-1}" != 0 ] && ! ls "$ROOT"/library/music/*/*.mp3 >/dev/null 2>&1; then
  say "downloading the music library (first start)"
  "$PY" "$ROOT/tools/fetch_music.py" >&2 || say "warning: music library not downloaded"
fi

host=$(hostname)
if [ "${REEL_HW_AT_START:-1}" != 0 ] && [ ! -f "$STATE/hw-$host.json" ] && [ ! -f "$HOME/.reel-studio/hw-$host.json" ]; then
  say "measuring this machine once (render workers, encoder, ONNX providers) - about 20 s"
  (cd "$ROOT" && "$PY" -m studio.hw >/dev/null 2>&1) || say "warning: machine profile not measured now (the engine measures it on the first job)"
fi

say "media: ${MEDIA_ROOTS:-/media}   state: $STATE   variant: ${REEL_VARIANT:-cpu}${REEL_PATH_MAP:+   path map: on}"
exec "$@"
