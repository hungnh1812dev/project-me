#!/usr/bin/env bash
# Dev stack for tier 2 e2e (skill test-tiers): Postgres and Mailpit from ready
# images (docker-compose.dev.yml, project abyss-dev), and cms-api, cms-admin and
# web in dev mode on the host. No image build. Never touches abyss-smoke.
#   pnpm dev:stack        start (any earlier dev stack is replaced), write the e2e vars
#   pnpm demo             start, then turn reviewer access on and print where to look
#   pnpm dev:stack:stop   stop the apps and remove the containers and volumes
#   pnpm e2e:spec tests/AdminAuth.e2e.spec.ts      (E2E_STACK=dev if a smoke stack is kept too)
# Env comes only from .localEnv.agent (created with generated dev-only values when
# missing; key names in apps/e2e/.env.example). The account logins (STACK_*) are
# kept there too, generated once and reused on every start (ADR 0020).
# Logs and pids: .dev-stack/.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# shellcheck source=lib/stack-seed.sh
source "$ROOT_DIR/scripts/lib/stack-seed.sh"
# shellcheck source=lib/expected-output.sh
source "$ROOT_DIR/scripts/lib/expected-output.sh"
# shellcheck source=lib/demo-seed.sh
source "$ROOT_DIR/scripts/lib/demo-seed.sh"

COMPOSE_FILE="$ROOT_DIR/docker-compose.dev.yml"
LOCAL_ENV_FILE="$ROOT_DIR/.localEnv.agent"
STATE_DIR="$ROOT_DIR/.dev-stack"
E2E_VARS_FILE="$STATE_DIR/e2e-vars.sh"
PID_DIR="$STATE_DIR/pids"
API_DIR="$ROOT_DIR/apps/cms-api"
DOMAIN="domain.localhost"
API_PREFIX="/api/v1"
API_READY_PATH="/health/ready"
LOOPBACK="127.0.0.1"
COMPOSE_PROJECT="abyss-dev"
HEALTH_OK_BODY='"status":"ok"'
TURNSTILE_TEST_SITE_KEY="1x00000000000000000000AA"
WEB_SESSION_SECRET_KEY="WEB_SESSION_SECRET"
# One value read by the cms-api and web host processes (SA-15).
WEB_BFF_PROOF_SECRET_KEY="WEB_BFF_PROOF_SECRET"
RATE_LIMIT_OVERRIDE_OPT_IN="smoke"
RATE_LIMIT_OVERRIDE="10000"
HTTP_MEDIA_ORIGIN_OPT_IN="smoke"
READY_TIMEOUT_SECONDS=180
POLL_INTERVAL_SECONDS=2
LOG_TAIL_LINES=40
MEDIA_DIR="$STATE_DIR/media"
APPS=(cms-api cms-admin web)

# Default host ports, off the usual dev ports; override them in .localEnv.agent.
DEFAULT_DB_PORT=55432
DEFAULT_API_PORT=3100
DEFAULT_ADMIN_PORT=5173
DEFAULT_WEB_PORT=5174
DEFAULT_MAILPIT_HTTP_PORT=8125
DEFAULT_MAILPIT_SMTP_PORT=1125

# Host ports to check before start, as "<label>|<.localEnv.agent key>|<port variable>".
port_checks() {
  printf '%s\n' \
    "database|DB_PORT|$DB_PORT" \
    "API|PORT|$API_PORT" \
    "admin|DEV_STACK_ADMIN_PORT|$ADMIN_PORT" \
    "web|DEV_STACK_WEB_PORT|$WEB_PORT_DEV" \
    "Mailpit HTTP|DEV_STACK_MAILPIT_HTTP_PORT|$DEV_STACK_MAILPIT_HTTP_PORT" \
    "Mailpit SMTP|DEV_STACK_MAILPIT_SMTP_PORT|$DEV_STACK_MAILPIT_SMTP_PORT"
}

compose() { docker compose -f "$COMPOSE_FILE" "$@"; }
pass() { echo "  ok   $1"; }
fail() { echo "  FAIL $1" >&2; FAILURES=$((FAILURES + 1)); }
FAILURES=0

