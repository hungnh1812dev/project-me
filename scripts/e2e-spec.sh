#!/usr/bin/env bash
# Runs Playwright specs (@abyss/e2e) against a kept stack, without rebuilding or
# re-running the checks of the stack script. Two stacks can provide the vars:
#   dev    `pnpm dev:stack`            (.dev-stack/e2e-vars.sh, tier 2)
#   smoke  `SMOKE_KEEP=1 pnpm smoke`   (.smoke/e2e-vars.sh, tier 3)
# E2E_STACK=dev|smoke picks one; without it the one whose vars file exists is
# used, and with both present the script stops and asks for E2E_STACK.
# Arguments go to `playwright test`; spec paths are relative to apps/e2e:
#   pnpm e2e:spec tests/ReviewerConsole.e2e.spec.ts
#   E2E_STACK=dev pnpm e2e:spec tests/ReviewerConsole.e2e.spec.ts -g "starts a review"
# One run, one worker, in file order. Which specs a change needs is chosen by
# scripts/e2e-affected/select.mjs (`pnpm e2e:affected`).
# A kept stack keeps its data between runs, and rate limits keep counting.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEV_VARS_FILE="$ROOT_DIR/.dev-stack/e2e-vars.sh"
SMOKE_VARS_FILE="$ROOT_DIR/.smoke/e2e-vars.sh"
PUBLIC_HEALTH_PATH="/health"
HEALTH_OK_BODY='"status":"ok"'
# After a restart `/health` answers before the proxy routes /api/v1 (POST login gets 405 for ~3 s).
# A GET route is ready earlier than the POST routes (measured: setup/status 200 while POST login
# still 405), so the probe is a POST of the route the specs use first, with an empty body and no
# credentials: ready when it answers anything but 404/405 (400 from validation). The 405 comes from
# the proxy and is not counted by the API; only the final answer counts once against the login limit.
PUBLIC_API_PROBE_PATH="/api/v1/auth/login"
PROBE_NOT_READY_STATUSES=("404" "405" "000")
RESTART_WAIT_ATTEMPTS=60
RESTART_WAIT_INTERVAL_S=2

stack="${E2E_STACK:-}"
if [[ -z "$stack" ]]; then
  if [[ -f "$DEV_VARS_FILE" && -f "$SMOKE_VARS_FILE" ]]; then
    echo "Both a dev stack and a kept smoke stack exist: set E2E_STACK=dev or E2E_STACK=smoke." >&2
    exit 1
  elif [[ -f "$DEV_VARS_FILE" ]]; then stack="dev"
  else stack="smoke"; fi
fi
case "$stack" in
  dev) E2E_VARS_FILE="$DEV_VARS_FILE"; START_HINT="pnpm dev:stack" ;;
  smoke) E2E_VARS_FILE="$SMOKE_VARS_FILE"; START_HINT="SMOKE_KEEP=1 pnpm smoke" ;;
  *) echo "E2E_STACK must be dev or smoke (got '$stack')." >&2; exit 1 ;;
esac

if [[ ! -f "$E2E_VARS_FILE" ]]; then
  echo "No kept $stack stack: run '$START_HINT' first." >&2
  exit 1
fi
# shellcheck source=/dev/null
source "$E2E_VARS_FILE"

# The API host resolves to loopback in Chromium (*.localhost); curl needs it pinned
# to both loopback families (the Vite dev server may listen on IPv6 only).
api_host="$(echo "$E2E_API_BASE_URL" | sed -E 's#^https?://([^/:]+).*#\1#')"
api_port="$(echo "$E2E_API_BASE_URL" | sed -nE 's#^https?://[^/:]+:([0-9]+).*#\1#p')"
api_port="${api_port:-80}"
api_origin="$(echo "$E2E_API_BASE_URL" | sed -E 's#^(https?://[^/]+).*#\1#')"
api_health_url="$api_origin$PUBLIC_HEALTH_PATH"
api_health_ok() {
  curl -sS --max-time 5 --resolve "$api_host:$api_port:127.0.0.1,[::1]" \
    "$api_health_url" 2>/dev/null | grep -q "$HEALTH_OK_BODY"
}
api_probe_url="$api_origin$PUBLIC_API_PROBE_PATH"
api_probe_status() {
  curl -sS -X POST -H 'Content-Type: application/json' -d '{}' -o /dev/null -w '%{http_code}' --max-time 5 --resolve "$api_host:$api_port:127.0.0.1,[::1]" \
    "$api_probe_url" 2>/dev/null || true
}
if ! api_health_ok; then
  echo "The kept $stack stack is not answering ($api_health_url)." >&2
  echo "Start a new one with '$START_HINT'." >&2
  exit 1
