#!/bin/sh
# Browser smoke test of the editor on a server (scripts/smoke-editor.mjs: headless Chrome on this machine opens a
# throwaway project, every library tab, and fails on a blank page, a script that did not load, an uncaught page error
# or a panel stuck loading). For a remote server it opens its own SSH tunnel to the server's port and closes it after.
#   scripts/smoke-editor.sh [--host=bidflow] [--dir=/opt/reel-studio/app]       a server reached over SSH
#   scripts/smoke-editor.sh --url=http://127.0.0.1:5178                        a server reachable from here
#   more options go to smoke-editor.mjs (--project=<id>, --keep, --open-limit=30, --tab-limit=10)
# Exit codes: 0 passed, 1 the editor is broken, 3 the test could not run (no node / Chrome, no tunnel).
set -eu
HOST=bidflow; DIR=/opt/reel-studio/app; URL=""; PASS=""
for a in "$@"; do
  case "$a" in
    --host=*) HOST=${a#--host=} ;;
    --dir=*) DIR=${a#--dir=} ;;
    --url=*) URL=${a#--url=} ;;
    *) PASS="$PASS $a" ;;
  esac
done
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
command -v node >/dev/null 2>&1 || { echo "NOT RUN editor smoke test: node (22+) not found" >&2; exit 3; }
TPID=""
cleanup() { [ -n "$TPID" ] && kill "$TPID" 2>/dev/null; TPID=""; }
trap cleanup EXIT INT TERM
if [ -z "$URL" ]; then
  port=$(ssh "$HOST" "sed -n 's/^REEL_PORT=//p' '$DIR/.env' | tail -n 1") || { echo "NOT RUN editor smoke test: ssh $HOST failed" >&2; exit 3; }
  port=${port:-5178}
  # the server's own token, when it has one (never printed)
  REEL_TOKEN=$(ssh "$HOST" "sed -n 's/^REEL_TOKEN=//p' '$DIR/.env' | tail -n 1" || true)
  export REEL_TOKEN
  lp=$(node -e "const s=require('net').createServer().listen(0,'127.0.0.1',()=>{console.log(s.address().port);s.close()})")
  ssh -N -o ExitOnForwardFailure=yes -o ServerAliveInterval=15 -L "127.0.0.1:$lp:127.0.0.1:$port" "$HOST" &
  TPID=$!
  URL="http://127.0.0.1:$lp"
  t=0
  until node -e "fetch('$URL/api/health').then((r)=>process.exit(r.ok?0:1),()=>process.exit(1))" 2>/dev/null; do
    t=$((t + 1))
    [ "$t" -ge 30 ] && { echo "NOT RUN editor smoke test: no tunnel to $HOST:$port" >&2; exit 3; }
    sleep 0.5
  done
fi
rc=0
# shellcheck disable=SC2086
node "$ROOT/scripts/smoke-editor.mjs" --base="$URL" $PASS || rc=$?
exit "$rc"