# api_exec [-e VAR=value ...] -- <command...>: runs in apps/cms-api on the host
# (the smoke stack runs it in the container); stdin passes through.
api_exec() {
  local vars=()
  while [[ "$1" != "--" ]]; do
    if [[ "$1" == "-e" ]]; then vars+=("$2"); shift; fi
    shift
  done
  shift
  (cd "$API_DIR" && env ${vars[@]+"${vars[@]}"} "$@")
}

create_local_env() {
  stack_ensure_local_env_ignored "$LOCAL_ENV_FILE"
  (
    umask 077
    {
      echo "# Agent-local dev stack values (scripts/dev-stack.sh). Dev-only, never committed."
      echo "DB_PORT=$DEFAULT_DB_PORT"
      echo "PORT=$DEFAULT_API_PORT"
      echo "DEV_STACK_ADMIN_PORT=$DEFAULT_ADMIN_PORT"
      echo "DEV_STACK_WEB_PORT=$DEFAULT_WEB_PORT"
      echo "DEV_STACK_MAILPIT_HTTP_PORT=$DEFAULT_MAILPIT_HTTP_PORT"
      echo "DEV_STACK_MAILPIT_SMTP_PORT=$DEFAULT_MAILPIT_SMTP_PORT"
      for name in DB_PASSWORD JWT_ACCESS_SECRET OTP_PEPPER TOTP_ENC_KEY "$WEB_SESSION_SECRET_KEY" "$WEB_BFF_PROOF_SECRET_KEY"; do
        echo "$name=$(stack_random_secret)"
      done
    } >"$LOCAL_ENV_FILE"
  )
  echo "Created .localEnv.agent with generated dev-only values."
}

# The web BFF seals its cookies with WEB_SESSION_SECRET and proves its calls with WEB_BFF_PROOF_SECRET;
# an older .localEnv.agent gets each one added.
ensure_web_secrets() {
  local key
  for key in "$WEB_SESSION_SECRET_KEY" "$WEB_BFF_PROOF_SECRET_KEY"; do
    grep -q "^$key=" "$LOCAL_ENV_FILE" || echo "$key=$(stack_random_secret)" >>"$LOCAL_ENV_FILE"
  done
}

load_local_env() {
  [[ -f "$LOCAL_ENV_FILE" ]] || create_local_env
  stack_ensure_local_env_ignored "$LOCAL_ENV_FILE"
  ensure_web_secrets
  set -a
  # shellcheck source=/dev/null
  source "$LOCAL_ENV_FILE"
  set +a
  ADMIN_PORT="${DEV_STACK_ADMIN_PORT:-$DEFAULT_ADMIN_PORT}"
  WEB_PORT_DEV="${DEV_STACK_WEB_PORT:-$DEFAULT_WEB_PORT}"
  API_PORT="${PORT:-$DEFAULT_API_PORT}"
  export DB_PORT="${DB_PORT:-$DEFAULT_DB_PORT}"
  export DEV_STACK_MAILPIT_HTTP_PORT="${DEV_STACK_MAILPIT_HTTP_PORT:-$DEFAULT_MAILPIT_HTTP_PORT}"
  export DEV_STACK_MAILPIT_SMTP_PORT="${DEV_STACK_MAILPIT_SMTP_PORT:-$DEFAULT_MAILPIT_SMTP_PORT}"
  ADMIN_ORIGIN="http://admin.$DOMAIN:$ADMIN_PORT"
  WEB_ORIGIN="http://$DOMAIN:$WEB_PORT_DEV"
  API_BASE_URL="$ADMIN_ORIGIN$API_PREFIX"
  MAILPIT_URL="http://mail.$DOMAIN:$DEV_STACK_MAILPIT_HTTP_PORT"
}

