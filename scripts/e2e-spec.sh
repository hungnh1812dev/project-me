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
# Three kinds of spec (ADR 0034): parallel (no tag, spread over workers), group
# (@group-<name>, one project per group, its specs share one worker) and @serial
# (the serial project, one worker). Two passes run one after the other: pass 1 the
# `parallel` and `group-*` projects, pass 2 the `serial` project. Pass 2 runs even
# when pass 1 failed; the exit status is the first non-zero one. Reports go to
# playwright-report/{parallel,serial}. Callers pass no --output or --project.
# Workers come from the run's test count (`playwright test --list` per pass, summed), the tier table
# below as maxima: 0-99 tests 1 worker, 100-200 2, 201-400 4, over 400 6; on the dev
# stack at most DEV_STACK_MAX_WORKERS. A caller-set E2E_WORKERS wins over the table.
# --max-failures, -g and spec paths apply to the count and to each pass.
# A kept stack keeps its data between runs, and rate limits keep counting.
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
DEV_VARS_FILE="$ROOT_DIR/.dev-stack/e2e-vars.sh"
SMOKE_VARS_FILE="$ROOT_DIR/.smoke/e2e-vars.sh"
PUBLIC_HEALTH_PATH="/health"
HEALTH_OK_BODY='"status":"ok"'
# Tier i holds runs of up to TIER_MAX_TESTS[i] tests and uses TIER_WORKERS[i] workers.
TIER_MAX_TESTS=(99 200 400)
TIER_WORKERS=(1 2 4)
TOP_TIER_WORKERS=6
DEV_STACK_MAX_WORKERS=2
TEST_COUNT_PATTERN='^Total: ([0-9]+) test'
# Project names of E2E_PROJECTS in apps/e2e/src/E2e.constants.ts; the group projects
# are named GROUP_PROJECT_PREFIX plus the group (a Playwright glob selects them all).
PARALLEL_PROJECT="parallel"
SERIAL_PROJECT="serial"
GROUP_PROJECT_PATTERN="group-*"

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

# Lists one pass the way run_pass runs it: the projects, then `--`, then the caller's
# arguments (--no-deps for the serial pass, else its dependency projects are listed too).
count_tests() {
  local listing count project_args=()
  while [[ "$1" != "--" ]]; do project_args+=("$1"); shift; done
  shift
  listing="$(pnpm --dir "$ROOT_DIR" --filter @abyss/e2e test --list --pass-with-no-tests "${project_args[@]}" "$@" 2>&1)" || {
    echo "e2e:spec: could not list the tests to count them." >&2
    echo "$listing" | tail -n 20 >&2
    exit 1
  }
  count="$(echo "$listing" | sed -nE "s/$TEST_COUNT_PATTERN.*/\\1/p" | tail -n 1)"
  if [[ -z "$count" ]]; then
    echo "e2e:spec: no 'Total: <n> test' line in the test listing; cannot pick the worker count." >&2
    exit 1
  fi
  echo "$count"
}

workers_for_count() {
  local count="$1" i
  for i in "${!TIER_MAX_TESTS[@]}"; do
    if (( count <= TIER_MAX_TESTS[i] )); then echo "${TIER_WORKERS[i]}"; return; fi
  done
  echo "$TOP_TIER_WORKERS"
}

if [[ -n "${E2E_WORKERS:-}" ]]; then
  workers_note="set by E2E_WORKERS"
  test_count="?"
else
  test_count=$(( \
    $(count_tests "--project=$PARALLEL_PROJECT" "--project=$GROUP_PROJECT_PATTERN" -- "$@") + \
    $(count_tests "--project=$SERIAL_PROJECT" --no-deps -- "$@") ))
  E2E_WORKERS="$(workers_for_count "$test_count")"
  if [[ "$stack" == "dev" ]] && (( E2E_WORKERS > DEV_STACK_MAX_WORKERS )); then
    E2E_WORKERS="$DEV_STACK_MAX_WORKERS"
  fi
  workers_note="$stack stack"
  export E2E_WORKERS
fi
if [[ "$test_count" == "?" ]]; then
  echo "e2e:spec: $E2E_WORKERS workers ($workers_note)"
else
  echo "e2e:spec: $test_count tests, $E2E_WORKERS workers ($workers_note)"
fi

run_pass() {
  local report="$1"; shift
  local project_args=()
  while [[ "$1" != "--" ]]; do project_args+=("--project=$1"); shift; done
  shift
  PLAYWRIGHT_HTML_OUTPUT_DIR="playwright-report/$report" \
    pnpm --dir "$ROOT_DIR" --filter @abyss/e2e test \
    "${project_args[@]}" --pass-with-no-tests --output="test-results/$report" "$@"
}

status=0
run_pass "$PARALLEL_PROJECT" "$PARALLEL_PROJECT" "$GROUP_PROJECT_PATTERN" -- "$@" || status=$?
serial_status=0
run_pass "$SERIAL_PROJECT" "$SERIAL_PROJECT" -- --no-deps "$@" || serial_status=$?
exit $(( status != 0 ? status : serial_status ))
