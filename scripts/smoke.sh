#!/usr/bin/env bash
# Proxy smoke test: builds and starts docker-compose.smoke.yml, checks
# routing, trailing slashes and CORS through Traefik, checks the cms-api-init
# container (deploy:migrate), creates the owner through the setup route, checks
# that the migrations re-run inside the cms-api image, checks login/refresh and
# OTP mail delivery to Mailpit, then tears it down. The check groups live in scripts/smoke/<group>.sh.
#
# Optional env:
#   SMOKE_DOMAIN           base domain (default domain.localhost)
#   SMOKE_HTTP_PORT        host port Traefik listens on (default 8080)
#   SMOKE_TIMEOUT_SECONDS  how long to wait for the stack (default 180)
#   SMOKE_KEEP=1           leave the stack running afterwards (for browser checks)
#                          and write the e2e env to .smoke/e2e-vars.sh, so
#                          `pnpm e2e:spec <spec>` can run single specs against it
#   SMOKE_E2E=1            also run the Playwright suite (@abyss/e2e) against the
#                          stack as the stack owner, through scripts/e2e-spec.sh
#   SMOKE_NO_BUILD=1       reuse the images from the last build (only when no
#                          product code changed since, e.g. e2e-only edits; never
#                          together with a changed SMOKE_WEB_PRODUCTION)
#   SMOKE_WEB_PRODUCTION=1 build and run web with APP_ENV=production (mocks compiled out,
#                          default data cache window) instead of staging with no cache
#
# The account logins (STACK_*) come from .localEnv.agent, generated once and reused
# (ADR 0020); every other secret is generated per run and the file is read for nothing else.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
# Log fragments, account seeding, E2E_* export.
# shellcheck source=lib/stack-seed.sh
source "$ROOT_DIR/scripts/lib/stack-seed.sh"
# Every cms-api value this script asserts (messages, header values, cookie name).
# shellcheck source=lib/expected-output.sh
source "$ROOT_DIR/scripts/lib/expected-output.sh"
# Check sections: each defines check_<section>() functions, run in order below.
for section_file in routing security-headers cors init-container database-roles owner-setup auth mail content; do
  # shellcheck source=/dev/null
  source "$ROOT_DIR/scripts/smoke/$section_file.sh"
done
COMPOSE_FILE="$ROOT_DIR/docker-compose.smoke.yml"
COMPOSE_PROJECT="abyss-smoke"
DEFAULT_DOMAIN="domain.localhost"
DEFAULT_HTTP_PORT="8080"
DEFAULT_TIMEOUT_SECONDS="180"
HTTP_DEFAULT_PORT="80"
POLL_INTERVAL_SECONDS="2"
LOOPBACK="127.0.0.1"
API_PREFIX="/api/v1"
# Web (Next.js) routing checks: a path that never exists, and the same path
# with a trailing slash (Next.js redirects before routing: 308 to the slashless form).
WEB_UNKNOWN_PATH="/this-page-does-not-exist"
WEB_SLASH_PATH="$WEB_UNKNOWN_PATH/"
HEALTH_OK_BODY='"status":"ok"'
# The web BFF owns /api/v1/* on the web host; its old path /bff/v1 is removed (404, no alias).
WEB_BFF_HEALTH_PATH="/api/v1/health"
# OneShield's uptime check: answered by the web server alone, never by cms-api.
WEB_UPTIME_PATH="/health"
# Every app serves the same three health routes at its root, outside /api/v1; only
# /health is public (the admin host routes it to cms-api). /health/live and /health/ready
# are answered by the proxy with 403 and are asked inside the network only (rule 4).
CMS_API_HEALTH_PATH="/health"
HEALTH_LIVE_PATH="/health/live"
HEALTH_READY_PATH="/health/ready"
CMS_API_CONTAINER_PORT="3000"
CMS_ADMIN_CONTAINER_PORT="8080"
ADMIN_UNKNOWN_HEALTH_PATH="/health/other"
PROXY_DENIED_STATUS="403"
ADMIN_SPA_NEAR_HEALTH_PATH="/healthz"
WEB_REMOVED_BFF_HEALTH_PATH="/bff/v1/health"
BFF_CACHE_CONTROL="no-store"
JWT_ACCESS_KID="smoke"
TOTP_ENC_KID="smoke-totp"
# Written with SMOKE_KEEP=1 or SMOKE_E2E=1 (gitignored, mode 600): the e2e env of the kept
# stack, read by scripts/e2e-spec.sh. Removed when the stack is torn down here.
E2E_VARS_FILE="$ROOT_DIR/.smoke/e2e-vars.sh"

