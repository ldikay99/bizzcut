#!/bin/sh
# Shared by up.sh / down.sh / logs.sh / update.sh (sourced). Linux / macOS / WSL / a VPS.
set -eu
# REEL_CHECKOUT: run for another checkout (rollback.sh from a newer copy of the scripts, deploy-vps.sh)
ROOT=${REEL_CHECKOUT:-$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)}
GPU=0; TRAEFIK=0; ENV_FILE=""
REST=""
for a in "$@"; do
  case "$a" in
    --gpu) GPU=1 ;;
    --traefik) TRAEFIK=1 ;;
    --env-file=*) ENV_FILE=${a#--env-file=} ;;
    *) REST="$REST $a" ;;
  esac
done
[ -n "$ENV_FILE" ] || ENV_FILE="$ROOT/.env"

# docker compose with this checkout's files: compose_run <subcommand> [args...] (paths may contain spaces)
compose_run() {
  sub=$1; shift
  set -- "$sub" "$@"
  [ -f "$ENV_FILE" ] && set -- --env-file "$ENV_FILE" "$@"
  [ "$TRAEFIK" = 1 ] && set -- -f "$ROOT/docker-compose.traefik.yml" "$@"
  [ "$GPU" = 1 ] && set -- -f "$ROOT/docker-compose.gpu.yml" "$@"
  # REEL_COMPOSE_EXTRA in .env: more override files of this checkout, e.g. docker-compose.vps.yml (comma-separated)
  for x in $(env_value REEL_COMPOSE_EXTRA "" | tr ',;' '  '); do set -- -f "$ROOT/$x" "$@"; done
  docker compose --project-directory "$ROOT" -f "$ROOT/docker-compose.yml" "$@"
}

env_value() {  # env_value NAME DEFAULT
  v=""
  [ -f "$ENV_FILE" ] && v=$(sed -n "s/^[[:space:]]*$1[[:space:]]*=[[:space:]]*//p" "$ENV_FILE" | tail -n 1)
  [ -n "$v" ] && printf '%s' "$v" || printf '%s' "$2"
}

PROJECT=$(env_value REEL_PROJECT reel-studio)
if [ "$GPU" = 1 ]; then TAG=$(env_value REEL_IMAGE_TAG_GPU cuda); else TAG=$(env_value REEL_IMAGE_TAG latest); fi
IMAGE="reel-studio:$TAG"

wait_healthy() {  # wait_healthy [timeout s]
  limit=${1:-300}; t=0
  while [ "$t" -lt "$limit" ]; do
    id=$(compose_run ps -q reel-studio 2>/dev/null | head -n 1)
    if [ -n "$id" ]; then
      st=$(docker inspect --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}{{.State.Status}}{{end}}' "$id" 2>/dev/null || true)
      [ "$st" = healthy ] && { echo "$t"; return 0; }
      case "$st" in exited|dead) echo "the container stopped - see scripts/logs.sh" >&2; return 1 ;; esac
    fi
    sleep 2; t=$((t + 2))
  done
  echo "not healthy after ${limit}s - see scripts/logs.sh" >&2; return 1
}
