#!/usr/bin/env bash
# Runs Playwright specs (@abyss/e2e) against a kept stack, without rebuilding or
# re-running the checks of the stack script. Two stacks can provide the vars:
#   dev    `pnpm dev:stack`            (.dev-stack/e2e-vars.sh, tier 2)
#   smoke  `SMOKE_KEEP=1 pnpm smoke`   (.smoke/e2e-vars.sh, tier 3)
# E2E_STACK=dev|smoke picks one; without it the one whose vars file exists is
# used, and with both present the script stops and asks for E2E_STACK.
# Arguments go to `playwright test`; spec paths are relative to apps/e2e:
#   pnpm e2e:spec tests/ReviewerSession.e2e.spec.ts
#   E2E_STACK=dev pnpm e2e:spec tests/ReviewerSession.e2e.spec.ts -g "starts a review"
# Two passes run one after the other: the `parallel` project (specs without @serial,
# E2E_WORKERS workers) then the `serial` project (@serial specs, one worker). Pass 2
# runs even when pass 1 failed; the exit status is the first non-zero one. Reports
# go to playwright-report/{parallel,serial}. Callers pass no --output or --project;
# --max-failures, -g and spec paths apply to each pass. Unless E2E_WORKERS is set it
# defaults to 4 on the smoke stack and 2 on the dev stack.
# A kept stack keeps its data between runs, and rate limits keep counting.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEV_VARS_FILE="$ROOT_DIR/.dev-stack/e2e-vars.sh"
SMOKE_VARS_FILE="$ROOT_DIR/.smoke/e2e-vars.sh"
PUBLIC_HEALTH_PATH="/health"
HEALTH_OK_BODY='"status":"ok"'
FULL_STACK_WORKERS=4
DEV_STACK_WORKERS=2
# Project names of E2E_PROJECTS in apps/e2e/src/E2e.constants.ts.
PARALLEL_PROJECT="parallel"
SERIAL_PROJECT="serial"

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
if ! curl -sS --max-time 5 --resolve "$api_host:$api_port:127.0.0.1,[::1]" \
  "$api_health_url" 2>/dev/null | grep -q "$HEALTH_OK_BODY"; then
  echo "The kept $stack stack is not answering ($api_health_url)." >&2
  echo "Start a new one with '$START_HINT'." >&2
  exit 1
fi

if [[ -z "${E2E_WORKERS:-}" ]]; then
  if [[ "$stack" == "dev" ]]; then E2E_WORKERS="$DEV_STACK_WORKERS"; else E2E_WORKERS="$FULL_STACK_WORKERS"; fi
  export E2E_WORKERS
fi

run_pass() {
  local project="$1"; shift
  PLAYWRIGHT_HTML_OUTPUT_DIR="playwright-report/$project" \
    pnpm --dir "$ROOT_DIR" --filter @abyss/e2e test \
    --project="$project" --pass-with-no-tests --output="test-results/$project" "$@"
}

status=0
run_pass "$PARALLEL_PROJECT" "$@" || status=$?
serial_status=0
run_pass "$SERIAL_PROJECT" --no-deps "$@" || serial_status=$?
exit $(( status != 0 ? status : serial_status ))