# The cms-api settings of the host processes (the smoke stack passes the same
# kinds of values through scripts/stack/cms-api.env and compose).
export_api_env() {
  export NODE_ENV=development PORT="$API_PORT" DB_HOST="$LOOPBACK" DB_NAME=abyss DB_USERNAME=abyss
  export TRUST_PROXY_HOPS=1 ADMIN_ORIGIN WEB_ORIGIN
  export MAIL_PROVIDER=smtp SMTP_HOST="$LOOPBACK" SMTP_PORT="$DEV_STACK_MAILPIT_SMTP_PORT" SMTP_SECURE=false
  export MAIL_FROM="Abyss Dev <no-reply@$DOMAIN>"
  export MEDIA_PROVIDER=local MEDIA_LOCAL_DIR="$MEDIA_DIR" MEDIA_LOCAL_PUBLIC_URL="$API_BASE_URL/media-files"
  export ALLOW_LOGIN_RATE_LIMIT_OVERRIDE="$RATE_LIMIT_OVERRIDE_OPT_IN"
  export LOGIN_RATE_LIMIT_IP="$RATE_LIMIT_OVERRIDE" LOGIN_RATE_LIMIT_EMAIL="$RATE_LIMIT_OVERRIDE"
  export REFRESH_RATE_LIMIT_IP="$RATE_LIMIT_OVERRIDE" SETUP_STATUS_RATE_LIMIT_IP="$RATE_LIMIT_OVERRIDE"
  export SETUP_SUBMIT_RATE_LIMIT_IP="$RATE_LIMIT_OVERRIDE" TWO_FACTOR_EMAIL_RATE_LIMIT_IP="$RATE_LIMIT_OVERRIDE"
  export TWO_FACTOR_MANAGE_RATE_LIMIT_IP="$RATE_LIMIT_OVERRIDE"
  export ACCOUNT_INVITE_RATE_LIMIT_IP="$RATE_LIMIT_OVERRIDE" ACCOUNT_INVITE_RATE_LIMIT_ACTOR="$RATE_LIMIT_OVERRIDE"
  export OTP_ISSUE_RATE_LIMIT_ACCOUNT="$RATE_LIMIT_OVERRIDE"
  export PASSWORD_SUBMIT_RATE_LIMIT_IP="$RATE_LIMIT_OVERRIDE" PASSWORD_CHANGE_RATE_LIMIT_IP="$RATE_LIMIT_OVERRIDE"
  # Cloudflare's public always-pass test secret (same value as the smoke stack).
  TURNSTILE_SECRET_KEY="$(sed -n 's/^TURNSTILE_SECRET_KEY=//p' "$ROOT_DIR/scripts/stack/cms-api.env")"
  export TURNSTILE_SECRET_KEY
  # The test secret's replies name a fixed test hostname, so a hostname check from the shell or
  # apps/cms-api/.env.local would fail the always-pass token. Empty reads as unset (shell values win over the file).
  export TURNSTILE_EXPECTED_HOSTNAME=""
  # Reviewer features stay on in the dev stack (ADR 0014).
  export REVIEWER_FEATURE_ENABLED=true
  # The shared test token opens the setup route for the stack owner (OS-2); a later start on kept data finds it closed.
  OWNER_SETUP_TOKEN="$(stack_setup_token)"
  export OWNER_SETUP_TOKEN
  # Unset: dev defaults for the key ids.
  unset JWT_ACCESS_KID TOTP_ENC_KID
}

kill_tree() {
  local pid="$1" child
  for child in $(pgrep -P "$pid" 2>/dev/null || true); do kill_tree "$child"; done
  kill "$pid" 2>/dev/null || true
}

stop_apps() {
  local app pid_file
  for app in "${APPS[@]}"; do
    pid_file="$PID_DIR/$app.pid"
    [[ -f "$pid_file" ]] || continue
    kill_tree "$(cat "$pid_file")"
    rm -f "$pid_file"
  done
}

# Checks the tools the stack needs before anything starts.
preflight_environment() {
  docker info >/dev/null 2>&1 || { echo "Docker is not running." >&2; exit 1; }
  [[ -d "$ROOT_DIR/node_modules" ]] || pnpm --dir "$ROOT_DIR" install --frozen-lockfile
}

port_is_free() {
  node -e 'const s = require("net").createServer(); s.on("error", () => process.exit(1)); s.listen(Number(process.argv[1]), () => s.close())' "$1"
}

