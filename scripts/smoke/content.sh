# Smoke section: publishes the header, sign-in, not-found and CV-A and CV-B content so the staging web renders real cms-api data
# and the @web specs read it. The staging web keeps the mock fallback for failed reads only (WEB-5);
# an unpublished page text is a failed page, never mocked (PS-2). Sourced by scripts/smoke.sh; runs
# after the owner exists, before the web container is recreated, so web starts against published content.

CONTENT_DOCUMENTS_PATH="/documents"
CONTENT_SINGLE_KIND="single"
CONTENT_PUBLISH_SEGMENT="publish"
CONTENT_TOKEN_FIELD="accessToken"
CONTENT_COLLECTION_KIND="collection"
CONTENT_TOTAL_READER='let body = ""; process.stdin.on("data", (chunk) => (body += chunk)).on("end", () => process.stdout.write(String(JSON.parse(body).meta?.total ?? 0)))'
CONTENT_SINGLE_PRESENCE_READER='let body = ""; process.stdin.on("data", (chunk) => (body += chunk)).on("end", () => process.stdout.write(JSON.parse(body).data == null ? "no" : "yes"))'
CONTENT_FIELD_READER='let body = ""; process.stdin.on("data", (chunk) => (body += chunk)).on("end", () => process.stdout.write(String(JSON.parse(body)[process.argv[1]] ?? "")))'

# content_send <path> <body file>: POST as the owner; the Bearer header goes through a mode 600 file, never the argument list.
content_send() {
  request POST "$ADMIN_ORIGIN$API_PREFIX$1" -H @"$WORK_DIR/content-auth" \
    -H 'Content-Type: application/json' --data-binary "$2"
}

# content_document_path <kind> <slug> [document id]: a single type has no document id in its path.
content_document_path() {
  if [[ "$1" == "$CONTENT_SINGLE_KIND" ]]; then echo "$CONTENT_DOCUMENTS_PATH/$1/$2"; else echo "$CONTENT_DOCUMENTS_PATH/$1/$2/$3"; fi
}

# content_type_has_documents <kind> <slug>: true when the type already holds a document, so a second seed run adds none.
content_type_has_documents() {
  request GET "$ADMIN_ORIGIN$API_PREFIX$CONTENT_DOCUMENTS_PATH/$1/$2" -H @"$WORK_DIR/content-auth"
  if [[ "$1" == "$CONTENT_SINGLE_KIND" ]]; then [[ "$STATUS" == 200 && "$(node -e "$CONTENT_SINGLE_PRESENCE_READER" <"$BODY")" == yes ]]; return; fi
  [[ "$STATUS" == 200 && "$(node -e "$CONTENT_TOTAL_READER" <"$BODY")" != 0 ]]
}

check_seed_content() {
  echo "Published header, sign-in, not-found and CV-A and CV-B content"
  local content_dir="$WORK_DIR/content" checked_slug="" is_seeded=false slug kind file document_id version login_body
  if ! node "$ROOT_DIR/scripts/smoke/SeedContent.mjs" "$content_dir"; then
    fail "content bodies built from the web mocks"
    return
  fi
  login_body="$(printf '{"email":"%s","password":"%s","turnstileToken":"%s"}' "$STACK_OWNER_EMAIL" "$STACK_OWNER_PASSWORD" "$STACK_TURNSTILE_DUMMY_TOKEN")"
  printf '%s' "$login_body" >"$WORK_DIR/content-login"
  request POST "$ADMIN_ORIGIN$API_PREFIX/auth/login" -H 'Content-Type: application/json' \
    --data-binary @"$WORK_DIR/content-login"
  rm -f "$WORK_DIR/content-login"
  if [[ "$STATUS" != 2* ]]; then fail "content seed: owner sign-in (HTTP $STATUS)"; return; fi
  (umask 077 && printf 'Authorization: Bearer %s\n' \
    "$(node -e "$CONTENT_FIELD_READER" "$CONTENT_TOKEN_FIELD" <"$BODY")" >"$WORK_DIR/content-auth")
  for file in "$content_dir"/single/*.json "$content_dir"/collection/*/*.json; do
    kind="$(basename "$(dirname "$file")")"
    if [[ "$kind" == "single" ]]; then
      slug="$(basename "$file" .json)"
    else
      slug="$kind"
      kind="$CONTENT_COLLECTION_KIND"
    fi
    if [[ "$slug" != "$checked_slug" ]]; then
      checked_slug="$slug"
      is_seeded=false
      if content_type_has_documents "$kind" "$slug"; then is_seeded=true; fi
    fi
    if [[ "$is_seeded" == true ]]; then continue; fi
    content_send "$CONTENT_DOCUMENTS_PATH/$kind/$slug" "@$file"
    if [[ "$STATUS" != 2* ]]; then fail "content seed: create $slug (HTTP $STATUS)"; continue; fi
    document_id="$(node -e "$CONTENT_FIELD_READER" documentId <"$BODY")"
    version="$(node -e "$CONTENT_FIELD_READER" version <"$BODY")"
    printf '{"expectedVersion":%s}' "$version" >"$WORK_DIR/content-publish"
    content_send "$(content_document_path "$kind" "$slug" "$document_id")/$CONTENT_PUBLISH_SEGMENT" "@$WORK_DIR/content-publish"
    expect_status "content seed: $slug created and published" 200
  done
  rm -f "$WORK_DIR/content-auth"
}
