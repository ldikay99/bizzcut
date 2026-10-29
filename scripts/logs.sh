#!/bin/sh
# Follow the server log:  scripts/logs.sh [--no-follow] [--tail=N]
. "$(dirname -- "$0")/reel-docker.sh"
TAIL=200; FOLLOW=-f
for a in $REST; do case "$a" in --no-follow) FOLLOW="" ;; --tail=*) TAIL=${a#*=} ;; esac; done
# shellcheck disable=SC2086
compose_run logs --tail "$TAIL" --timestamps $FOLLOW reel-studio
