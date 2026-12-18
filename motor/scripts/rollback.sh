#!/bin/sh
# Back to the image that ran before the last update (update.sh keeps it as reel-studio:previous-<tag>): re-tag it,
# recreate the container without building, wait for healthy. Media and volumes are not touched.
#   scripts/rollback.sh [--gpu] [--traefik] [--env-file=FILE]
# REEL_CHECKOUT=<dir> runs it for another checkout (deploy-vps.sh: the restored previous code folder).
. "$(dirname -- "$0")/reel-docker.sh"
docker image inspect "reel-studio:previous-$TAG" >/dev/null 2>&1 || { echo "no previous image (reel-studio:previous-$TAG)" >&2; exit 1; }
docker tag "reel-studio:previous-$TAG" "$IMAGE"
compose_run up -d --no-build --force-recreate
if t=$(wait_healthy 300); then echo "rolled back to the previous image, healthy after ${t}s"; else exit 1; fi
