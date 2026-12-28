#!/usr/bin/env bash
# Tests for 15-security-headers.sh, run in the NGINX_IMAGE of the Dockerfile (needs Docker).
# Usage: bash apps/cms-admin/nginx/15-security-headers.test.sh
set -euo pipefail

here="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
image="$(sed -n 's/^ARG NGINX_IMAGE=//p' "${here}/../Dockerfile" | head -n 1)"
work="$(mktemp -d "${TMPDIR:-/tmp}/security-headers-test.XXXXXX")"
trap 'rm -rf "${work}"' EXIT
chmod 777 "${work}"
cp "${here}/security-headers.inc.template" "${work}/template"

passed=0
failed=0
status=0
header=""
log=""
cloudinary="img-src 'self' data: blob: https: https://res.cloudinary.com"

# run_script [VAR=value ...]: sets $status, $log and $header (rendered include).
run_script() {
  rm -f "${work}/out"
  status=0
  log="$(docker run --rm --entrypoint sh -v "${here}:/nginx:ro" -v "${work}:/work" \
    -e TEMPLATE=/work/template -e TARGET=/work/out -e CSP_API_URL=https://api.example.com \
    "$@" "${image}" /nginx/15-security-headers.sh 2>&1)" || status=$?
  header="$(cat "${work}/out" 2>/dev/null || true)"
}

check() {
  if [ "$2" = "ok" ]; then
    passed=$((passed + 1))
  else
    failed=$((failed + 1))
    echo "FAIL: $1"
  fi
}

img_src() { printf '%s' "${header}" | sed -n "s/.*\(img-src [^;]*\);.*/\1/p"; }

run_script
[ "${status}" -eq 0 ] && [ "$(img_src)" = "${cloudinary}" ] && check "unset keeps today's img-src" ok || check "unset keeps today's img-src" no

run_script -e CSP_MEDIA_IMG_SRC=https://media.example.com:9000
[ "${status}" -eq 0 ] && [ "$(img_src)" = "${cloudinary} https://media.example.com:9000" ] \
  && [ "$(printf '%s' "${header}" | grep -o 'media.example.com' | wc -l)" -eq 1 ] \
  && check "valid origin lands once in img-src" ok || check "valid origin lands once in img-src" no

run_script -e CSP_MEDIA_IMG_SRC=https://media.example.com -e CSP_EXTRA_IMG_SRC=http://localhost:8080
[ "${status}" -eq 0 ] && [ "$(img_src)" = "${cloudinary} https://media.example.com http://localhost:8080" ] \
  && check "CSP_EXTRA_IMG_SRC still works beside it" ok || check "CSP_EXTRA_IMG_SRC still works beside it" no

bad_values=(
  "http://media.example.com"
  "https://media.example.com/path"
  "https://media.example.com;"
  "https://media.example.com'"
  "https://*.example.com"
  "'self'"
  "https://a.example.com https://b.example.com"
  "media.example.com"
)
for value in "${bad_values[@]}"; do
  run_script -e "CSP_MEDIA_IMG_SRC=${value}"
  [ "${status}" -ne 0 ] && printf '%s' "${log}" | grep -q CSP_MEDIA_IMG_SRC \
    && check "refuses '${value}'" ok || check "refuses '${value}'" no
done

count_line() { printf '%s\n' "${header}" | grep -cFx -- "$1" || true; }
permissions_line='add_header Permissions-Policy "camera=(), microphone=(), geolocation=(), payment=()" always;'
frame_line='add_header X-Frame-Options "DENY" always;'

run_script
[ "${status}" -eq 0 ] && [ "$(count_line "${permissions_line}")" -eq 1 ] && [ "$(count_line "${frame_line}")" -eq 1 ] \
  && check "Permissions-Policy and X-Frame-Options land once with always" ok \
  || check "Permissions-Policy and X-Frame-Options land once with always" no

echo "passed=${passed} failed=${failed}"
[ "${failed}" -eq 0 ]
