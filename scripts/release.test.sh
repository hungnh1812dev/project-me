#!/usr/bin/env bash
# Tests for release.sh: per-app changes bases, bump levels, refusals, the Unreleased-to-release change log entry and the release
# commit, the pending-app-tag guard, every tag refusal, app tags only (no e2e), and publish pushes. Usage: bash scripts/release.test.sh
# Builds a throwaway repo with a local bare origin under $TMPDIR.
set -euo pipefail

scripts_dir="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
repo_dir="$(dirname "${scripts_dir}")"
work="$(mktemp -d "${TMPDIR:-/tmp}/release-test.XXXXXX")"
trap 'rm -rf "${work}"' EXIT
origin="${work}/origin.git"
repo="${work}/repo"
passed=0
failed=0

git init -q --bare -b main "${origin}"
git init -q -b main "${repo}"
cd "${repo}"
git config user.email test@example.test
git config user.name test
git config commit.gpgsign false
git remote add origin "${origin}"
mkdir -p apps/cms-api apps/cms-admin apps/web .github/scripts scripts
cp "${repo_dir}/.github/scripts/release-apps.sh" .github/scripts/
cp "${scripts_dir}/release.sh" scripts/

write_versions() { # root cms-api cms-admin web: two-space JSON with extra fields, like the real files
  local file index=0 versions=("$@")
  for file in package.json apps/cms-api/package.json apps/cms-admin/package.json apps/web/package.json; do
    printf '{\n  "name": "x",\n  "version": "%s",\n  "private": true\n}\n' "${versions[$index]}" >"${file}"
    index=$((index + 1))
  done
}
commit() { git add -A && git commit -qm "$1" && git rev-parse HEAD; }
add_unreleased() { # <entry>: adds a line under "## Unreleased" in CHANGELOG.md
  awk -v entry="- $1" '{ print } /^## Unreleased$/ { print ""; print entry }' CHANGELOG.md >"${work}/changelog.new" \
    && mv "${work}/changelog.new" CHANGELOG.md
}

release() { # args: sets $status, $output (stdout), $errors (stderr)
  status=0
  errors="$(mktemp -p "${work}")"
  output="$(bash scripts/release.sh "$@" 2>"${errors}")" || status=$?
}
release_with_input() { # <answers with \n escapes> <args...>: runs release.sh with those answers on stdin
  local input="$1"
  shift
  status=0
  errors="$(mktemp -p "${work}")"
  output="$(printf '%b' "${input}" | bash scripts/release.sh "$@" 2>"${errors}")" || status=$?
}
check() { # name yes|no
  if [ "$2" = yes ]; then echo "PASS $1"; passed=$((passed + 1)); else echo "FAIL $1: exit ${status}, output: ${output}, stderr: $(cat "${errors}")"; failed=$((failed + 1)); fi
}
yes_if() { if "$@"; then echo yes; else echo no; fi; }
refused() { yes_if test "${status}" -ne 0 -a -z "${output}"; }
refused_with() { yes_if grep -qF "$1" "${errors}"; }
json() { jq -r "$1" <<<"${output}"; }
head_files() { git show --name-only --format= HEAD | sort | paste -sd' ' -; }
expected_first_release_changelog() {
  grep -qF '## 0.1.0 (' CHANGELOG.md && grep -qF -- '- first entry' CHANGELOG.md \
    && grep -qE '^\| repo +\| 0\.1\.0 +\|$' CHANGELOG.md && grep -qE '^\| web +\| 1\.0\.0 +\|$' CHANGELOG.md \
    && ! grep -q e2e CHANGELOG.md && [ "$(grep -c '^## Unreleased$' CHANGELOG.md)" = 1 ]
}
tags_exist() { # tag names: every one is a local tag
  local tag
  for tag in "$@"; do git rev-parse -q --verify "refs/tags/${tag}" >/dev/null || return 1; done
}
origin_refs() { git --git-dir="${origin}" for-each-ref | sort; }

write_versions 0.0.1 0.0.1 0.0.1 0.0.1
printf '# Changelog\n\n## Unreleased\n\n- first entry\n' >CHANGELOG.md
first=$(commit "feat(cms-api): first")
echo a >apps/cms-api/a.ts && commit "feat(cms-api): add a" >/dev/null
echo w >apps/web/w.ts && commit "fix(web): fix w" >/dev/null
echo r >root.txt && commit "docs(root): root only" >/dev/null
git push -q origin main

# ---- changes without a previous tag
release changes
check "changes: no app tag, every app's base is all of HEAD" \
  "$(yes_if test "$(json '.apps["cms-api"].previous_tag')" = "" -a "$(json '.apps["cms-api"].commits | length')" = 2 -a "$(json '.repo_version')" = 0.0.1 -a "$(json '.apps.web.commits | length')" = 2)"
check "changes: has_changes per app, no affected flags" \
  "$(yes_if test "$(json '.apps["cms-api"].has_changes')" = true -a "$(json '.apps["cms-admin"].has_changes')" = true -a "$(json '.apps.web | has("is_affected")')" = false)"
