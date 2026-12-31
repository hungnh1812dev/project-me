#!/usr/bin/env bash
# The publish rule of the CI entrypoint: which apps publish in this run.
# An app publishes only when the event builds images, the app has an image to build, its app flow succeeded,
# and on a tag the repo job succeeded too. Any other value (empty, failure, skipped, cancelled) means no publish.
# Usage: REF_TYPE=<branch|tag> SHOULD_BUILD_IMAGE=<bool> REPO_RESULT=<result> \
#        CMS_API_IMAGE=<bool> CMS_API_RESULT=<result> CMS_ADMIN_IMAGE=<bool> CMS_ADMIN_RESULT=<result> \
#        WEB_IMAGE=<bool> WEB_RESULT=<result> publish-gate.sh
# Writes should_publish_<app> (cms_api, cms_admin, web) to $GITHUB_OUTPUT, or to stdout when it is unset.
# A new app is one name in the list below.
set -euo pipefail

REF_TYPE="${REF_TYPE:-branch}"
SHOULD_BUILD_IMAGE="${SHOULD_BUILD_IMAGE:-}"
REPO_RESULT="${REPO_RESULT:-}"

APPS=(CMS_API CMS_ADMIN WEB)

should_publish() {
  local image_var="${1}_IMAGE" result_var="${1}_RESULT"
  [ "$SHOULD_BUILD_IMAGE" = true ] || return 1
  [ "${!image_var:-}" = true ] || return 1
  [ "${!result_var:-}" = success ] || return 1
  [ "$REF_TYPE" != tag ] || [ "$REPO_RESULT" = success ] || return 1
}

{
  for app in "${APPS[@]}"; do
    lower=$(tr '[:upper:]' '[:lower:]' <<<"$app")
    if should_publish "$app"; then echo "should_publish_${lower}=true"; else echo "should_publish_${lower}=false"; fi
  done
} >>"${GITHUB_OUTPUT:-/dev/stdout}"
