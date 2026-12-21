#!/usr/bin/env bash
# Used by scripts/dev-stack.sh `demo`: turns reviewer access on and loads the
# sample content in a running dev stack. Source it; do not run it.
#
# The caller sets API_PORT, LOOPBACK, API_PREFIX and STACK_OWNER_EMAIL /
# STACK_OWNER_PASSWORD (stack_generate_credentials). The access token stays in
# DEMO_OWNER_TOKEN (a shell variable); it is never written to a file or printed.

DEMO_LOGIN_PATH="/auth/login"
DEMO_REVIEWER_SETTINGS_PATH="/reviewer/settings"
DEMO_HTTP_STATUS_FORMAT='%{http_code}'
DEMO_TOKEN_FIELD="accessToken"
DEMO_REQUEST_TIMEOUT_SECONDS=30
DEMO_DOCUMENTS_PATH="/documents"
DEMO_SINGLE_KIND="single"
DEMO_COLLECTION_KIND="collection"
DEMO_PUBLISH_SEGMENT="publish"
DEMO_SEED_CONTENT_SCRIPT="$ROOT_DIR/scripts/smoke/SeedContent.mjs"
DEMO_CONTENT_EXTENSION=".json"

demo_api_url() { echo "http://$LOOPBACK:$API_PORT$API_PREFIX$1"; }

# demo_sign_in_owner: POST /auth/login as the stack owner. The body goes through
# stdin so the password never shows in a process list.
demo_sign_in_owner() {
  local login_json response status
  login_json="$(DEMO_EMAIL="$STACK_OWNER_EMAIL" DEMO_PASSWORD="$STACK_OWNER_PASSWORD" DEMO_TURNSTILE_TOKEN="$STACK_TURNSTILE_DUMMY_TOKEN" node -e \
    'process.stdout.write(JSON.stringify({ email: process.env.DEMO_EMAIL, password: process.env.DEMO_PASSWORD, turnstileToken: process.env.DEMO_TURNSTILE_TOKEN }))')"
  response="$(printf '%s' "$login_json" | curl -sS --max-time "$DEMO_REQUEST_TIMEOUT_SECONDS" \
    -w "\n$DEMO_HTTP_STATUS_FORMAT" -X POST -H 'Content-Type: application/json' \
    --data-binary @- "$(demo_api_url "$DEMO_LOGIN_PATH")")"
  status="${response##*$'\n'}"
  if [[ "$status" != 2* ]]; then
    echo "Demo setup: owner sign-in failed (HTTP $status)." >&2
    return 1
  fi
  DEMO_OWNER_TOKEN="$(printf '%s' "${response%$'\n'*}" | DEMO_TOKEN_FIELD="$DEMO_TOKEN_FIELD" node -e \
    'let body = ""; process.stdin.on("data", (chunk) => (body += chunk)).on("end", () => process.stdout.write(String(JSON.parse(body)[process.env.DEMO_TOKEN_FIELD] ?? "")))')"
  [[ -n "$DEMO_OWNER_TOKEN" ]] || { echo "Demo setup: owner sign-in returned no access token." >&2; return 1; }
}

# demo_enable_reviewer: PUT /reviewer/settings { enabled: true }.
demo_enable_reviewer() {
  local status
  status="$(printf 'Authorization: Bearer %s\n' "$DEMO_OWNER_TOKEN" | curl -sS --max-time "$DEMO_REQUEST_TIMEOUT_SECONDS" \
    -o /dev/null -w "$DEMO_HTTP_STATUS_FORMAT" -X PUT \
    -H @- -H 'Content-Type: application/json' --data '{"enabled":true}' \
    "$(demo_api_url "$DEMO_REVIEWER_SETTINGS_PATH")")"
  if [[ "$status" != 2* ]]; then
    echo "Demo setup: enabling reviewer access failed (HTTP $status)." >&2
    return 1
  fi
}

# demo_send_json <method> <path> <body>: sends JSON as the owner. Sets
# DEMO_RESPONSE_BODY and DEMO_RESPONSE_STATUS; the body is only ever shown for
# these content calls.
demo_send_json() {
  local response
  response="$(printf 'Authorization: Bearer %s\n' "$DEMO_OWNER_TOKEN" | curl -sS --max-time "$DEMO_REQUEST_TIMEOUT_SECONDS" \
    -w "\n$DEMO_HTTP_STATUS_FORMAT" -X "$1" -H @- -H 'Content-Type: application/json' \
    --data-binary "$3" "$(demo_api_url "$2")")"
  DEMO_RESPONSE_STATUS="${response##*$'\n'}"
  DEMO_RESPONSE_BODY="${response%$'\n'*}"
}

demo_post_json() { demo_send_json POST "$1" "$2"; }

# demo_json_field <json> <field>: prints one top-level field of a JSON text.
demo_json_field() {
  printf '%s' "$1" | DEMO_FIELD="$2" node -e \
    'let body = ""; process.stdin.on("data", (chunk) => (body += chunk)).on("end", () => process.stdout.write(String(JSON.parse(body)[process.env.DEMO_FIELD] ?? "")))'
}

# demo_document_path <kind> <slug> [document id]: a single type has no document id in its path,
# and a collection create (no id given) posts to the type path.
demo_document_path() {
  if [[ "$1" == "$DEMO_SINGLE_KIND" || -z "${3:-}" ]]; then echo "$DEMO_DOCUMENTS_PATH/$1/$2"; else echo "$DEMO_DOCUMENTS_PATH/$1/$2/$3"; fi
}

