#!/bin/sh
set -eu
umask 077
home=${RADAR_DATA_DIR:-.model-radar}
mkdir -p "$home"
if flock --exclusive --nonblock --conflict-exit-code 75 --no-fork "$home/.operation.lock" "$@"; then
  exit 0
else
  status=$?
  if [ "$status" -eq 75 ]; then printf '%s\n' 'operation_in_progress' >&2; fi
  exit "$status"
fi
