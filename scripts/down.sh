#!/bin/sh
# Stop Reel Studio. Volumes and the media folder are kept (--delete-data removes the volumes, after asking).
. "$(dirname -- "$0")/reel-docker.sh"
case " $REST " in
  *" --delete-data "*) printf 'Delete the state, models, music and cache volumes? (type yes) '; read -r ok
    [ "$ok" = yes ] && exec compose_run down -v ;;
esac
compose_run down
