#!/bin/sh
# The idea vault report (docs/CONTRACT.md "Idea vault"), as Markdown on stdout: on this machine, or on a server that
# runs Reel Studio in Docker (read-only: `reel vault report` inside the container reads the state volume).
#   scripts/vault-report.sh [--host=bidflow] [--dir=/opt/reel-studio/app] [--since=7d|30d|DATE] [--format=md|json]
#                           [--out=FILE]
set -eu
HOST=""; DIR=/opt/reel-studio/app; SINCE=7d; FORMAT=md; OUT=""
for a in "$@"; do
  case "$a" in
    --host=*) HOST=${a#--host=} ;;
    --dir=*) DIR=${a#--dir=} ;;
    --since=*) SINCE=${a#--since=} ;;
    --format=*) FORMAT=${a#--format=} ;;
    --out=*) OUT=${a#--out=} ;;
    *) echo "unknown option $a" >&2; exit 2 ;;
  esac
done
case "$SINCE" in *[!0-9A-Za-z:.-]*) echo "--since: a span like 7d or a date" >&2; exit 2 ;; esac
case "$FORMAT" in md|json) ;; *) echo "--format: md or json" >&2; exit 2 ;; esac

if [ -n "$HOST" ]; then
  # the container of that checkout's compose project (REEL_PROJECT in its .env, default reel-studio)
  run() {
    # shellcheck disable=SC2029
    ssh "$HOST" "cd '$DIR' && id=\$(docker compose ps -q reel-studio | head -n 1) && [ -n \"\$id\" ] && docker exec \"\$id\" node /app/server/dist/cli/index.js vault report --since '$SINCE' --format '$FORMAT'"
  }
else
  ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
  run() { node "$ROOT/server/bin/reel.js" vault report --since "$SINCE" --format "$FORMAT"; }
fi

if [ -n "$OUT" ]; then run > "$OUT"; echo "written to $OUT" >&2; else run; fi
