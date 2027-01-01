#!/usr/bin/env bash
# Run-level snapshot of the e2e stack's database and local media folder.
#   e2e-snapshot.sh take      once, right after the stack is seeded (scripts/dev-stack.sh)
#   e2e-snapshot.sh ensure    take only when no snapshot exists yet (scripts/e2e-spec.sh)
#   e2e-snapshot.sh restore   before a spec that declares its setup (apps/e2e/src/SpecState.client.ts)
# The snapshot is a baseline: it is never retaken from a dirty state, so data a run leaves behind
# (for example a disabled account, which the API cannot delete) never gets into it.
# Database: a Postgres template copy, `<E2E_DB_NAME>_run_snapshot`. Restore drops the live database
# and creates it again from the template; cms-api reconnects on its next query.
# Media: the copy of E2E_MEDIA_DIR (dev stack, a host folder). The smoke stack keeps its media in
# a container, so only the database is snapshotted there; the script says so.
# Reads the vars file the stack wrote (sourced by scripts/e2e-spec.sh, so they are in the environment).
set -euo pipefail

usage() {
  echo "usage: $0 take|ensure|restore" >&2
  exit 2
}
(($# == 1)) || usage
action="$1"
case "$action" in take | ensure | restore) ;; *) usage ;; esac

: "${E2E_DB_CONTAINER:?E2E_DB_CONTAINER is not set: start a stack and source its e2e vars}"
: "${E2E_DB_USER:?E2E_DB_USER is not set}"
: "${E2E_DB_NAME:?E2E_DB_NAME is not set}"

SNAPSHOT_DB="${E2E_DB_NAME}_run_snapshot"
MEDIA_DIR="${E2E_MEDIA_DIR:-}"
MEDIA_SNAPSHOT="${MEDIA_DIR:+$MEDIA_DIR.run-snapshot}"

# Names are fixed by the stack scripts (letters, digits and underscores only).
for name in "$E2E_DB_NAME" "$SNAPSHOT_DB"; do
  [[ "$name" =~ ^[A-Za-z0-9_]+$ ]] || { echo "unsafe database name: $name" >&2; exit 1; }
done

psql_admin() {
  docker exec -i "$E2E_DB_CONTAINER" psql -v ON_ERROR_STOP=1 -q -U "$E2E_DB_USER" -d postgres -c "$1" >/dev/null
}

# A template copy needs no other session on the source.
disconnect() {
  psql_admin "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = '$1' AND pid <> pg_backend_pid();"
}

# The API can reconnect between the disconnect and the copy, which Postgres then refuses: try again.
TAKE_ATTEMPTS=10
take_database() {
  local attempt
  psql_admin "DROP DATABASE IF EXISTS $SNAPSHOT_DB;"
  for ((attempt = 1; attempt <= TAKE_ATTEMPTS; attempt++)); do
    disconnect "$E2E_DB_NAME"
    if psql_admin "CREATE DATABASE $SNAPSHOT_DB TEMPLATE $E2E_DB_NAME;"; then return 0; fi
    sleep 1
  done
  echo "could not copy $E2E_DB_NAME after $TAKE_ATTEMPTS attempts: other sessions keep using it" >&2
  return 1
}

restore_database() {
  local found
  found="$(docker exec "$E2E_DB_CONTAINER" psql -tA -U "$E2E_DB_USER" -d postgres \
    -c "SELECT 1 FROM pg_database WHERE datname = '$SNAPSHOT_DB';")"
  [[ "$found" == "1" ]] || { echo "no database snapshot $SNAPSHOT_DB: run take first" >&2; exit 1; }
  # FORCE ends the open sessions in the same step: the API reconnects between a disconnect and a drop.
  psql_admin "DROP DATABASE $E2E_DB_NAME WITH (FORCE);"
  psql_admin "CREATE DATABASE $E2E_DB_NAME TEMPLATE $SNAPSHOT_DB;"
}

# Copies the folder content, not the folder itself, so the path the API was started with stays valid.
take_media() {
  rm -rf "$MEDIA_SNAPSHOT"
  mkdir -p "$MEDIA_SNAPSHOT"
  cp -a "$MEDIA_DIR"/. "$MEDIA_SNAPSHOT"/
}

restore_media() {
  [[ -d "$MEDIA_SNAPSHOT" ]] || { echo "no media snapshot at $MEDIA_SNAPSHOT: run take first" >&2; exit 1; }
  mkdir -p "$MEDIA_DIR"
  find "$MEDIA_DIR" -mindepth 1 -maxdepth 1 -exec rm -rf {} +
  cp -a "$MEDIA_SNAPSHOT"/. "$MEDIA_DIR"/
}

take_snapshot() {
  take_database
  if [[ -n "$MEDIA_DIR" ]]; then take_media; else echo "media: no E2E_MEDIA_DIR (smoke stack): database only"; fi
}

case "$action" in
  take) take_snapshot ;;
  ensure)
    if [[ "$(docker exec "$E2E_DB_CONTAINER" psql -tA -U "$E2E_DB_USER" -d postgres \
      -c "SELECT 1 FROM pg_database WHERE datname = '$SNAPSHOT_DB';")" == "1" ]]; then
      echo "baseline snapshot $SNAPSHOT_DB exists: kept"
    else
      take_snapshot
    fi
    ;;
  restore)
    restore_database
    if [[ -n "$MEDIA_DIR" ]]; then restore_media; fi
    ;;
esac
