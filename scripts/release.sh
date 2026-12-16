#!/usr/bin/env bash
# Local release steps for the release-tag skill (ADR 0031 decision 5). The skill asks the questions; this script does the
# deterministic work and never pushes. A release is a set of app tags <app>@<x.y.z>; no repo tag exists (D29).
# Usage:
#   release.sh changes
#   release.sh spec                 asks the level per app, bumps, rolls CHANGELOG.md (Unreleased -> version)
#   release.sh bump --repo <major|minor|patch> [--app <app>=<major|minor|patch>]...
#   release.sh tag
# changes: JSON on stdout: repo_version, apps.<app>.{version, previous_tag, has_changes, commits}, repo_commits.
#          An app's base is the newest <app>@* tag reachable from HEAD (none: all of HEAD); repo_commits are the commits since the
#          newest app tag of any app that touch no app.
# bump:    refused on main, and while an app that has an app tag has a version with no tag; writes only the "version" field of the
#          root and the named apps' package.json; prints old -> new JSON.
# tag:     only on main at origin/main with a clean tree and a CHANGELOG.md heading of the root version; creates an annotated
#          <app>@<version> for each app whose tag does not exist (none: refused), each deployed one checked by release-apps.sh;
#          prints the push commands in groups of at most release_push_limit tags, deployed apps first.
set -euo pipefail

repo_root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "${repo_root}"

release_branch=main
release_remote=origin
any_app_tag_glob='*@[0-9]*'
release_push_limit=3
semver_pattern='^[0-9]+\.[0-9]+\.[0-9]+$'
levels=(major minor patch)
deployed_apps=(cms-api cms-admin web)
apps=("${deployed_apps[@]}")

# Source paths whose commits belong to an app: the app folder plus the shared packages it uses
paths_of_app() {
  case "$1" in
    cms-api) echo "apps/cms-api packages/base-config" ;;
    cms-admin | web) echo "apps/$1 packages/base-config packages/form-commons" ;;
    *) echo "apps/$1" ;;
  esac
}

fail() { echo "release.sh: $*" >&2; exit 1; }

is_in() { # <word> <list...>
  local word="$1" item
  shift
  for item in "$@"; do if [ "${item}" = "${word}" ]; then return 0; fi; done
  return 1
}

version_at() { # <ref> <package.json path>: version, or empty when the file does not exist at <ref>
  git show "$1:$2" 2>/dev/null | jq -r '.version // empty' || true
}

package_file_of() { if [ "$1" = repo ]; then echo package.json; else echo "apps/$1/package.json"; fi; }

app_tag_glob() { echo "$1@[0-9]*"; }

previous_app_tag() { git describe --tags --abbrev=0 --match "$(app_tag_glob "$1")" HEAD 2>/dev/null || true; }

app_tag_exists() { git rev-parse -q --verify "refs/tags/$1@$2" >/dev/null; }

require_clean_tree() { [ -z "$(git status --porcelain)" ] || fail "the working tree is not clean"; }

commits_json() { # <range> [pathspec...]: every commit of the range that touches a path (all when none), as [{sha, subject}]
  local range="$1" sha
  shift
  while read -r sha; do
    jq -cn --arg sha "${sha}" --arg subject "$(git log -1 --format=%s "${sha}")" '{sha: $sha, subject: $subject}'
  done < <(git rev-list --no-merges --full-history "${range}" -- "$@") | jq -s .
}

range_since() { if [ -n "$1" ]; then echo "$1..HEAD"; else echo HEAD; fi; }

# ---- changes -----------------------------------------------------------------------------------------------------------

cmd_changes() {
  local app previous_tag apps_json='{}'
  for app in "${apps[@]}"; do
    previous_tag="$(previous_app_tag "${app}")"
    local commits
    # shellcheck disable=SC2046
    commits="$(commits_json "$(range_since "${previous_tag}")" $(paths_of_app "${app}"))"
    apps_json="$(jq -c --arg app "${app}" --arg version "$(version_at HEAD "$(package_file_of "${app}")")" \
      --arg previous_tag "${previous_tag}" --argjson commits "${commits}" \
      '.[$app] = {version: $version, previous_tag: $previous_tag, has_changes: ($commits | length > 0), commits: $commits}' <<<"${apps_json}")"
  done

  local newest_app_tag repo_commits
  newest_app_tag="$(git describe --tags --abbrev=0 --match "${any_app_tag_glob}" HEAD 2>/dev/null || true)"
  repo_commits="$(commits_json "$(range_since "${newest_app_tag}")")"
  # A commit belongs to the repo when no app lists it; apps listing an older range never hide a newer repo commit
  jq -n --arg repo_version "$(version_at HEAD package.json)" --argjson apps "${apps_json}" --argjson all_commits "${repo_commits}" \
    '{repo_version: $repo_version, apps: $apps,
      repo_commits: [$all_commits[] | select(.sha as $sha | [$apps[].commits[].sha] | index($sha) | not)]}'
}

