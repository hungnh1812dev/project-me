#!/usr/bin/env bash
# Local release steps, run by hand. A release is a set of app tags <app>@<x.y.z>; no repo tag exists (D29). e2e has no version
# and no tag here. Flow: on develop run bump (versions, change log, release commit; push it yourself); on main run tag (annotated
# app tags on origin/main), then publish (pushes those tags).
# Usage:
#   release.sh changes
#   release.sh bump --repo <major|minor|patch> [--app <app>=<major|minor|patch>]...
#   release.sh tag
#   release.sh publish
# changes: JSON on stdout: repo_version, apps.<app>.{version, previous_tag, has_changes, commits}, repo_commits.
#          An app's base is the newest <app>@* tag reachable from HEAD (none: all of HEAD); repo_commits are the commits since the
#          newest app tag of any app that touch no app.
# bump:    with no arguments, asks which apps to bump and the level of the repo and of each chosen app (changesets-style); with
#          flags, uses them as given. Refused on main, on a dirty tree, while an app that has an app tag has a version with no tag, and when the entries under
#          "## Unreleased" in CHANGELOG.md are empty. Writes the root and named apps' "version" fields, moves the Unreleased entries
#          under a new "## <repo version> (<date>)" heading with a version table, commits them as "chore(root): release <version>"
#          and prints old -> new JSON. Nothing is pushed.
# tag:     only on main at origin/main with a clean tree and a CHANGELOG.md heading of the root version; creates an annotated
#          <app>@<version> for each app whose tag does not exist (none: refused), each deployed one checked by release-apps.sh.
#          Nothing is pushed.
# publish: only on main at origin/main with a clean tree; pushes the app tags of HEAD that origin does not have, in groups of at
#          most release_push_limit tags, deployed apps first.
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

app_has_changes() { # <app>: true when a commit since the app's previous app tag touches its paths
  # shellcheck disable=SC2046
  [ -n "$(git rev-list --no-merges --full-history "$(range_since "$(previous_app_tag "$1")")" -- $(paths_of_app "$1"))" ]
}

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

release_table() { # the version table of the release entry, read from the package files of the working tree
  local app
  printf '| %-13s | %-7s |\n' 'App / package' 'Version' '-------------' '-------' repo "$(jq -r .version package.json)"
  for app in "${deployed_apps[@]}"; do
    printf '| %-13s | %-7s |\n' "${app}" "$(jq -r .version "$(package_file_of "${app}")")"
  done
}

ask_level() { # <prompt>: reads one bump level into REPLY_LEVEL, asking again on an unknown answer
  local answer
  while true; do
    printf '%s' "$1" >&2
    IFS= read -r answer || fail "no input"
    if is_in "${answer}" "${levels[@]}"; then REPLY_LEVEL="${answer}"; return 0; fi
    echo "  choose one of: ${levels[*]}" >&2
  done
}

menu_key() { # sets MENU_KEY: one key press; an arrow key comes as ESC [ A / ESC [ B, enter as an empty key
  local rest=""
  IFS= read -rsn1 MENU_KEY || fail "no input"
  if [ "${MENU_KEY}" = $'\033' ]; then IFS= read -rsn2 rest || true; MENU_KEY="${MENU_KEY}${rest}"; fi
}

is_disabled() { # <index>: true when MENU_DISABLED (space-separated indexes) lists the item, which cannot be toggled
  case " ${MENU_DISABLED:-} " in *" $1 "*) return 0 ;; esac
  return 1
}

menu() { # <multi: yes|no> <title> <items...>: arrows move, space toggles (multi), enter confirms. Sets MENU_CURSOR and
  # MENU_CHECKED (0/1 per item). Draws on stderr and clears itself when done.
  local multi="$1" title="$2" n i pointer box saved
  shift 2
  local items=("$@")
  n=${#items[@]}
  MENU_CURSOR=0
  MENU_CHECKED=()
  for ((i = 0; i < n; i++)); do MENU_CHECKED[i]=0; done
  saved="$(stty -g)"
  trap 'stty "${saved}"; exit 130' INT
  stty -echo -icanon min 1 time 0
  printf '%s\n' "${title}" >&2
  while true; do
    for ((i = 0; i < n; i++)); do
      pointer="  "; [ "${i}" -eq "${MENU_CURSOR}" ] && pointer="> "
      box=""
      if [ "${multi}" = yes ]; then if [ "${MENU_CHECKED[i]}" = 1 ]; then box="[x] "; else box="[ ] "; fi; fi
      printf '\033[2K%s%s%s\n' "${pointer}" "${box}" "${items[i]}" >&2
    done
    menu_key
    case "${MENU_KEY}" in
      $'\033[A' | k) MENU_CURSOR=$(((MENU_CURSOR + n - 1) % n)) ;;
      $'\033[B' | j) MENU_CURSOR=$(((MENU_CURSOR + 1) % n)) ;;
      ' ') if [ "${multi}" = yes ] && ! is_disabled "${MENU_CURSOR}"; then MENU_CHECKED[MENU_CURSOR]=$((1 - MENU_CHECKED[MENU_CURSOR])); fi ;;
      '') break ;;
    esac
    printf '\033[%dA' "${n}" >&2
  done
  stty "${saved}"
  trap - INT
  printf '\033[%dA\033[J' "$((n + 1))" >&2
}