fi

# Specs that call the API's real rate limits. The API counts them in memory, so the runner
# restarts cms-api after each one finishes (dev: dev-stack.sh api-restart; smoke: the
# cms-api container): the next file starts with a full allowance, and no file is cut in half.
RATE_LIMITED_SPECS=(
  "tests/AuditLogs.e2e.spec.ts"
  "tests/AuditLogsPage.e2e.spec.ts"
  "tests/ReviewerApiLock.e2e.spec.ts"
  "tests/PasswordReset.e2e.spec.ts"
)

run_playwright() {
  PLAYWRIGHT_HTML_OUTPUT_DIR="playwright-report" \
    pnpm --dir "$ROOT_DIR" --filter @abyss/e2e test --output="test-results" "$@"
}

is_rate_limited() {
  local spec
  for spec in "${RATE_LIMITED_SPECS[@]}"; do
    [[ "$1" == "$spec" ]] && return 0
  done
  return 1
}

# Files only, no other flags: the runner can split the run per file. Any flag (-g, --grep, ...)
# keeps the single run as before.
split_mode=1
specs=()
if (($# == 0)); then
  while IFS= read -r spec; do specs+=("$spec"); done < <(cd "$ROOT_DIR/apps/e2e" && ls tests/*.spec.ts | LC_ALL=C sort)
else
  for arg in "$@"; do
    if [[ "$arg" == *.spec.ts ]]; then specs+=("$arg"); else split_mode=0; fi
  done
fi

echo "e2e:spec: $stack stack"
if [[ "$split_mode" == "0" ]] || ((${#specs[@]} == 0)); then
  run_playwright "$@"
  exit $?
fi

failed=0
batch=()
wait_for_api_routes() {
  local status="" not_ready
  for _ in $(seq 1 "$RESTART_WAIT_ATTEMPTS"); do
    if api_health_ok; then
      status="$(api_probe_status)"
      not_ready=0
      for code in "${PROBE_NOT_READY_STATUSES[@]}"; do
        [[ "$status" == "$code" ]] && not_ready=1
      done
      if [[ -n "$status" && "$not_ready" == "0" ]]; then
        echo "cms-api restarted: rate-limit counters reset."
        return 0
      fi
    fi
    sleep "$RESTART_WAIT_INTERVAL_S"
  done
  echo "cms-api did not answer after the restart ($api_health_url, then $api_probe_url: last status '${status:-none}')." >&2
  return 1
}
restart_api() {
  if [[ "$stack" == "dev" ]]; then
    bash "$ROOT_DIR/scripts/dev-stack.sh" api-restart || return 1
  else
    # Found by the Compose labels: `docker compose` would need the variables smoke.sh exports.
    local container
    container="$(docker ps -q --filter label=com.docker.compose.project=abyss-smoke --filter label=com.docker.compose.service=cms-api)"
    [[ -n "$container" ]] || { echo "No running cms-api container in the abyss-smoke project." >&2; return 1; }
    docker restart "$container" >/dev/null || return 1
  fi
  wait_for_api_routes
}
flush_batch() {
  if ((${#batch[@]} > 0)); then
    run_playwright "${batch[@]}" || failed=1
    batch=()
  fi
}
for spec in "${specs[@]}"; do
  if is_rate_limited "$spec"; then
    flush_batch
    run_playwright "$spec" || failed=1
    echo "e2e:spec: $spec finished, restarting cms-api to reset its rate limits"
    restart_api || failed=1
  else
    batch+=("$spec")
  fi
done
flush_batch
exit "$failed"
