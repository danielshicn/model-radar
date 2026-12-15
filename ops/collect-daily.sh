#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
status=0
for site in huanchangai yseeai; do
  printf 'collecting %s\n' "$site"
  docker compose run --rm worker collect "$site" || status=$?
done
exit "$status"
