#!/usr/bin/env bash
# Tests for publish-gate.sh: the truth table of the publish rule for a branch and a tag.
# Usage: bash .github/scripts/publish-gate.test.sh
set -euo pipefail

script="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/publish-gate.sh"
passed=0
failed=0

# run_script [VAR=value ...]: clean environment; sets $output (stdout). Defaults: main push, every app has an image and passed.
run_script() {
  output="$(env -i PATH="${PATH}" REF_TYPE=branch SHOULD_BUILD_IMAGE=true REPO_RESULT=failure \
    CMS_API_IMAGE=true CMS_API_RESULT=success CMS_ADMIN_IMAGE=true CMS_ADMIN_RESULT=success \
    WEB_IMAGE=true WEB_RESULT=success "$@" bash "${script}" 2>/dev/null)" || true
}

# expect name cms_api cms_admin web: each true|false
expect() {
  local want
  want=$(printf 'should_publish_cms_api=%s\nshould_publish_cms_admin=%s\nshould_publish_web=%s' "$2" "$3" "$4")
  if [ "$output" = "$want" ]; then echo "PASS $1"; passed=$((passed + 1)); else echo "FAIL $1: ${output}"; failed=$((failed + 1)); fi
}

run_script; expect "branch: every green app publishes, repo result ignored" true true true
run_script SHOULD_BUILD_IMAGE=false; expect "develop or staging: no image build, no publish" false false false
run_script SHOULD_BUILD_IMAGE=; expect "changes failed (empty outputs): no publish" false false false
run_script CMS_ADMIN_IMAGE=false; expect "app without a new image does not publish" true false true
run_script WEB_RESULT=failure; expect "failed app flow blocks only that app" true true false
run_script CMS_API_RESULT=skipped; expect "skipped app flow does not publish" false true true
run_script CMS_API_RESULT=cancelled; expect "cancelled app flow does not publish" false true true
run_script CMS_API_RESULT=; expect "empty app result does not publish" false true true

tag_env=(REF_TYPE=tag CMS_ADMIN_IMAGE=false WEB_IMAGE=false CMS_ADMIN_RESULT=skipped WEB_RESULT=skipped)
run_script "${tag_env[@]}" REPO_RESULT=success; expect "tag: app and repo green publishes only the tag's app" true false false
run_script "${tag_env[@]}" REPO_RESULT=failure; expect "tag: repo failed blocks publish" false false false
run_script "${tag_env[@]}" REPO_RESULT=skipped; expect "tag: repo skipped blocks publish" false false false
run_script "${tag_env[@]}" REPO_RESULT=success CMS_API_RESULT=failure; expect "tag: app flow failed blocks publish" false false false

out_file="$(mktemp)"
env -i PATH="${PATH}" GITHUB_OUTPUT="$out_file" SHOULD_BUILD_IMAGE=true WEB_IMAGE=true WEB_RESULT=success bash "$script" >/dev/null
if [ "$(cat "$out_file")" = "$(printf 'should_publish_cms_api=false\nshould_publish_cms_admin=false\nshould_publish_web=true')" ]; then
  echo "PASS writes to GITHUB_OUTPUT when set"; passed=$((passed + 1))
else
  echo "FAIL writes to GITHUB_OUTPUT when set"; failed=$((failed + 1))
fi
rm -f "$out_file"

echo "${passed} passed, ${failed} failed"
[ "$failed" -eq 0 ]