prompt_bump_plan_tty() { # arrow-key picker, changesets-style: the apps to bump, then the repo level, then each app's level
  local labels=() i name picked=""
  MENU_DISABLED=""
  for ((i = 0; i < ${#deployed_apps[@]}; i++)); do
    name="${deployed_apps[i]}"
    labels+=("$(printf '%-10s %s' "${name}" "$(version_at HEAD "$(package_file_of "${name}")")")")
    if ! app_has_changes "${name}"; then
      labels[i]="${labels[i]}  (no changes, cannot be picked)"
      MENU_DISABLED="${MENU_DISABLED} ${i}"
    fi
  done
  menu yes "Which apps should be bumped? (arrows move, space toggles, enter confirms)" "${labels[@]}"
  for ((i = 0; i < ${#deployed_apps[@]}; i++)); do
    if [ "${MENU_CHECKED[i]}" = 1 ]; then picked="${picked} ${i}"; fi
  done
  menu no "Repo bump (now $(version_at HEAD package.json)):" "${levels[@]}"
  repo_level="${levels[MENU_CURSOR]}"
  # shellcheck disable=SC2086
  for i in ${picked}; do
    name="${deployed_apps[i]}"
    menu no "${name} bump (now $(version_at HEAD "$(package_file_of "${name}")")):" "${levels[@]}"
    app_names+=("${name}"); app_levels+=("${levels[MENU_CURSOR]}")
  done
}

prompt_bump_plan() { # no flags given: the picker in a terminal, typed answers from a pipe
  if [ -t 0 ]; then prompt_bump_plan_tty; else prompt_bump_plan_typed; fi
}

prompt_bump_plan_typed() { # typed answers: names of the apps (empty for none), the repo level, then each app's level
  local line name
  echo "Versions now:" >&2
  printf '  %-9s %s\n' repo "$(version_at HEAD package.json)" >&2
  for name in "${deployed_apps[@]}"; do printf '  %-9s %s\n' "${name}" "$(version_at HEAD "$(package_file_of "${name}")")" >&2; done
  printf 'Apps to bump (names separated by spaces, empty for none): ' >&2
  IFS= read -r line || fail "no input"
  # shellcheck disable=SC2086
  for name in ${line}; do
    is_in "${name}" "${deployed_apps[@]}" || fail "unknown app '${name}'"
    app_has_changes "${name}" || fail "${name} has no changes since its last app tag"
  done
  ask_level "Repo bump (${levels[*]}): "
  repo_level="${REPLY_LEVEL}"
  # shellcheck disable=SC2086
  for name in ${line}; do
    ask_level "${name} bump (${levels[*]}): "
    app_names+=("${name}"); app_levels+=("${REPLY_LEVEL}")
  done
}

cmd_bump() {
  local repo_level='' app_names=() app_levels=() arg name level interactive=no
  [ "$#" -gt 0 ] || interactive=yes
  while [ "$#" -gt 0 ]; do
    case "$1" in
      --repo) repo_level="${2:-}"; shift 2 || fail "--repo needs a level" ;;
      --app)
        arg="${2:-}"; shift 2 || fail "--app needs <app>=<level>"
        name="${arg%%=*}"; level="${arg#*=}"
        [ "${name}" != "${arg}" ] || fail "--app needs <app>=<level>, got '${arg}'"
        is_in "${name}" "${apps[@]}" || fail "unknown app '${name}'"
        app_has_changes "${name}" || fail "${name} has no changes since its last app tag"
        is_in "${level}" "${levels[@]}" || fail "unknown level '${level}' for ${name}"
        app_names+=("${name}"); app_levels+=("${level}") ;;
      *) fail "unknown argument '$1'" ;;
    esac
  done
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

  local unreleased_line entries
  unreleased_line="$(grep -n '^## Unreleased$' CHANGELOG.md | head -n 1 | cut -d: -f1 || true)"
  [ -n "${unreleased_line}" ] || fail "CHANGELOG.md has no '## Unreleased' heading"
  entries="$(awk -v start="${unreleased_line}" 'NR > start && /^## / { exit } NR > start { print }' CHANGELOG.md)"
  grep -q '[^[:space:]]' <<<"${entries}" || fail "nothing to release: '## Unreleased' in CHANGELOG.md has no entries"

  if [ "${interactive}" = yes ]; then prompt_bump_plan; fi
  is_in "${repo_level}" "${levels[@]}" || fail "--repo must be one of: ${levels[*]}"

  local repo_new result old new i name_file
  [[ "${root_version}" =~ ${semver_pattern} ]] || fail "root version '${root_version}' is not x.y.z"
  repo_new="$(next_version "${root_version}" "${repo_level}")"
  write_version package.json "${repo_new}"
  result="$(jq -cn --arg old "${root_version}" --arg new "${repo_new}" '{repo: {old: $old, new: $new}, apps: {}}')"
  for i in "${!app_names[@]}"; do
    name="${app_names[$i]}"
    name_file="$(package_file_of "${name}")"
    old="$(version_at HEAD "${name_file}")"
    [[ "${old}" =~ ${semver_pattern} ]] || fail "${name} version '${old}' is not x.y.z"
    new="$(next_version "${old}" "${app_levels[$i]}")"
    write_version "${name_file}" "${new}"
    result="$(jq -c --arg app "${name}" --arg old "${old}" --arg new "${new}" '.apps[$app] = {old: $old, new: $new}' <<<"${result}")"
  done

  # The Unreleased entries become the body of the new release: the heading and version table go right under "## Unreleased"
  local table changelog package_files=() app
  table="$(release_table)"
  changelog="$({
    head -n "${unreleased_line}" CHANGELOG.md
    echo
    echo "## ${repo_new} ($(date +%F))"
    echo
    printf '%s\n' "${table}"
    tail -n +"$((unreleased_line + 1))" CHANGELOG.md
  })"
  printf '%s\n' "${changelog}" >CHANGELOG.md

  for app in "${deployed_apps[@]}"; do package_files+=("$(package_file_of "${app}")"); done
  git commit -q -m "chore(root): release ${repo_new}" -- package.json CHANGELOG.md "${package_files[@]}"
  echo "Committed: chore(root): release ${repo_new}" >&2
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
    TAG_NAME="${app}@${app_version}" HEAD_SHA="${head_sha}" MAIN_REF="${release_remote}/${release_branch}" GITHUB_OUTPUT=/dev/null \
      bash .github/scripts/release-apps.sh >&2 || fail "release-apps.sh refused ${app}@${app_version}"
    app_tags+=("${app}@${app_version}")
  done
  [ "${#app_tags[@]}" -gt 0 ] || fail "nothing to tag: every app version already has its app tag"

  local app_tag
  for app_tag in "${app_tags[@]}"; do git tag -a "${app_tag}" -m "Release ${app_tag}" "${head_sha}"; done
  echo "Created: ${app_tags[*]}"
  echo "Next: scripts/release.sh publish pushes them to ${release_remote}"
}

# ---- publish -----------------------------------------------------------------------------------------------------------

cmd_publish() {
  [ "$(git rev-parse --abbrev-ref HEAD)" = "${release_branch}" ] || fail "publish runs on ${release_branch} only"
  git fetch "${release_remote}" "${release_branch}" --tags >&2 || fail "cannot fetch ${release_remote} ${release_branch}"
  [ "$(git rev-parse HEAD)" = "$(git rev-parse "${release_remote}/${release_branch}")" ] \
    || fail "HEAD is not ${release_remote}/${release_branch}; pull or push the merge first"
  require_clean_tree

  local app tag i group=() tags=()
  for app in "${deployed_apps[@]}"; do
    while read -r tag; do
      [ -n "${tag}" ] || continue
      if ! git ls-remote --exit-code --tags "${release_remote}" "refs/tags/${tag}" >/dev/null 2>&1; then tags+=("${tag}"); fi
    done < <(git tag --points-at HEAD -l "$(app_tag_glob "${app}")")
  done
  [ "${#tags[@]}" -gt 0 ] || fail "nothing to publish: every app tag of HEAD is already on ${release_remote}"

  for ((i = 0; i < ${#tags[@]}; i += release_push_limit)); do
    group=("${tags[@]:i:release_push_limit}")
    git push "${release_remote}" "${group[@]}" >&2 || fail "push failed: ${group[*]}"
    echo "Pushed: ${group[*]}"
  done
}

if [ "${BASH_SOURCE[0]}" = "$0" ]; then
  case "${1:-}" in
    changes) shift; cmd_changes "$@" ;;
    bump) shift; cmd_bump "$@" ;;
    tag) shift; cmd_tag "$@" ;;
    publish) shift; cmd_publish "$@" ;;
    *) fail "usage: release.sh changes | bump --repo <level> [--app <app>=<level>]... | tag | publish" ;;
  esac
fi