export SMOKE_DOMAIN="${SMOKE_DOMAIN:-$DEFAULT_DOMAIN}"
export SMOKE_HTTP_PORT="${SMOKE_HTTP_PORT:-$DEFAULT_HTTP_PORT}"
if [[ "${SMOKE_WEB_PRODUCTION:-}" == "1" ]]; then
  export SMOKE_WEB_APP_ENV=production
  export SMOKE_WEB_REVALIDATE_SECONDS=
fi
TIMEOUT_SECONDS="${SMOKE_TIMEOUT_SECONDS:-$DEFAULT_TIMEOUT_SECONDS}"

ADMIN_HOST="admin.$SMOKE_DOMAIN"
MAIL_HOST="mail.$SMOKE_DOMAIN"
PORT_SUFFIX=""
if [[ "$SMOKE_HTTP_PORT" != "$HTTP_DEFAULT_PORT" ]]; then
  PORT_SUFFIX=":$SMOKE_HTTP_PORT"
fi
WEB_ORIGIN="http://$SMOKE_DOMAIN$PORT_SUFFIX"
ADMIN_ORIGIN="http://$ADMIN_HOST$PORT_SUFFIX"
MAILPIT_URL="http://$MAIL_HOST$PORT_SUFFIX"
OTHER_ORIGIN="http://not-allowed.$SMOKE_DOMAIN$PORT_SUFFIX"
export SMOKE_ADMIN_ORIGIN="$ADMIN_ORIGIN"
export SMOKE_WEB_ORIGIN="$WEB_ORIGIN"
export SMOKE_JWT_ACCESS_KID="$JWT_ACCESS_KID"
export SMOKE_TOTP_ENC_KID="$TOTP_ENC_KID"
export SMOKE_API_BASE_URL="$ADMIN_ORIGIN$API_PREFIX"

# Throwaway values for this run only (production mode needs them).
export SMOKE_DB_PASSWORD="$(stack_random_secret)"
export SMOKE_DB_MIGRATOR_PASSWORD="$(stack_random_secret)"
export SMOKE_DB_API_PASSWORD="$(stack_random_secret)"
export SMOKE_JWT_ACCESS_SECRET="$(stack_random_secret)"
export SMOKE_OTP_PEPPER="$(stack_random_secret)"
export SMOKE_TOTP_ENC_KEY="$(stack_random_secret)"
export SMOKE_WEB_SESSION_SECRET="$(stack_random_secret)"
# One value for cms-api and web: the proof that tells cms-api a sign-in came from the web BFF (SA-15).
export SMOKE_WEB_BFF_PROOF_SECRET="$(stack_random_secret)"
# The web image refuses to start in production without an API token, but the real one can only
# be minted once cms-api and the accounts exist. The first start gets a well-formed throwaway
# that cms-api does not know; check_content_token swaps in the minted one (WCA-4).
export SMOKE_APP_API_TOKEN="ak_live_$(stack_random_secret)"
stack_load_accounts "$SMOKE_DOMAIN" "$ROOT_DIR/.localEnv.agent"

compose() { docker compose -f "$COMPOSE_FILE" "$@"; }
# api_exec [docker exec options...] -- <command...>: runs in the cms-api service.
api_exec() {
  local options=()
  while [[ "$1" != "--" ]]; do options+=("$1"); shift; done
  shift
  compose exec -T ${options[@]+"${options[@]}"} cms-api "$@"
}

WORK_DIR="$(mktemp -d)"
cleanup() {
  local code=$?
  if [[ $code -ne 0 ]]; then
    echo "--- cms-api logs ---" >&2
    compose logs --no-color --tail 50 cms-api-init cms-api >&2 || true
  fi
  if [[ "${SMOKE_KEEP:-}" == "1" ]]; then
    echo "SMOKE_KEEP=1: stack left running. Stop it with: docker compose -p abyss-smoke down -v"
  else
    compose down -v --remove-orphans >/dev/null 2>&1 || true
    rm -f "$E2E_VARS_FILE"
  fi
  rm -rf "$WORK_DIR"
  exit "$code"
}
trap cleanup EXIT

