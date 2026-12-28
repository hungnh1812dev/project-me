# Smoke section: security headers and CSP nonces (SPEC D17). Sourced by
# scripts/smoke.sh.

TURNSTILE_ORIGIN="https://challenges.cloudflare.com"
CLOUDINARY_ORIGIN="https://res.cloudinary.com"
# Header values the first checked response (web /) sent; every later response
# must send the same ones, so the web, admin and 404 pages cannot drift apart.
COMMON_HEADER_NAMES=(Strict-Transport-Security X-Content-Type-Options Referrer-Policy Permissions-Policy X-Frame-Options)

# header_count <name>: how many times the last response sent a header.
header_count() {
  awk -v name="$(echo "$1" | tr '[:upper:]' '[:lower:]')" -F':' '
    tolower($1) == name { n++ } END { print n + 0 }
  ' "$HEADERS"
}

expect_common_headers_agree() {
  local label="$1" name actual first_file
  for name in "${COMMON_HEADER_NAMES[@]}"; do
    actual="$(header "$name")"
    first_file="$WORK_DIR/first-$name"
    if [[ ! -f "$first_file" ]]; then
      printf '%s' "$actual" >"$first_file"
    elif [[ "$actual" != "$(cat "$first_file")" ]]; then
      fail "$label: $name differs from web /: '$actual' vs '$(cat "$first_file")'"
    fi
  done
}

expect_common_security_headers() {
  local label="$1" name
  expect_common_headers_agree "$label"
  expect_header "$label sends HSTS" Strict-Transport-Security "$HSTS_VALUE"
  expect_header "$label sends nosniff" X-Content-Type-Options nosniff
  expect_header "$label sends Referrer-Policy" Referrer-Policy "$REFERRER_POLICY_VALUE"
  expect_header "$label sends Permissions-Policy" Permissions-Policy "$PERMISSIONS_POLICY_VALUE"
  expect_header "$label sends X-Frame-Options" X-Frame-Options "$FRAME_OPTIONS_VALUE"
  for name in Permissions-Policy X-Frame-Options; do
    if [[ "$(header_count "$name")" == "1" ]]; then pass "$label sends $name once"; else fail "$label $name count: $(header_count "$name")"; fi
  done
  expect_header "$label sends no X-Powered-By" X-Powered-By ""
}

nonce_of() { header Content-Security-Policy | sed -n "s/.*'nonce-\([^']*\)'.*/\1/p" | head -n 1; }

check_web_security_headers() {
  request GET "$WEB_ORIGIN/"
  expect_common_security_headers "web /"
  local web_csp web_img_src web_nonce_1 web_nonce_2
  web_csp="$(header Content-Security-Policy)"
  web_nonce_1="$(nonce_of)"
  if [[ -n "$web_nonce_1" ]]; then pass "web CSP carries a script nonce"; else fail "web CSP has no nonce: '$web_csp'"; fi
  if [[ "$web_csp" == *"script-src 'self' 'nonce-"*"'strict-dynamic'"*"$TURNSTILE_ORIGIN"* ]]; then pass "web CSP script-src: nonce + strict-dynamic + Turnstile"; else fail "web CSP script-src: '$web_csp'"; fi
  if [[ "$web_csp" == *"frame-ancestors 'none'"* && "$web_csp" == *"style-src-attr 'unsafe-inline'"* && "$web_csp" == *"$CLOUDINARY_ORIGIN"* ]]; then pass "web CSP has frame-ancestors, style-src-attr and Cloudinary img-src"; else fail "web CSP directives: '$web_csp'"; fi
  if [[ "$web_csp" == *"$ADMIN_ORIGIN"* ]]; then pass "web CSP img-src holds the admin origin (local media)"; else fail "web CSP img-src lacks the admin origin: '$web_csp'"; fi
  web_img_src="$(printf '%s' "$web_csp" | tr ';' '\n' | grep -E '^ *img-src ' || true)"
  if [[ " $web_img_src " == *" https: "* && " $web_img_src " != *" http: "* ]]; then pass "web CSP img-src allows https: and not http: (external richtext images)"; else fail "web CSP img-src: '$web_img_src'"; fi
  # The nonce on the page must match the header, and change on every response.
  if grep -q "nonce=\"$web_nonce_1\"" "$BODY"; then pass "web page scripts carry the header nonce"; else fail "web page has no script with the header nonce"; fi
  request GET "$WEB_ORIGIN/"
  web_nonce_2="$(nonce_of)"
  if [[ -n "$web_nonce_2" && "$web_nonce_2" != "$web_nonce_1" ]]; then pass "web nonce is fresh per response"; else fail "web nonce repeated: '$web_nonce_1' '$web_nonce_2'"; fi
  local gtm_origin="https://www.googletagmanager.com" web_script_src web_connect_src
  web_script_src="$(printf '%s' "$web_csp" | tr ';' '\n' | grep -E '^ *script-src ' || true)"
  web_connect_src="$(printf '%s' "$web_csp" | tr ';' '\n' | grep -E '^ *connect-src ' || true)"
  if [[ -z "${WEB_GTM_ID:-}" ]]; then
    if [[ "$web_csp" != *googletagmanager* ]]; then pass "web CSP holds no googletagmanager source"; else fail "web CSP holds a googletagmanager source with no WEB_GTM_ID: '$web_csp'"; fi
  elif [[ "$web_script_src" == *"$gtm_origin"* && "$web_connect_src" == *"$gtm_origin"* ]]; then
    pass "web CSP holds $gtm_origin in script-src and connect-src"
  else
    fail "web CSP lacks $gtm_origin in script-src or connect-src: '$web_csp'"
  fi
  request GET "$WEB_ORIGIN$WEB_UNKNOWN_PATH"
  expect_common_security_headers "web 404"
}

