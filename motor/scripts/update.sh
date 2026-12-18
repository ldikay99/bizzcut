#!/bin/sh
# Update with zero data loss: back up the state volume, optionally git pull, rebuild, restart; roll back to the
# previous image if the new one is not healthy.   scripts/update.sh [--pull] [--no-backup] [--gpu] [--traefik]
. "$(dirname -- "$0")/reel-docker.sh"
PULL=0; BACKUP=1
for a in $REST; do case "$a" in --pull) PULL=1 ;; --no-backup) BACKUP=0 ;; esac; done
[ "$PULL" = 1 ] && git -C "$ROOT" pull --ff-only
if [ "$BACKUP" = 1 ]; then
  mkdir -p "$ROOT/backups"; name="state-$(date +%Y%m%d-%H%M%S).tgz"
  tool=$IMAGE; docker image inspect "$IMAGE" >/dev/null 2>&1 || tool=python:3.13-slim-trixie
  docker run --rm --user 0 --entrypoint sh -v "${PROJECT}_state:/state:ro" -v "$ROOT/backups:/backup" "$tool" \
    -c "tar czf /backup/$name -C /state --exclude=./fx-thumbs --exclude=./preview-fonts ."
  echo "state backed up to backups/$name"
fi
had=0; docker image inspect "$IMAGE" >/dev/null 2>&1 && { had=1; docker tag "$IMAGE" "reel-studio:previous-$TAG"; }
compose_run build --pull
compose_run up -d
if t=$(wait_healthy 300); then echo "updated, healthy after ${t}s"; exit 0; fi
[ "$had" = 1 ] || exit 1
echo "new image not healthy - rolling back" >&2
docker tag "reel-studio:previous-$TAG" "$IMAGE"
compose_run up -d --no-build --force-recreate
wait_healthy 300 >/dev/null; echo "rolled back; see scripts/logs.sh" >&2; exit 1