FAILURES=0
pass() { echo "  ok   $1"; }
fail() { echo "  FAIL $1" >&2; FAILURES=$((FAILURES + 1)); }

# request <method> <url> [curl args...]; sets STATUS, HEADERS file and BODY file.
# --resolve pins both hosts to loopback, so no /etc/hosts entry is needed.
request() {
  local method="$1" url="$2"
  shift 2
  HEADERS="$WORK_DIR/headers" BODY="$WORK_DIR/body"
  STATUS="$(curl -sS -o "$BODY" -D "$HEADERS" -w '%{http_code}' \
    --resolve "$SMOKE_DOMAIN:$SMOKE_HTTP_PORT:$LOOPBACK" \
    --resolve "$ADMIN_HOST:$SMOKE_HTTP_PORT:$LOOPBACK" \
    --resolve "$MAIL_HOST:$SMOKE_HTTP_PORT:$LOOPBACK" \
    -X "$method" "$@" "$url" || echo "000")"
}

# header <name>: value of a response header from the last request ("" if absent).
header() {
  awk -v name="$(echo "$1" | tr '[:upper:]' '[:lower:]')" '
    {
      sep = index($0, ": ")
      if (sep == 0) next
      if (tolower(substr($0, 1, sep - 1)) == name) {
        value = substr($0, sep + 2); sub(/\r$/, "", value); print value; exit
      }
    }
  ' "$HEADERS"
}

expect_status() {
  local label="$1" expected="$2"
  if [[ "$STATUS" == "$expected" ]]; then pass "$label ($STATUS)"; else fail "$label: expected $expected, got $STATUS"; fi
}

expect_header() {
  local label="$1" name="$2" expected="$3" actual
  actual="$(header "$name")"
  if [[ "$actual" == "$expected" ]]; then pass "$label"; else fail "$label: $name expected '$expected', got '$actual'"; fi
}

# in_init <label> <expected fragments...> -- <command...>
# Runs a one-off command in the init service (migrator role, database settings
# only); output must contain every fragment.
in_init() {
  local label="$1" output fragment
  shift
  local fragments=()
  while [[ "$1" != "--" ]]; do fragments+=("$1"); shift; done
  shift
  if ! output="$(compose run --rm --no-deps -T "$INIT_SERVICE" "$@" 2>&1)"; then
    fail "$label: command failed: $output"
    return
  fi
  for fragment in "${fragments[@]}"; do
    if [[ "$output" != *"$fragment"* ]]; then fail "$label: missing '$fragment' in: $output"; return; fi
  done
  pass "$label"
}

# check_content_token: mints the reader-account API token for the web container (stack-seed.sh),
# runs the start check, then recreates web with it.
check_content_token() {
  echo "Content API token for the web container"
  STACK_API_URL="$SMOKE_API_BASE_URL"
  STACK_API_CURL_ARGS=(--resolve "$ADMIN_HOST:$SMOKE_HTTP_PORT:$LOOPBACK")
  if ! stack_mint_content_token "$COMPOSE_PROJECT" "$ROOT_DIR/.localEnv.agent"; then
    fail "content API token minted and checked"
    return
  fi
  pass "content API token minted and checked"
  export SMOKE_APP_API_TOKEN="$STACK_APP_API_TOKEN"
  compose up --detach --no-build --no-deps --force-recreate --wait --wait-timeout "$TIMEOUT_SECONDS" web >/dev/null 2>&1 \
    && web_home_ready && pass "web restarted with the content token" || fail "web restarted with the content token"
}

# in_api <label> <stdin text> <expect success: 1|0> <expected fragments...> -- <command...>
# Runs a command in the cms-api container; output must contain every fragment.
in_api() {
  local label="$1" input="$2" want_ok="$3" output ok=1 fragment
  shift 3
  local fragments=()
  while [[ "$1" != "--" ]]; do fragments+=("$1"); shift; done
  shift
  output="$(printf '%s\n' "$input" | api_exec -- "$@" 2>&1)" || ok=0
  # Redact first so no failure message below can write the long-lived password to the log.
  local has_password=0
  if [[ "$output" == *"$STACK_OWNER_PASSWORD"* ]]; then has_password=1; output="${output//$STACK_OWNER_PASSWORD/***}"; fi
  if [[ "$has_password" == 1 ]]; then fail "$label: output contains the password"; return; fi
  if [[ "$ok" != "$want_ok" ]]; then fail "$label: exit status mismatch: $output"; return; fi
  for fragment in "${fragments[@]}"; do
    if [[ "$output" != *"$fragment"* ]]; then fail "$label: missing '$fragment' in: $output"; return; fi
  done
  pass "$label"
}

