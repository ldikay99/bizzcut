#!/bin/sh
# Deploy the committed HEAD of this checkout to a server that runs Reel Studio in Docker (the team VPS).
# The code goes to <dir>.new (git archive: tracked files only, nothing local), the server's own files (.env, compose
# overrides, backups/) are carried over, the folders are swapped (<dir> -> <dir>.prev) and the server runs
# scripts/update.sh: state backup, rebuild, wait for healthy, the previous image back if the new one is not healthy.
# If the update fails the previous code folder comes back too. Media, models, music and volumes are never touched.
# Then the editor is checked in a real browser (scripts/smoke-editor.sh: headless Chrome on this machine through an
# SSH tunnel opens a throwaway project and every library tab); a broken editor rolls back like a failed health check
# (previous image and code folder). --no-smoke skips the browser check (only the health / page header check runs).
#   scripts/deploy-vps.sh [--host=bidflow] [--dir=/opt/reel-studio/app] [--keep=FILE,...] [--allow-dirty] [--dry-run]
#                         [--no-smoke]
set -eu
HOST=bidflow; DIR=/opt/reel-studio/app; KEEP=".env docker-compose.vps.yml backups"; DIRTY=0; DRY=0; SMOKE=1
for a in "$@"; do
  case "$a" in
    --no-smoke) SMOKE=0 ;;
    --host=*) HOST=${a#--host=} ;;
    --dir=*) DIR=${a#--dir=} ;;
    --keep=*) KEEP="$KEEP $(printf '%s' "${a#--keep=}" | tr ',' ' ')" ;;
    --allow-dirty) DIRTY=1 ;;
    --dry-run) DRY=1 ;;
    *) echo "unknown option $a" >&2; exit 2 ;;
  esac
done
ROOT=$(CDPATH= cd -- "$(dirname -- "$0")/.." && pwd)
cd "$ROOT"
if [ "$DIRTY" = 0 ] && ! git diff --quiet HEAD --; then
  echo "uncommitted changes: only HEAD is deployed - commit first (or --allow-dirty to deploy HEAD anyway)" >&2; exit 1
fi
REV=$(git rev-parse --short HEAD)
echo "deploying $REV ($(git log -1 --format=%s | cut -c1-70)) to $HOST:$DIR"
ssh "$HOST" "test -f '$DIR/.env'" || { echo "$HOST:$DIR/.env not found (first install: see docs/DOCKER.md 'Moving to a VPS')" >&2; exit 1; }
# the app refuses every call through the proxy without its own token (docs/MULTITENANT.md, Phase 7): a server without
# one would deploy fine (the checks run through the tunnel) and then lock the team out of the editor
if ! ssh "$HOST" "grep -Eq '^(REEL_TOKEN|REEL_TENANTS)=.+' '$DIR/.env'"; then
  echo "$HOST:$DIR/.env has no REEL_TOKEN: add one first (REEL_TOKEN=\$(openssl rand -hex 32); REEL_LOCAL_OPEN=1 keeps the SSH tunnel and these checks token-free), then sign in once in the editor with it" >&2
  exit 1
fi
[ "$DRY" = 1 ] && { echo "dry run: nothing uploaded"; exit 0; }

git archive --format=tar HEAD | ssh "$HOST" "set -eu; rm -rf '$DIR.new'; mkdir -p '$DIR.new'; tar -x -C '$DIR.new'"
# shellcheck disable=SC2086
ssh "$HOST" sh -s -- "$DIR" "$REV" $KEEP <<'REMOTE'
set -eu
DIR=$1; REV=$2; shift 2
for f in "$@"; do [ -e "$DIR/$f" ] && cp -a "$DIR/$f" "$DIR.new/$f"; done
printf '%s\n' "$REV" > "$DIR.new/REVISION"
rm -rf "$DIR.prev"; mv "$DIR" "$DIR.prev"; mv "$DIR.new" "$DIR"
if sh "$DIR/scripts/update.sh"; then
  echo "deployed $REV (previous code kept in $DIR.prev)"
else
  echo "update failed: the previous code folder is back ($DIR.failed has the new one)" >&2
  rm -rf "$DIR.failed"; mv "$DIR" "$DIR.failed"; mv "$DIR.prev" "$DIR"; exit 1
fi
REMOTE

# back to the previous image and code folder (the new code stays in <dir>.failed)
rollback() {
  echo "$1 - rolling back" >&2
  ssh "$HOST" sh -s -- "$DIR" <<'REMOTE' || { echo "ROLLBACK FAILED: see scripts/logs.sh on $HOST" >&2; exit 1; }
set -eu
DIR=$1
rm -rf "$DIR.failed"; mv "$DIR" "$DIR.failed"; mv "$DIR.prev" "$DIR"
# the scripts of the new code (rollback.sh) acting on the restored folder (its compose files and .env)
REEL_CHECKOUT="$DIR" sh "$DIR.failed/scripts/rollback.sh"
REMOTE
  echo "rolled back to $(ssh "$HOST" "cat '$DIR/REVISION' 2>/dev/null || echo 'the previous code'") ($DIR.failed has $REV)" >&2
  exit 1
}

port=$(ssh "$HOST" "sed -n 's/^REEL_PORT=//p' '$DIR/.env' | tail -n 1"); port=${port:-5178}
# the editor must run as a page: a sandbox header on it (served like a project document) leaves it blank
ssh "$HOST" "curl -fsS -m 15 http://127.0.0.1:$port/api/health | grep -q '\"ok\":true' || exit 1; curl -fsS -m 15 -D - -o /dev/null http://127.0.0.1:$port/ | grep -qi '^content-security-policy: sandbox' && exit 2; curl -fsS -m 15 -o /dev/null http://127.0.0.1:$port/" \
  && echo "checked on $HOST: /api/health ok, editor page served (not sandboxed)" || rollback "the check on $HOST failed (health, editor page, or the editor is sandboxed)"
[ "$SMOKE" = 1 ] || { echo "browser check skipped (--no-smoke)"; exit 0; }
# a 200 is not a working editor: open it in a browser
rc=0; sh "$ROOT/scripts/smoke-editor.sh" --host="$HOST" --dir="$DIR" || rc=$?
case "$rc" in
  0) echo "deployed $REV: the editor works in the browser" ;;
  1) rollback "the editor smoke test failed" ;;
  *) echo "deployed $REV, but the browser check could not run (above): open the editor by hand or run scripts/smoke-editor.sh" >&2; exit 1 ;;
esac
