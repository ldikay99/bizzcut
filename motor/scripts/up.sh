#!/bin/sh
# Build (when needed) and start Reel Studio; waits until healthy.
#   scripts/up.sh [--build] [--gpu] [--traefik] [--env-file=path] [--seed-models=dir] [--seed-music=dir]
. "$(dirname -- "$0")/reel-docker.sh"
BUILD=0; SEED_MODELS=""; SEED_MUSIC=""
for a in $REST; do
  case "$a" in --build) BUILD=1 ;; --seed-models=*) SEED_MODELS=${a#*=} ;; --seed-music=*) SEED_MUSIC=${a#*=} ;; esac
done
docker version >/dev/null 2>&1 || { echo "Docker is not running" >&2; exit 1; }
if [ ! -f "$ENV_FILE" ]; then cp "$ROOT/.env.example" "$ENV_FILE"; echo "created $ENV_FILE from .env.example - check REEL_MEDIA_DIR / REEL_PORT"; fi
start=$(date +%s)
if [ "$BUILD" = 1 ] || ! docker image inspect "$IMAGE" >/dev/null 2>&1; then
  compose_run build; echo "build: $(( $(date +%s) - start )) s"
fi
seed() {  # seed <volume> <target> <from>   (volume created with compose's labels so `up` adopts it)
  [ -n "$3" ] || return 0
  docker volume inspect "$1" >/dev/null 2>&1 || docker volume create --label "com.docker.compose.project=$PROJECT"     --label "com.docker.compose.volume=${1#"$PROJECT"_}" "$1" >/dev/null
  docker run --rm --entrypoint sh -v "$1:$2" -v "$3:/seed:ro" "$IMAGE" -c "cp -rn /seed/. $2/"
}
seed "${PROJECT}_models" /app/vendor/models "$SEED_MODELS"
seed "${PROJECT}_music" /app/library/music "$SEED_MUSIC"
compose_run up -d
t=$(wait_healthy 300)
if [ "$TRAEFIK" = 1 ]; then url="https://$(env_value REEL_DOMAIN '<REEL_DOMAIN>')"; else url="http://127.0.0.1:$(env_value REEL_PORT 5178)"; fi
echo "ready in ${t}s - editor: $url"