BUILD_FLAG=(--build)
if [[ "${SMOKE_NO_BUILD:-}" == "1" ]]; then
  BUILD_FLAG=()
  echo "SMOKE_NO_BUILD=1: reusing the last built images."
fi
# A fresh stack gets new secrets: any vars file from an earlier stack is stale.
rm -f "$E2E_VARS_FILE"
# Fresh secrets only reach the roles on a first start (scripts/stack/database-roles.sh
# runs from the image init hook), and the db image keeps its data in an anonymous
# volume that survives a container recreate. Drop what an earlier kept or failed
# run left, or abyss_migrator keeps the old password (P1000).
compose down -v --remove-orphans >/dev/null 2>&1 || true
echo "Building and starting the smoke stack ($WEB_ORIGIN, $ADMIN_ORIGIN)..."
compose up ${BUILD_FLAG[@]+"${BUILD_FLAG[@]}"} --detach --wait --wait-timeout "$TIMEOUT_SECONDS"

echo "Waiting for the API behind the proxy..."
deadline=$((SECONDS + TIMEOUT_SECONDS))
# Traefik only routes a container once it reports healthy; until then /api
# and /health* fall through to the admin SPA (200 + HTML), so wait for the JSON body.
api_ready() {
  request GET "$ADMIN_ORIGIN$CMS_API_HEALTH_PATH"
  [[ "$STATUS" == "200" ]] && grep -q "$HEALTH_OK_BODY" "$BODY"
}
web_home_ready() {
  request GET "$WEB_ORIGIN/"
  [[ "$STATUS" == "200" ]]
}
wait_until_ready() {
  local probe="$1" url="$2"
  until "$probe"; do
    if ((SECONDS >= deadline)); then
      echo "Timed out waiting for $url (last status $STATUS)" >&2
      exit 1
    fi
    sleep "$POLL_INTERVAL_SECONDS"
  done
}
wait_until_ready api_ready "$ADMIN_ORIGIN$CMS_API_HEALTH_PATH"
# The web route can lag the API: Traefik may not route it yet, and the first
# render of / is GraphQL-backed. Assert routing only once / answers 200.
echo "Waiting for the web home page behind the proxy..."
wait_until_ready web_home_ready "$WEB_ORIGIN/"

check_routing
check_security_headers
check_health
check_health_in_network
check_api_absent_on_web_host
check_uptime_route
check_trailing_slashes
check_cors

check_init_container
check_database_roles
check_owner_setup
check_migrations_again
check_seed_content
check_content_token
check_auth
check_two_factor
check_mail

stack_resolve_db_identity
stack_export_e2e_env "$ADMIN_ORIGIN" "$SMOKE_API_BASE_URL" "$MAILPIT_URL" "$WEB_ORIGIN"

if [[ "${SMOKE_KEEP:-}" == "1" || "${SMOKE_E2E:-}" == "1" ]]; then
  mkdir -p "$(dirname "$E2E_VARS_FILE")"
  (
    umask 077
    for name in "${E2E_VARS[@]}"; do printf 'export %s=%q\n' "$name" "${!name}"; done >"$E2E_VARS_FILE"
  )
  pass "e2e env written for pnpm e2e:spec (.smoke/e2e-vars.sh)"
  # The baseline the e2e specs restore to, taken from the freshly seeded stack.
  bash "$ROOT_DIR/scripts/e2e-snapshot.sh" take
  pass "e2e baseline snapshot taken (database only)"
fi

if [[ "${SMOKE_E2E:-}" == "1" ]]; then
  echo "Playwright e2e (@abyss/e2e)"
  # Through the spec runner, which starts each spec that declares its setup from the baseline.
  if E2E_STACK=smoke bash "$ROOT_DIR/scripts/e2e-spec.sh"; then
    pass "e2e suite"
  else
    fail "e2e suite"
  fi
fi

if ((FAILURES > 0)); then
  echo "Smoke test failed: $FAILURES check(s)." >&2
  exit 1
fi
echo "Smoke test passed."
