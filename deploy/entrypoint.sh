#!/bin/sh
set -eu
# Some cloud volume mounts arrive owned by root. Fix only our expected mount,
# then discard root before starting the application.
if [ "$(id -u)" = 0 ]; then
  if [ "${DATA_DIR:-/app/data}" != /app/data ] && [ "${DATA_DIR:-/app/data}" != ./data ]; then
    echo "Root startup only supports the expected /app/data volume." >&2
    exit 1
  fi
  if [ ! -d /app/data ] || [ -L /app/data ]; then
    echo "Expected a real /app/data directory." >&2
    exit 1
  fi
  chown node:node /app/data
  chmod 700 /app/data
  exec gosu node:node "$@"
fi
exec "$@"