# Runs after the old dev stack of this project is stopped, so its own ports are free.
preflight_ports() {
  local label key port
  while IFS='|' read -r label key port; do
    port_is_free "$port" || { echo "Port $port ($label) is already in use. Free it or set $key in .localEnv.agent." >&2; exit 1; }
  done < <(port_checks)
}

stop_stack() {
  stop_apps
  compose down -v --remove-orphans >/dev/null 2>&1 || true
  rm -f "$E2E_VARS_FILE"
  rm -rf "$MEDIA_DIR" "$MEDIA_DIR.run-snapshot"
}

start_app() {
  local app="$1"
  shift
  mkdir -p "$PID_DIR"
  nohup "$@" >"$STATE_DIR/$app.log" 2>&1 &
  echo $! >"$PID_DIR/$app.pid"
}

wait_until() {
  local label="$1" app="$2"
  shift 2
  local deadline=$((SECONDS + READY_TIMEOUT_SECONDS))
  until "$@"; do
    if ((SECONDS >= deadline)); then
      echo "Timed out waiting for $label." >&2
      tail -n "$LOG_TAIL_LINES" "$STATE_DIR/$app.log" >&2 || true
      exit 1
    fi
    sleep "$POLL_INTERVAL_SECONDS"
  done
}

api_is_ready() { curl -sS --max-time 5 "http://$LOOPBACK:$API_PORT$API_READY_PATH" 2>/dev/null | grep -q "$HEALTH_OK_BODY"; }
admin_is_up() { curl -sS --max-time 5 -o /dev/null "http://localhost:$ADMIN_PORT/" 2>/dev/null; }
web_is_up() { curl -sS --max-time 30 -o /dev/null "http://localhost:$WEB_PORT_DEV/" 2>/dev/null; }

build_prerequisites() {
  [[ -d "$ROOT_DIR/packages/form-commons/dist" ]] || pnpm --dir "$ROOT_DIR" --filter '@abyss/form-commons...' build
  [[ -d "$API_DIR/src/generated/prisma" ]] || pnpm --dir "$ROOT_DIR" --filter @abyss/cms-api db:generate
  # The migration CLIs run from dist/, as in the image.
  pnpm --dir "$ROOT_DIR" --filter @abyss/cms-api build
}

prepare_data() {
  echo "Migrating and seeding..."
  api_exec -- npm run --silent db:migrate >>"$STATE_DIR/migrate.log" 2>&1
  api_exec -- node dist/modules/content-engine/cli/ContentMigrate.command.js >>"$STATE_DIR/migrate.log" 2>&1
  stack_seed_extra_accounts
  ((FAILURES == 0)) || { echo "Seeding failed." >&2; exit 1; }
}

# E2E_COVERAGE=1 preloads the coverage hook into the cms-api process (scripts/e2e-coverage).
start_cms_api() {
  local hook=()
  [[ -n "${E2E_COVERAGE:-}" ]] && hook=(env "NODE_OPTIONS=--require=$ROOT_DIR/scripts/e2e-coverage/cms-api-coverage.cjs")
  start_app cms-api ${hook[@]+"${hook[@]}"} pnpm --dir "$ROOT_DIR" --filter @abyss/cms-api start:dev
}

# Restarts only cms-api, with the stack's env, so its module cache starts empty (used by
# scripts/e2e-coverage between specs). cms-admin, web and the database keep running.
restart_api() {
  preflight_environment
  load_local_env
  export_api_env
  if [[ -f "$PID_DIR/cms-api.pid" ]]; then
    kill_tree "$(cat "$PID_DIR/cms-api.pid")"
    rm -f "$PID_DIR/cms-api.pid"
  fi
  local deadline=$((SECONDS + READY_TIMEOUT_SECONDS))
  until port_is_free "$API_PORT"; do
    if ((SECONDS >= deadline)); then
      echo "Port $API_PORT is still busy after stopping cms-api." >&2
      exit 1
    fi
    sleep "$POLL_INTERVAL_SECONDS"
  done
  start_cms_api
  wait_until "cms-api ($API_READY_PATH)" cms-api api_is_ready
  echo "cms-api restarted."
}