check "changes: commit has sha and subject, repo commits apart" \
  "$(yes_if test "$(json '.apps.web.commits[0].subject')" = "fix(web): fix w" -a "$(json '.repo_commits | length')" = 1 -a "$(json '.repo_commits[0].subject')" = "docs(root): root only")"
check "changes: e2e is not an app" "$(yes_if test "$(json '.apps | has("e2e")')" = false)"

# ---- bump on develop: versions, change log entry, one release commit
git checkout -q -b develop
release bump --repo minor --app cms-api=patch --app web=major
check "bump: prints old and new" \
  "$(yes_if test "$(json '.repo.new')" = 0.1.0 -a "$(json '.apps["cms-api"].new')" = 0.0.2 -a "$(json '.apps.web.new')" = 1.0.0)"
check "bump: one release commit with the version files and the change log" \
  "$(yes_if test "$(git log -1 --format=%s)" = "chore(root): release 0.1.0" -a "$(head_files)" = "$(printf '%s\n' CHANGELOG.md apps/cms-api/package.json apps/web/package.json package.json | sort | paste -sd' ' -)" -a -z "$(git status --porcelain)")"
check "bump: formatting kept (only the version line differs)" \
  "$(yes_if test "$(git diff --numstat HEAD~1 HEAD -- package.json | cut -f1,2)" = "$(printf '1\t1')")"
check "bump: Unreleased entries move under the release heading, with the version table" "$(yes_if expected_first_release_changelog)"

release bump --repo patch --app nope=patch
check "bump: unknown app refused" "$(refused)"
release bump --repo patch --app web=huge
check "bump: unknown level refused" "$(refused)"
release bump --repo huge
check "bump: unknown repo level refused" "$(refused)"
echo dirt >dirt.txt
release bump --repo patch
check "bump: dirty tree refused" "$(refused_with 'not clean')"
rm dirt.txt
release bump --repo patch
check "bump: empty Unreleased refused" "$(refused_with 'nothing to release')"
git checkout -q main
release bump --repo patch
check "bump: refused on main" "$(refused_with 'refused on main')"
git checkout -q develop

add_unreleased "second entry" && commit "docs(root): second entry" >/dev/null
release bump --repo patch
check "bump: allowed while no app has an app tag" "$(yes_if test "${status}" -eq 0 -a "$(json '.repo.new')" = 0.1.1)"
git checkout -q main && git merge -q --ff-only develop

# ---- tag refusals
git checkout -q develop
release tag
check "tag: refused off main" "$(refused_with 'main only')"
git checkout -q main

release tag
check "tag: refused when HEAD is not origin/main" "$(refused_with 'is not origin/main')"
git push -q origin main

echo dirt >dirt.txt
release tag
check "tag: refused on a dirty tree" "$(refused_with 'not clean')"
rm dirt.txt

printf '# Changelog\n' >CHANGELOG.md && commit "docs(root): drop heading" >/dev/null && git push -q origin main
release tag
check "tag: refused without a CHANGELOG heading" "$(refused_with "no '## 0.1.1' heading")"
printf '# Changelog\n\n## Unreleased\n\n## 0.1.1 (2026-01-01)\n' >CHANGELOG.md && commit "docs(root): heading" >/dev/null && git push -q origin main

web_package_ok="$(cat apps/web/package.json)"
sed -i.bak 's/"version": "1.0.0"/"version": "1.0"/' apps/web/package.json && rm apps/web/package.json.bak
commit "chore(web): malformed app version" >/dev/null && git push -q origin main
release tag
check "tag: refused when release-apps.sh fails, no tag created" \
  "$(yes_if grep -qF 'release-apps.sh refused web@1.0' "${errors}")"
check "tag: refused when release-apps.sh fails, no tag created (none exists)" "$(yes_if test -z "$(git tag -l)")"
printf '%s\n' "${web_package_ok}" >apps/web/package.json && commit "chore(web): restore app version" >/dev/null && git push -q origin main

origin_refs_before="$(origin_refs)"

# ---- first release: every deployed app tagged, no repo tag, no e2e tag, nothing pushed
release tag
check "tag: first release tags every deployed app, no repo tag, no e2e tag" \
  "$(yes_if test "${status}" -eq 0 -a -n "$(git tag -l cms-api@0.0.2)" -a -n "$(git tag -l web@1.0.0)" -a -n "$(git tag -l cms-admin@0.0.1)" \
     -a -z "$(git tag -l 'e2e@*')" -a -z "$(git tag -l 'v*')")"
check "tag: tags are annotated" "$(yes_if test "$(git cat-file -t web@1.0.0)" = tag)"
check "tag: prints the created tags and the publish step" \
  "$(yes_if grep -qF 'Created: cms-api@0.0.2 cms-admin@0.0.1 web@1.0.0' <<<"${output}" && grep -qF 'release.sh publish' <<<"${output}")"
check "tag: nothing pushed" "$(yes_if test "$(origin_refs)" = "${origin_refs_before}")"

release tag
check "tag: refused with nothing to tag" "$(refused_with 'nothing to tag')"

