#!/bin/sh
set -eu

storage_dir=$(dirname "$HUDDLE_DB_PATH")
mkdir -p "$storage_dir"
chown www-data:www-data "$storage_dir"
for database_file in "$HUDDLE_DB_PATH" "$HUDDLE_DB_PATH-wal" "$HUDDLE_DB_PATH-shm"; do
  if [ -f "$database_file" ]; then
    chown www-data:www-data "$database_file"
  fi
done

exec supervisord -c /app/deployment/supervisord.conf
