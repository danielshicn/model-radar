#!/bin/sh
set -eu
release=${1:?Pass the downloaded release.env file}
previous=${2:-}
read_image() {
  reference=$(sed -n "s/^$2=//p" "$1")
  printf '%s\n' "$reference" | grep -Eq '^[a-z0-9][a-z0-9._:/-]*@sha256:[0-9a-f]{64}$' || return 1
  printf '%s\n' "$reference"
}
RADAR_WEB_IMAGE=$(read_image "$release" RADAR_WEB_IMAGE)
RADAR_WORKER_IMAGE=$(read_image "$release" RADAR_WORKER_IMAGE)
export RADAR_WEB_IMAGE RADAR_WORKER_IMAGE
old_web= old_worker=
if [ -n "$previous" ]; then
  old_web=$(read_image "$previous" RADAR_WEB_IMAGE)
  old_worker=$(read_image "$previous" RADAR_WORKER_IMAGE)
fi
cd "$(dirname "$0")/.."
if [ "$RADAR_WORKER_IMAGE" != "$old_worker" ]; then docker compose pull worker; fi
if [ "$RADAR_WEB_IMAGE" != "$old_web" ]; then
  docker compose pull web
  docker compose up -d --no-deps --no-build --wait --wait-timeout 30 web
fi