# demo_seed_content: creates and publishes one document per content type, from the
# create bodies SeedContent.mjs builds from the web mocks (the smoke stack seeds the
# same ones). The folder name is the kind, the file name the content type slug; the file is the create body.
demo_seed_content() {
  local file slug kind document_id version content_dir
  content_dir="$(mktemp -d)"
  node "$DEMO_SEED_CONTENT_SCRIPT" "$content_dir" || { rm -rf "$content_dir"; echo "Demo setup: building the content bodies failed." >&2; return 1; }
  for file in "$content_dir"/*/*"$DEMO_CONTENT_EXTENSION"; do
    slug="$(basename "$file" "$DEMO_CONTENT_EXTENSION")"
    kind="$(basename "$(dirname "$file")")"
    demo_post_json "$(demo_document_path "$kind" "$slug")" "$(cat "$file")"
    if [[ "$DEMO_RESPONSE_STATUS" != 2* ]]; then
      echo "Demo setup: creating '$slug' failed (HTTP $DEMO_RESPONSE_STATUS)." >&2
      rm -rf "$content_dir"
      return 1
    fi
    document_id="$(demo_json_field "$DEMO_RESPONSE_BODY" documentId)"
    version="$(demo_json_field "$DEMO_RESPONSE_BODY" version)"
    demo_post_json "$(demo_document_path "$kind" "$slug" "$document_id")/$DEMO_PUBLISH_SEGMENT" "{\"expectedVersion\":$version}"
    if [[ "$DEMO_RESPONSE_STATUS" != 2* ]]; then
      echo "Demo setup: publishing '$slug' failed (HTTP $DEMO_RESPONSE_STATUS)." >&2
      rm -rf "$content_dir"
      return 1
    fi
  done
  rm -rf "$content_dir"
}

# Used by `dev-stack.sh seed` (an opt-in extra on a running dev stack, so specs that expect
# an empty library or an empty collection keep working): one media file and one document
# that is published and then edited, so it holds a draft that differs from the published copy.
# The document is a second CV with isMain false, so it differs from the seeded main one.
DEMO_MEDIA_PATH="/media"
DEMO_SEED_DOCUMENT_SLUG="page-cv-a"
DEMO_SEED_DRAFT_VALUES='{"summary":"<p>Edited after publishing, so this document holds a draft.</p>"}'
DEMO_SEED_MEDIA_NAME="seed-image.png"
DEMO_SEED_MEDIA_ALT="Seed image"
DEMO_SEED_MEDIA_MIME="image/png"
# A 1x1 PNG.
DEMO_SEED_MEDIA_BASE64="iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg=="

# demo_seed_media: uploads one image (multipart: a `file` part and an `alt` field).
demo_seed_media() {
  local image_file status
  image_file="$(mktemp)"
  printf '%s' "$DEMO_SEED_MEDIA_BASE64" | base64 -d >"$image_file"
  status="$(printf 'Authorization: Bearer %s\n' "$DEMO_OWNER_TOKEN" | curl -sS --max-time "$DEMO_REQUEST_TIMEOUT_SECONDS" \
    -o /dev/null -w "$DEMO_HTTP_STATUS_FORMAT" -X POST -H @- \
    -F "alt=$DEMO_SEED_MEDIA_ALT" -F "file=@$image_file;filename=$DEMO_SEED_MEDIA_NAME;type=$DEMO_SEED_MEDIA_MIME" \
    "$(demo_api_url "$DEMO_MEDIA_PATH")")"
  rm -f "$image_file"
  if [[ "$status" != 2* ]]; then
    echo "Seed: uploading the media file failed (HTTP $status)." >&2
    return 1
  fi
}

# demo_seed_document_with_draft: creates and publishes the sample document, then saves an edit.
demo_seed_document_with_draft() {
  local document_id version path content_dir body
  content_dir="$(mktemp -d)"
  node "$DEMO_SEED_CONTENT_SCRIPT" "$content_dir" || { rm -rf "$content_dir"; echo "Seed: building the content bodies failed." >&2; return 1; }
  body="$(node -e 'const body = JSON.parse(require("node:fs").readFileSync(process.argv[1], "utf8")); body.values.isMain = false; process.stdout.write(JSON.stringify(body))' \
    "$content_dir/$DEMO_COLLECTION_KIND/$DEMO_SEED_DOCUMENT_SLUG$DEMO_CONTENT_EXTENSION")"
  rm -rf "$content_dir"
  demo_post_json "$(demo_document_path "$DEMO_COLLECTION_KIND" "$DEMO_SEED_DOCUMENT_SLUG")" "$body"
  [[ "$DEMO_RESPONSE_STATUS" == 2* ]] || { echo "Seed: creating the document failed (HTTP $DEMO_RESPONSE_STATUS)." >&2; return 1; }
  document_id="$(demo_json_field "$DEMO_RESPONSE_BODY" documentId)"
  version="$(demo_json_field "$DEMO_RESPONSE_BODY" version)"
  path="$(demo_document_path "$DEMO_COLLECTION_KIND" "$DEMO_SEED_DOCUMENT_SLUG" "$document_id")"
  demo_post_json "$path/$DEMO_PUBLISH_SEGMENT" "{\"expectedVersion\":$version}"
  [[ "$DEMO_RESPONSE_STATUS" == 2* ]] || { echo "Seed: publishing the document failed (HTTP $DEMO_RESPONSE_STATUS)." >&2; return 1; }
  demo_send_json PUT "$path" "{\"version\":$version,\"values\":$DEMO_SEED_DRAFT_VALUES}"
  [[ "$DEMO_RESPONSE_STATUS" == 2* ]] || { echo "Seed: saving the draft failed (HTTP $DEMO_RESPONSE_STATUS)." >&2; return 1; }
}