# ---- bump --------------------------------------------------------------------------------------------------------------

next_version() { # <version> <level>
  local major minor patch
  IFS=. read -r major minor patch <<<"$1"
  case "$2" in
    major) echo "$((major + 1)).0.0" ;;
    minor) echo "${major}.$((minor + 1)).0" ;;
    patch) echo "${major}.${minor}.$((patch + 1))" ;;
  esac
}

write_version() { # <package.json path> <new version>: replaces the first "version" value only, formatting kept
  NEW_VERSION="$2" perl -pi -e 'if (!$done && s/("version"\s*:\s*")[^"]*(")/$1$ENV{NEW_VERSION}$2/) { $done = 1 }' "$1"
}

cmd_bump() {
  local repo_level='' app_names=() app_levels=() arg name level
  while [ "$#" -gt 0 ]; do
    case "$1" in
      --repo) repo_level="${2:-}"; shift 2 || fail "--repo needs a level" ;;
      --app)
        arg="${2:-}"; shift 2 || fail "--app needs <app>=<level>"
        name="${arg%%=*}"; level="${arg#*=}"
        [ "${name}" != "${arg}" ] || fail "--app needs <app>=<level>, got '${arg}'"
        is_in "${name}" "${apps[@]}" || fail "unknown app '${name}'"
        is_in "${level}" "${levels[@]}" || fail "unknown level '${level}' for ${name}"
        app_names+=("${name}"); app_levels+=("${level}") ;;
      *) fail "unknown argument '$1'" ;;
    esac
  done
  is_in "${repo_level}" "${levels[@]}" || fail "--repo must be one of: ${levels[*]}"
  [ "$(git rev-parse --abbrev-ref HEAD)" != "${release_branch}" ] || fail "bump is refused on ${release_branch}; run it on develop"
  require_clean_tree

  local pending_app pending_version root_version
  for pending_app in "${apps[@]}"; do
    pending_version="$(version_at HEAD "$(package_file_of "${pending_app}")")"
    if [ -n "$(git tag -l "$(app_tag_glob "${pending_app}")")" ] && ! app_tag_exists "${pending_app}" "${pending_version}"; then
      fail "unfinished release: ${pending_app} ${pending_version} has no app tag; tag it on ${release_branch} first"
    fi
  done
  root_version="$(version_at HEAD package.json)"

  local result old new i
  old="${root_version}"
  [[ "${old}" =~ ${semver_pattern} ]] || fail "root version '${old}' is not x.y.z"
  new="$(next_version "${old}" "${repo_level}")"
  write_version package.json "${new}"
  result="$(jq -cn --arg old "${old}" --arg new "${new}" '{repo: {old: $old, new: $new}, apps: {}}')"
  for i in "${!app_names[@]}"; do
    name="${app_names[$i]}"
    old="$(version_at HEAD "$(package_file_of "${name}")")"
    [[ "${old}" =~ ${semver_pattern} ]] || fail "${name} version '${old}' is not x.y.z"
    new="$(next_version "${old}" "${app_levels[$i]}")"
    write_version "$(package_file_of "${name}")" "${new}"
    result="$(jq -c --arg app "${name}" --arg old "${old}" --arg new "${new}" '.apps[$app] = {old: $old, new: $new}' <<<"${result}")"
  done
  echo "${result}"
}

# ---- tag ---------------------------------------------------------------------------------------------------------------