start_apps() {
  echo "Starting cms-api, cms-admin and web in dev mode..."
  start_cms_api
  VITE_API_BASE_URL="$API_BASE_URL" VITE_TURNSTILE_SITE_KEY="$TURNSTILE_TEST_SITE_KEY" DEV_SERVER_PORT="$ADMIN_PORT" \
    DEV_API_PROXY_TARGET="http://$LOOPBACK:$API_PORT" \
    start_app cms-admin pnpm --dir "$ROOT_DIR" --filter @abyss/cms-admin dev
  wait_until "cms-api ($API_READY_PATH)" cms-api api_is_ready
  STACK_API_URL="http://$LOOPBACK:$API_PORT$API_PREFIX"
  stack_create_owner
  # The web server needs the reader-account API token, which needs the owner and cms-api up.
  stack_mint_content_token "$COMPOSE_PROJECT" "$LOCAL_ENV_FILE"
  # E2E_COVERAGE=1 preloads the coverage hook into the web processes (scripts/e2e-coverage).
  local web_hook=()
  [[ -n "${E2E_COVERAGE:-}" ]] && web_hook=(env "NODE_OPTIONS=--require=$ROOT_DIR/scripts/e2e-coverage/cms-api-coverage.cjs" E2E_COVERAGE_ROLE=web "E2E_COVERAGE_HOOK_DIR=$ROOT_DIR/.e2e-coverage/hooks")
  # web reads APP_API_URL and WEB_REVALIDATE_SECONDS=0 (no data cache); APP_ENV=development keeps the mock fallback on.
  DEV_SERVER_PORT="$WEB_PORT_DEV" APP_API_TOKEN="$STACK_APP_API_TOKEN" \
    APP_API_URL="http://$LOOPBACK:$API_PORT$API_PREFIX" WEB_REVALIDATE_SECONDS=0 APP_ENV=development \
    BFF_AUTH_RATE_LIMIT_IP="$RATE_LIMIT_OVERRIDE" ALLOW_BFF_RATE_LIMIT_OVERRIDE="$RATE_LIMIT_OVERRIDE_OPT_IN" \
    WEB_MEDIA_ORIGIN="$ADMIN_ORIGIN" ALLOW_HTTP_MEDIA_ORIGIN="$HTTP_MEDIA_ORIGIN_OPT_IN" \
    NEXT_PUBLIC_TURNSTILE_SITE_KEY="$TURNSTILE_TEST_SITE_KEY" \
    start_app web ${web_hook[@]+"${web_hook[@]}"} pnpm --dir "$ROOT_DIR" --filter @abyss/web dev
  wait_until "cms-admin ($ADMIN_ORIGIN)" cms-admin admin_is_up
  wait_until "web ($WEB_ORIGIN)" web web_is_up
}

write_e2e_vars() {
  stack_resolve_db_identity
  stack_export_e2e_env "$ADMIN_ORIGIN" "$API_BASE_URL" "$MAILPIT_URL" "$WEB_ORIGIN"
  (
    umask 077
    for name in "${E2E_VARS[@]}"; do printf 'export %s=%q\n' "$name" "${!name}"; done >"$E2E_VARS_FILE"
    # The local media folder, for scripts/e2e-snapshot.sh (the smoke stack keeps its media in a container).
    printf 'export E2E_MEDIA_DIR=%q\n' "$MEDIA_DIR" >>"$E2E_VARS_FILE"
  )
}

