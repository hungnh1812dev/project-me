#!/usr/bin/env bash
# Release set for an app tag push (ADR 0031 decisions 2 and 3): the tag's app gets an image and a deploy, no other app does.
# Usage: TAG_NAME=<app>@<x.y.z> HEAD_SHA=<sha> [MAIN_REF=origin/main] release-apps.sh
# The app and the version are TAG_NAME split at the last '@'. Fails (::error::, non-zero) unless the app is a deployed app,
# the version is x.y.z and equals version in apps/<app>/package.json at HEAD_SHA, and HEAD_SHA is an ancestor of MAIN_REF
# (a missing MAIN_REF fails closed). There is no change detection: a valid tag releases its app.
# Writes released_app and, per deployed app, <app>_affected, <app>_image and <app>_version (cms_api_*, cms_admin_*, web_*)
# to $GITHUB_OUTPUT, or to stdout when it is unset.
set -euo pipefail

apps=(cms-api cms-admin web)
semver_pattern='^[0-9]+\.[0-9]+\.[0-9]+$'

TAG_NAME="${TAG_NAME:-}"
HEAD_SHA="${HEAD_SHA:-}"
MAIN_REF="${MAIN_REF:-origin/main}"

if [ -z "${TAG_NAME}" ] || [ -z "${HEAD_SHA}" ]; then
  echo "::error::release-apps.sh needs TAG_NAME and HEAD_SHA" >&2
  exit 2
fi

fail() {
  echo "::error::$1" >&2
  exit 1
}

version_at() { # <ref> <package.json path>: version, or empty when the file does not exist at <ref>
  git show "$1:$2" 2>/dev/null | jq -r '.version // empty' || true
}

released_app="${TAG_NAME%@*}"
tag_version="${TAG_NAME##*@}"
case "${TAG_NAME}" in *@*) ;; *) fail "Tag '${TAG_NAME}' is not <app>@<x.y.z>" ;; esac

is_deployed_app=false
for app in "${apps[@]}"; do
  if [ "${app}" = "${released_app}" ]; then is_deployed_app=true; fi
done
if [ "${is_deployed_app}" != true ]; then
  fail "Tag '${TAG_NAME}': '${released_app}' is not a deployed app (${apps[*]})"
fi
if ! [[ "${tag_version}" =~ ${semver_pattern} ]]; then
  fail "Tag '${TAG_NAME}': version '${tag_version}' is not x.y.z"
fi

package_version="$(version_at "${HEAD_SHA}" "apps/${released_app}/package.json")"
if [ "${tag_version}" != "${package_version}" ]; then
  fail "Tag '${TAG_NAME}' does not match apps/${released_app}/package.json version '${package_version}' at ${HEAD_SHA}"
fi

if ! git merge-base --is-ancestor "${HEAD_SHA}" "${MAIN_REF}" 2>/dev/null; then
  fail "Tagged commit ${HEAD_SHA} is not an ancestor of ${MAIN_REF} (or ${MAIN_REF} is missing); a release comes from main only"
fi

outputs=("released_app=${released_app}")
for app in "${apps[@]}"; do
  key="${app//-/_}"
  is_released=false
  if [ "${app}" = "${released_app}" ]; then is_released=true; fi
  outputs+=("${key}_affected=${is_released}" "${key}_image=${is_released}" "${key}_version=$(version_at "${HEAD_SHA}" "apps/${app}/package.json")")
done

printf '%s\n' "${outputs[@]}" >>"${GITHUB_OUTPUT:-/dev/stdout}"
echo "Release ${TAG_NAME}" >&2
