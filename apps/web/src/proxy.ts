import { NextResponse, type NextRequest } from 'next/server';

import { CSP_HEADER, NONCE_HEADER } from './configs/Security.constants';
import { allowedImageOrigins } from './configs/Server.env';
import { buildContentSecurityPolicy, generateNonce } from './utils/ContentSecurityPolicy.rules';

/**
 * Per-request CSP nonce (SPEC D17). Next.js reads the nonce from the request's
 * CSP header while rendering and stamps it on its own scripts, so the header
 * goes on the forwarded request as well as the response.
 */
export function proxy(request: NextRequest): NextResponse {
  const nonce = generateNonce();
  const csp = buildContentSecurityPolicy({
    nonce,
    isDev: process.env.NODE_ENV === 'development',
    imageOrigins: allowedImageOrigins(),
  });

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set(NONCE_HEADER, nonce);
  requestHeaders.set(CSP_HEADER, csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set(CSP_HEADER, csp);
  return response;
}

/**
 * Everything except BFF calls (`/api/`) (route handlers set their own headers) the crawler files (`CRAWLER_FILE_PATHS`, exact paths), the app icons (`APP_ICON_PATHS`, exact paths), the health routes (`HEALTH_PATHS`, exact paths) and build assets; prefetches
 * carry no document, so they get no nonce. Must stay a static literal, with no capturing group (Next rejects it).
 */
export const config = {
  matcher: [
    {
      source:
        '/((?!api/|_next/static|_next/image|favicon.ico|icon\\.png$|apple-touch-icon\\.png$|robots\\.txt$|sitemap\\.xml$|health$|health/live$|health/ready$).*)',
      missing: [
        { type: 'header', key: 'next-router-prefetch' },
        { type: 'header', key: 'purpose', value: 'prefetch' },
      ],
    },
  ],
};