# seed_cv_b: publishes one page-cv-b document, the CV-B the admin spec reads (PageCvBAdmin).
# The same body as the smoke stack (scripts/smoke/SeedContent.mjs). CvB and SiteFooterFloating
# create and delete their own CV-B documents, so this one stays out of their way.
seed_cv_b() {
  local content_dir document_id version
  content_dir="$(mktemp -d)"
  node "$DEMO_SEED_CONTENT_SCRIPT" "$content_dir" || { rm -rf "$content_dir"; echo "Dev setup: building the CV-B body failed." >&2; return 1; }
  demo_sign_in_owner || { rm -rf "$content_dir"; return 1; }
  demo_post_json "$(demo_document_path "$DEMO_COLLECTION_KIND" page-cv-b)" "$(cat "$content_dir/$DEMO_COLLECTION_KIND/page-cv-b/$DEMO_FIRST_COLLECTION_FILE")"
  if [[ "$DEMO_RESPONSE_STATUS" != 2* ]]; then
    rm -rf "$content_dir"; echo "Dev setup: creating page-cv-b failed (HTTP $DEMO_RESPONSE_STATUS)." >&2; return 1
  fi
  document_id="$(demo_json_field "$DEMO_RESPONSE_BODY" documentId)"
  version="$(demo_json_field "$DEMO_RESPONSE_BODY" version)"
  demo_post_json "$(demo_document_path "$DEMO_COLLECTION_KIND" page-cv-b "$document_id")/$DEMO_PUBLISH_SEGMENT" "{\"expectedVersion\":$version}"
  rm -rf "$content_dir"
  if [[ "$DEMO_RESPONSE_STATUS" != 2* ]]; then
    echo "Dev setup: publishing page-cv-b failed (HTTP $DEMO_RESPONSE_STATUS)." >&2; return 1
  fi
}

start_stack() {
  local started_at=$SECONDS
  preflight_environment
  load_local_env
  stop_stack
  preflight_ports
  mkdir -p "$STATE_DIR"
  trap 'code=$?; if ((code != 0)); then stop_stack; fi; exit $code' EXIT
  export_api_env
  stack_load_accounts "$DOMAIN" "$LOCAL_ENV_FILE"
  echo "Starting Postgres and Mailpit (project abyss-dev)..."
  compose up --detach --wait --wait-timeout "$READY_TIMEOUT_SECONDS"
  export DB_PASSWORD
  build_prerequisites
  prepare_data
  start_apps
  seed_cv_b
  write_e2e_vars
  # The baseline the e2e specs restore to: taken once, from the seeded stack.
  (set -a; source "$E2E_VARS_FILE"; set +a; bash "$ROOT_DIR/scripts/e2e-snapshot.sh" take)
  echo "Dev stack ready in $((SECONDS - started_at)) s: admin $ADMIN_ORIGIN, web $WEB_ORIGIN, mail $MAILPIT_URL."
  echo "Run specs with: pnpm e2e:spec tests/<spec>   Stop with: pnpm dev:stack:stop"
}

print_demo_summary() {
  echo
  echo "Demo ready."
  echo "  Web:     $WEB_ORIGIN"
  echo "  Admin:   $ADMIN_ORIGIN"
  echo "  Mailpit: $MAILPIT_URL"
  echo "Web reads cms-api through APP_API_URL with WEB_REVALIDATE_SECONDS=0; mock page text is on."
  echo "Reviewer access is on: open the admin sign-in page and choose Explore as a reviewer (needs internet for the Turnstile widget)."
  echo "Stop with: pnpm dev:stack:stop"
}

demo() {
  start_stack
  demo_sign_in_owner
  demo_enable_reviewer
  demo_seed_content
  print_demo_summary
}

# seed: adds one media file and one document with a draft to a running dev stack.
seed() {
  load_local_env
  export_api_env
  stack_load_accounts "$DOMAIN" "$LOCAL_ENV_FILE"
  api_is_ready || { echo "The dev stack is not running (pnpm dev:stack)." >&2; exit 1; }
  demo_sign_in_owner
  demo_seed_media
  demo_seed_document_with_draft
  echo "Seeded one media file and one '$DEMO_SEED_DOCUMENT_SLUG' document with a draft."
}

case "${1:-start}" in
  start) start_stack ;;
  demo) demo ;;
  seed) seed ;;
  restart-api) restart_api ;;
  stop) load_local_env; stop_stack; echo "Dev stack stopped." ;;
  *) echo "Usage: dev-stack.sh [start|demo|seed|restart-api|stop]" >&2; exit 2 ;;
esac
