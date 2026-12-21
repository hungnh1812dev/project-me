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
# Each spec that declares its setup (apps/e2e/src/SpecSetup.fixture.ts) starts from the
# baseline snapshot, taken once after the stack is seeded (scripts/e2e-snapshot.sh), so the
# data and the rate limits of earlier specs and runs do not reach it.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEV_VARS_FILE="$ROOT_DIR/.dev-stack/e2e-vars.sh"
SMOKE_VARS_FILE="$ROOT_DIR/.smoke/e2e-vars.sh"
PUBLIC_HEALTH_PATH="/health"
HEALTH_OK_BODY='"status":"ok"'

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
if ! api_health_ok; then
  echo "The kept $stack stack is not answering ($api_health_url)." >&2
  echo "Start a new one with '$START_HINT'." >&2
  exit 1
fi

# The baseline snapshot: taken by the stack script after seeding. Here only if it is missing.
bash "$ROOT_DIR/scripts/e2e-snapshot.sh" ensure || { echo "Could not prepare the baseline snapshot." >&2; exit 1; }

# Announce the run before it starts: how many spec files and test cases it will execute.
# Counted by Playwright's own list of the same arguments, so -g and file paths are honored.
run_total="$(pnpm --dir "$ROOT_DIR" --filter @abyss/e2e exec playwright test --list "$@" \
  | sed -nE 's/^Total: ([0-9]+) tests? in ([0-9]+) files?.*/\1 \2/p')"
if [[ -z "$run_total" ]]; then
  echo "Could not count the e2e tests to run." >&2
  exit 1
fi
read -r run_tests run_files <<<"$run_total"
echo "e2e:spec: $stack stack. This run will execute $run_files spec files and $run_tests test cases."

PLAYWRIGHT_HTML_OUTPUT_DIR="playwright-report" \
  pnpm --dir "$ROOT_DIR" --filter @abyss/e2e test --output="test-results" "$@"
