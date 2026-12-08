#!/usr/bin/env bash
# Tests for release-apps.sh: each app tag releases only its app; refused tags (not deployed, bad semver, version mismatch,
# commit off main, missing main ref); an ancestor of main that is not the tip passes; never a warning.
# Usage: bash .github/scripts/release-apps.test.sh
# Builds a throwaway git repo under $TMPDIR.
set -euo pipefail

scripts_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
work="$(mktemp -d "${TMPDIR:-/tmp}/release-apps-test.XXXXXX")"
trap 'rm -rf "${work}"' EXIT
repo="${work}/repo"
passed=0
failed=0

git init -q -b main "${repo}"
cd "${repo}"
git config user.email test@example.test
git config user.name test
git config commit.gpgsign false
mkdir -p apps/cms-api apps/cms-admin apps/web .github/scripts
cp "${scripts_dir}/release-apps.sh" .github/scripts/

write_versions() { # cms-api cms-admin web
  jq -n --arg v "$1" '{version: $v}' >apps/cms-api/package.json
  jq -n --arg v "$2" '{version: $v}' >apps/cms-admin/package.json
  jq -n --arg v "$3" '{version: $v}' >apps/web/package.json
}
commit() { git add -A && git commit -qm "$1" && git rev-parse HEAD; }

write_versions 1.2.3 2.3.4 3.4.5
first=$(commit first)
echo x >later.txt
tip=$(commit later)

run_release() { # tag sha [main_ref, default: main]: sets $status, $output (stdout), $errors (stderr)
  status=0
  errors="$(mktemp -p "${work}")"
  output="$(env -i PATH="${PATH}" TAG_NAME="$1" HEAD_SHA="$2" MAIN_REF="${3:-main}" \
    bash .github/scripts/release-apps.sh 2>"${errors}")" || status=$?
}
check() { # name yes|no
  if [ "$2" = yes ]; then echo "PASS $1"; passed=$((passed + 1)); else echo "FAIL $1: exit ${status}, output: ${output}, stderr: $(cat "${errors}")"; failed=$((failed + 1)); fi
}
has() { grep -qxF "$1" <<<"$output" && echo yes || echo no; }
no_warning() { [ -z "$(grep -F '::warning::' "${errors}" || true)" ] && echo yes || echo no; }
refused() { [ "$status" -ne 0 ] && grep -qF '::error::' "${errors}" && [ "$(no_warning)" = yes ] && echo yes || echo no; }

run_release cms-api@1.2.3 "${tip}"
check "cms-api tag releases only cms-api" \
  "$([ "$(has released_app=cms-api)$(has cms_api_image=true)$(has cms_api_affected=true)$(has cms_api_version=1.2.3)$(has cms_admin_image=false)$(has web_affected=false)$(no_warning)" = yesyesyesyesyesyesyes ] && echo yes || echo no)"
run_release cms-admin@2.3.4 "${tip}"
check "cms-admin tag releases only cms-admin" \
  "$([ "$(has released_app=cms-admin)$(has cms_admin_image=true)$(has cms_admin_version=2.3.4)$(has cms_api_image=false)$(has web_image=false)" = yesyesyesyesyes ] && echo yes || echo no)"
run_release web@3.4.5 "${tip}"
check "web tag releases only web" \
  "$([ "$(has released_app=web)$(has web_image=true)$(has web_affected=true)$(has cms_api_affected=false)$(has cms_admin_image=false)" = yesyesyesyesyes ] && echo yes || echo no)"

run_release e2e@1.0.0 "${tip}"
check "e2e tag refused" "$(refused)"
run_release unknown@1.0.0 "${tip}"
check "unknown app refused" "$(refused)"
run_release cms-api@1.2 "${tip}"
check "non x.y.z version refused" "$(refused)"
run_release cms-api@v1.2.3 "${tip}"
check "v-prefixed version refused" "$(refused)"
run_release cms-api@1.2.4 "${tip}"
check "version differing from package.json refused" "$(refused)"
run_release v1.2.3 "${tip}"
check "tag without an app refused" "$(refused)"

run_release cms-api@1.2.3 "${first}"
check "ancestor of main that is not the tip passes" "$([ "$status" -eq 0 ] && [ "$(has cms_api_image=true)" = yes ] && [ "$(no_warning)" = yes ] && echo yes || echo no)"

run_release cms-api@1.2.3 "${tip}" missing-ref
check "missing main ref fails closed" "$(refused)"

git checkout -q -b side
echo 'z' >side.txt
side=$(commit "off main")
run_release cms-api@1.2.3 "${side}" main
check "commit not on main refused" "$(refused)"

echo "${passed} passed, ${failed} failed"
[ "${failed}" -eq 0 ]
