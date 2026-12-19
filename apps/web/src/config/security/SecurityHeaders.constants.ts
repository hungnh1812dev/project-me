// No imports: next.config.ts loads this file before the app is built.

/** Response headers sent on every page via `next.config.ts` (SPEC D17). */
export const HSTS_MAX_AGE_SECONDS = 63_072_000;
export const SECURITY_RESPONSE_HEADERS = [
  {
    key: 'Strict-Transport-Security',
    value: `max-age=${HSTS_MAX_AGE_SECONDS}; includeSubDomains`,
  },
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
  { key: 'X-Frame-Options', value: 'DENY' },
] as const;

/** The no-index header of the CV pages and of the BFF answers that carry a CV (PS-5). */
export const CV_ROBOTS_HEADER = {
  key: 'X-Robots-Tag',
  value: 'noindex, nofollow, noarchive, nosnippet',
} as const;

/** Extra headers of the CV pages (PS-5): the id is the only access, so no index and no shared cache. */
export const CV_RESPONSE_HEADERS = [
  CV_ROBOTS_HEADER,
  { key: 'Cache-Control', value: 'private, no-store' },
] as const;

/** Static policy for `/api/*` (`BFF_BASE_PATH`): the proxy skips these paths, so an unmatched one (Next's HTML 404) would carry no CSP. */
export const BFF_RESPONSE_HEADERS = [
  { key: 'Content-Security-Policy', value: "default-src 'none'; frame-ancestors 'none'" },
] as const;