check_admin_security_headers() {
  request GET "$ADMIN_ORIGIN/"
  expect_common_security_headers "admin /"
  local admin_csp admin_img_src admin_style_nonce
  admin_csp="$(header Content-Security-Policy)"
  if [[ "$admin_csp" == *"script-src 'self' $TURNSTILE_ORIGIN;"* && "$admin_csp" == *"frame-src $TURNSTILE_ORIGIN;"* && "$admin_csp" == *"connect-src 'self' $ADMIN_ORIGIN;"* && "$admin_csp" == *"$CLOUDINARY_ORIGIN"* ]]; then pass "admin CSP: script-src self + Turnstile, frame-src Turnstile only, connect-src is the API origin (no path), Cloudinary img-src"; else fail "admin CSP: '$admin_csp'"; fi
  admin_img_src="$(printf '%s' "$admin_csp" | tr ';' '\n' | grep -E '^ *img-src ' || true)"
  if [[ "$admin_img_src" != *" $WEB_ORIGIN"* && "$admin_img_src" == *"$CLOUDINARY_ORIGIN"* ]]; then pass "admin CSP img-src holds Cloudinary and no web origin (local media is same-origin)"; else fail "admin CSP img-src: '$admin_img_src'"; fi
  if [[ " $admin_img_src " == *" https: "* && " $admin_img_src " != *" http: "* ]]; then pass "admin CSP img-src allows https: and not http: (external richtext images)"; else fail "admin CSP img-src: '$admin_img_src'"; fi
  # style-src carries a per-request nonce (Radix scroll-lock style); the HTML
  # shell exposes the same value in a meta tag, and it changes per response.
  admin_style_nonce="$(nonce_of)"
  if [[ -n "$admin_style_nonce" && "$admin_csp" == *"style-src 'self' 'nonce-$admin_style_nonce';"* ]]; then pass "admin style-src has a nonce (no unsafe-inline)"; else fail "admin style-src: '$admin_csp'"; fi
  if grep -q "<meta name=\"csp-nonce\" content=\"$admin_style_nonce\">" "$BODY"; then pass "admin HTML meta csp-nonce matches the header"; else fail "admin HTML has no matching csp-nonce meta"; fi
  request GET "$ADMIN_ORIGIN/"
  if [[ -n "$(nonce_of)" && "$(nonce_of)" != "$admin_style_nonce" ]]; then pass "admin nonce is fresh per response"; else fail "admin nonce repeated"; fi
  request GET "$ADMIN_ORIGIN/accounts/settings"
  expect_common_security_headers "admin client route"
  if grep -q "<meta name=\"csp-nonce\" content=\"$(nonce_of)\">" "$BODY"; then pass "admin client route HTML carries the matching nonce meta"; else fail "admin client route has no matching nonce meta"; fi
}

check_api_security_headers() {
  request GET "$ADMIN_ORIGIN$CMS_API_HEALTH_PATH"
  expect_header "API sends default-src 'none'" Content-Security-Policy "$API_CSP_VALUE"
  if [[ "$(header_count Content-Security-Policy)" == "1" ]]; then pass "API has exactly one CSP header (Traefik adds none)"; else fail "API CSP header count: $(header_count Content-Security-Policy)"; fi
  expect_header "API sends no X-Powered-By" X-Powered-By ""
  request POST "$ADMIN_ORIGIN$API_PREFIX/graphql" -H 'Content-Type: application/json' --data '{"query":"{__typename}"}'
  expect_header "POST /graphql sends default-src 'none'" Content-Security-Policy "$API_CSP_VALUE"
  expect_header "POST /graphql sends no X-Powered-By" X-Powered-By ""
}

check_security_headers() {
  echo "Security headers (SPEC D17)"
  check_web_security_headers
  check_admin_security_headers
  check_api_security_headers
}