# ---- publish: push the app tags of HEAD
git checkout -q develop
release publish
check "publish: refused off main" "$(refused_with 'main only')"
git checkout -q main
release publish
check "publish: pushes the three app tags of HEAD in one push" \
  "$(yes_if test "${status}" -eq 0 -a "$(grep -cE '^Pushed: cms-api@0\.0\.2 cms-admin@0\.0\.1 web@1\.0\.0$' <<<"${output}")" = 1)"
check "publish: origin has the three app tags" \
  "$(yes_if test "$(git --git-dir="${origin}" for-each-ref 'refs/tags/*' | wc -l | tr -d ' ')" = 3)"
release publish
check "publish: refused with nothing to publish" "$(refused_with 'nothing to publish')"

# ---- second release: per-app bases, pending guard, only the bumped app is tagged
git checkout -q develop && git merge -q --ff-only main
echo c >apps/cms-admin/c.ts && commit "feat(cms-admin): add c" >/dev/null
echo r2 >root2.txt && commit "docs(root): more root" >/dev/null
release changes
check "changes: base is the app's own tag, older commits dropped" \
  "$(yes_if test "$(json '.apps["cms-admin"].previous_tag')" = cms-admin@0.0.1 -a "$(json '.apps["cms-admin"].commits | length')" = 1 -a "$(json '.apps["cms-api"].commits | length')" = 0 \
     -a "$(json '.apps["cms-admin"].has_changes')" = true -a "$(json '.apps["cms-api"].has_changes')" = false)"
check "changes: repo commits since the newest app tag" \
  "$(yes_if test "$(json '.repo_commits | length')" = 1 -a "$(json '.repo_commits[0].subject')" = "docs(root): more root")"
add_unreleased "third entry" && commit "docs(root): third entry" >/dev/null
release bump --repo patch --app cms-admin=minor
check "bump: second release, cms-admin minor" "$(yes_if test "${status}" -eq 0 -a "$(json '.repo.new')" = 0.1.2 -a "$(json '.apps["cms-admin"].new')" = 0.1.0)"
release bump --repo patch
check "bump: refused while an app version has no app tag" "$(refused_with 'unfinished release: cms-admin 0.1.0')"
git checkout -q main && git merge -q --ff-only develop && git push -q origin main
origin_refs_before="$(origin_refs)"
release tag
check "tag: second release tags only the bumped app" \
  "$(yes_if test "${status}" -eq 0 -a -n "$(git tag -l cms-admin@0.1.0)" -a -z "$(git tag -l 'cms-api@0.0.3')" \
     && grep -qF 'Created: cms-admin@0.1.0' <<<"${output}")"
check "tag: nothing pushed after the second release" "$(yes_if test "$(origin_refs)" = "${origin_refs_before}")"
release publish
check "publish: pushes only the new tag" "$(yes_if test "${status}" -eq 0 && tags_exist cms-admin@0.1.0 && test "$(git --git-dir="${origin}" for-each-ref 'refs/tags/*' | wc -l | tr -d ' ')" = 4)"

# ---- third release: repo version only, nothing to tag
git checkout -q develop && git merge -q --ff-only main
add_unreleased "fourth entry" && commit "docs(root): fourth entry" >/dev/null
release bump --repo patch
check "bump: allowed once every app version is tagged" "$(yes_if test "${status}" -eq 0 -a "$(json '.repo.new')" = 0.1.3)"
git checkout -q main && git merge -q --ff-only develop && git push -q origin main
release tag
check "tag: repo-only release refused with nothing to tag" "$(refused_with 'nothing to tag')"

# ---- interactive bump (no flags): the apps, then the repo level, then each app's level
git checkout -q develop && git merge -q --ff-only main
add_unreleased "fifth entry" && commit "docs(root): fifth entry" >/dev/null
echo x >apps/web/x.ts && commit "fix(web): x" >/dev/null
release_with_input 'nope\n' bump
check "bump interactive: unknown app refused" "$(refused_with 'unknown app')"
release_with_input '' bump
check "bump interactive: no input refused" "$(refused_with 'no input')"
release_with_input 'cms-api\n' bump
check "bump interactive: app with no changes refused" "$(refused_with 'cms-api has no changes')"
release bump --repo patch --app cms-api=patch
check "bump flags: app with no changes refused" "$(refused_with 'cms-api has no changes')"
release_with_input 'web\nminor\nhuge\nmajor\n' bump
check "bump interactive: repo and app levels from the answers, invalid level asked again" \
  "$(yes_if test "${status}" -eq 0 -a "$(json '.repo.new')" = 0.2.0 -a "$(json '.apps.web.new')" = 2.0.0)"
add_unreleased "sixth entry" && commit "docs(root): sixth entry" >/dev/null
release_with_input '\nminor\n' bump
check "bump interactive: checks run before the questions, unfinished app versions refused" \
  "$(refused_with 'unfinished release: web 2.0.0')"

echo "${passed} passed, ${failed} failed"
[ "${failed}" -eq 0 ]