cmd_tag() {
  [ "$(git rev-parse --abbrev-ref HEAD)" = "${release_branch}" ] || fail "tag runs on ${release_branch} only"
  git fetch "${release_remote}" "${release_branch}" --tags >&2 || fail "cannot fetch ${release_remote} ${release_branch}"
  [ "$(git rev-parse HEAD)" = "$(git rev-parse "${release_remote}/${release_branch}")" ] \
    || fail "HEAD is not ${release_remote}/${release_branch}; pull or push the merge first"
  require_clean_tree

  local root_version head_sha app app_version app_tags=()
  root_version="$(version_at HEAD package.json)"
  grep -qE "^## ${root_version//./\\.}( |$)" CHANGELOG.md || fail "CHANGELOG.md has no '## ${root_version}' heading"
  head_sha="$(git rev-parse HEAD)"
  for app in "${apps[@]}"; do
    app_version="$(version_at HEAD "$(package_file_of "${app}")")"
    if app_tag_exists "${app}" "${app_version}"; then continue; fi
    if is_in "${app}" "${deployed_apps[@]}"; then
      TAG_NAME="${app}@${app_version}" HEAD_SHA="${head_sha}" MAIN_REF="${release_remote}/${release_branch}" GITHUB_OUTPUT=/dev/null \
        bash .github/scripts/release-apps.sh >&2 || fail "release-apps.sh refused ${app}@${app_version}"
    fi
    app_tags+=("${app}@${app_version}")
  done
  [ "${#app_tags[@]}" -gt 0 ] || fail "nothing to tag: every app version already has its app tag"

  local app_tag
  for app_tag in "${app_tags[@]}"; do git tag -a "${app_tag}" -m "Release ${app_tag}" "${head_sha}"; done
  echo "Created: ${app_tags[*]}"
  echo "Push in this order, one command at a time (at most ${release_push_limit} tags per push):"
  local i
  for ((i = 0; i < ${#app_tags[@]}; i += release_push_limit)); do
    echo "  git push ${release_remote} ${app_tags[*]:i:release_push_limit}"
  done
}

# ---- spec --------------------------------------------------------------------------------------------------------------

# spec: asks a level for the repo (major, minor, patch) and for each app (none, patch, minor, major; an app without
# commits defaults to none), bumps the versions with bump, then rolls CHANGELOG.md: "## Unreleased" becomes
# "## <repo version> (<date>)" with the versions table, and a new empty "## Unreleased" goes above it. Nothing is committed.
ask_level() { # <label> <default> <allowed...>: prints the answer
  local label="$1" default="$2" answer
  shift 2
  read -r -p "${label} [$(IFS=/; echo "$*")], default ${default}: " answer </dev/tty || fail "no answer for ${label}"
  answer="${answer:-${default}}"
  is_in "${answer}" "$@" || fail "'${answer}' is not one of: $*"
  echo "${answer}"
}

roll_changelog() { # <repo version> <date>: moves the Unreleased entries under the new version heading
  python3 - "$1" "$2" <<'PY'
import json, re, sys

version, date = sys.argv[1], sys.argv[2]
apps = ["cms-api", "cms-admin", "web"]
rows = [("repo", version)] + [(app, json.load(open(f"apps/{app}/package.json"))["version"]) for app in apps]
table = "| App / package | Version |\n| ------------- | ------- |\n" + "".join(f"| {name} | {ver} |\n" for name, ver in rows)

text = open("CHANGELOG.md").read()
head = re.search(r"^## Unreleased\n", text, re.M)
if head is None:
    sys.exit("CHANGELOG.md has no '## Unreleased' heading")
start = head.end()
next_heading = re.search(r"^## ", text[start:], re.M)
end = start + next_heading.start() if next_heading else len(text)
body = text[start:end].strip("\n")
if not re.search(r"^- ", body, re.M):
    sys.exit("CHANGELOG.md '## Unreleased' has no entries")
rolled = (
    text[: head.start()]
    + "## Unreleased\n\n"
    + f"## {version} ({date})\n\n{table}\n{body}\n\n"
    + text[end:]
)
open("CHANGELOG.md", "w").write(rolled)
PY
}

cmd_spec() {
  [ "$#" -eq 0 ] || fail "spec takes no arguments; it asks for each level"
  [ -e /dev/tty ] || fail "spec asks for levels: run it in a terminal"
  [ "$(git rev-parse --abbrev-ref HEAD)" = develop ] || fail "spec runs on develop (the release commit is made there)"
  require_clean_tree

  local changes app default level repo_level root_version args=()
  changes="$(cmd_changes)"
  repo_level="$(ask_level "repo level" patch "${levels[@]}")"
  args=(--repo "${repo_level}")
  for app in "${apps[@]}"; do
    if [ "$(jq -r --arg app "${app}" '.apps[$app].has_changes' <<<"${changes}")" = true ]; then default=patch; else default=none; fi
    level="$(ask_level "${app}" "${default}" none "${levels[@]}")"
    [ "${level}" = none ] || args+=(--app "${app}=${level}")
  done

  cmd_bump "${args[@]}" >/dev/null
  root_version="$(jq -r .version package.json)"
  roll_changelog "${root_version}" "$(date +%F)"
  echo "Bumped to ${root_version}; CHANGELOG.md rolled. Review with git diff, then commit chore(root): release ${root_version} after your yes."
}

case "${1:-}" in
  changes) shift; cmd_changes "$@" ;;
  bump) shift; cmd_bump "$@" ;;
  spec) shift; cmd_spec "$@" ;;
  tag) shift; cmd_tag "$@" ;;
  *) fail "usage: release.sh changes | spec | bump --repo <level> [--app <app>=<level>]... | tag" ;;
esac
