#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
workspace=$(mktemp -d)
id="radar-test-$$"
cleanup() {
  docker rm --force "$id-web" >/dev/null 2>&1 || true
  docker network rm "$id" >/dev/null 2>&1 || true
  rm -r "$workspace"
}
trap cleanup EXIT
export RADAR_DATA_HOST="$workspace/data"
export RADAR_PROFILE_HOST="$workspace/profiles"
export RADAR_UID=$(id -u) RADAR_GID=$(id -g)
mkdir -m 700 "$RADAR_DATA_HOST" "$RADAR_PROFILE_HOST" "$workspace/recovery" "$workspace/v1-migrations"
cp migrations/001_initial.sql "$workspace/v1-migrations/"
docker compose run --build --rm integration
docker compose build web worker
docker run --rm --network none --user "$RADAR_UID:$RADAR_GID" \
  -e RADAR_DATA_DIR=/data -v "$RADAR_DATA_HOST:/data" -v "$workspace/v1-migrations:/app/migrations:ro" \
  model-radar-local-integration node --import tsx test/seed-release.ts
docker compose run --rm --volume "$workspace/recovery:/recovery" worker backup /recovery/backup
docker compose run --rm --volume "$workspace/recovery:/recovery" worker verify-backup /recovery/backup
docker compose run --rm worker status huanchangai >/dev/null
status=0
message=$(docker compose run --rm worker ingest unused 2>&1) || status=$?
test "$status" -eq 1
printf '%s\n' "$message" | grep -x 'migration_required'
(
  flock --exclusive 9
  status=0
  docker compose run --rm worker migrate || status=$?
  test "$status" -eq 75
) 9>"$RADAR_DATA_HOST/.operation.lock"
docker compose run --rm worker migrate | grep '002_query_indexes.sql'
docker compose run --rm --volume "$workspace/recovery:/recovery" worker restore /recovery/backup --to /recovery/restored
docker network create --internal "$id" >/dev/null
docker run --detach --name "$id-web" --network "$id" --user "$RADAR_UID:$RADAR_GID" \
  -v "$workspace/recovery/restored:/var/lib/radar" model-radar-local-web >/dev/null
docker run --rm --network "$id" --shm-size 256m model-radar-local-integration node --import tsx test/web-smoke.ts "http://$id-web:3000"
