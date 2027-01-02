import { NextResponse, type NextRequest } from 'next/server';

import { allowedImageOrigins, getServerEnv } from './config/env/Server.env';
import { isCvPagePath } from './config/http/Api.endpoints';
import {
  CSP_HEADER,
  CV_PAGE_HEADER,
  NONCE_HEADER,
  TAG_MANAGER_CSP_SOURCES,
  TAG_MANAGER_ID_HEADER,
} from './config/security/Security.constants';
import {
  buildContentSecurityPolicy,
  generateNonce,
} from './lib/security/ContentSecurityPolicy.rules';

/** The container ID when the tag manager may run on this path: `WEB_GTM_ID` set and the path outside `/cv`. */
function tagManagerIdFor(pathname: string): string | undefined {
  return isCvPagePath(pathname) ? undefined : getServerEnv().tagManagerId;
}

/**
 * Per-request CSP nonce (SPEC D17). Next.js reads the nonce from the request's
 * CSP header while rendering and stamps it on its own scripts, so the header
 * goes on the forwarded request as well as the response.
 */
export function proxy(request: NextRequest): NextResponse {
  const nonce = generateNonce();
  const tagManagerId = tagManagerIdFor(request.nextUrl.pathname);
  const csp = buildContentSecurityPolicy({
    nonce,
    isDev: process.env.NODE_ENV === 'development',
    imageOrigins: allowedImageOrigins(),
    extraSources: tagManagerId === undefined ? {} : TAG_MANAGER_CSP_SOURCES,
  });

  const requestHeaders = new Headers(request.headers);
  if (isCvPagePath(request.nextUrl.pathname)) requestHeaders.set(CV_PAGE_HEADER, '1');
  else requestHeaders.delete(CV_PAGE_HEADER);
  requestHeaders.set(NONCE_HEADER, nonce);
  requestHeaders.set(CSP_HEADER, csp);
  if (tagManagerId === undefined) requestHeaders.delete(TAG_MANAGER_ID_HEADER);
  else requestHeaders.set(TAG_MANAGER_ID_HEADER, tagManagerId);

  const response = NextResponse.next({ request: { headers: requestHeaders } });
  response.headers.set(CSP_HEADER, csp);
  return response;
}

/**
 * Everything except BFF calls (`api/` is `BFF_BASE_PATH`, keep them in step; route handlers set their own headers), the crawler files (`CRAWLER_FILE_PATHS`, exact paths), the app icons (`APP_ICON_PATHS`, exact paths), the health routes (`HEALTH_PATHS`, exact paths) and build assets. Prefetches
 * run it too (no `missing` clause): the proxy overwrites `x-nonce` and the tag manager ID header, so a visitor's values never reach the layout. Must stay a static literal, with no capturing group (Next rejects it).
 */
export const config = {
  matcher: [
    {
      source:
        '/((?!api/|_next/static|_next/image|favicon.ico|icon\\.png$|apple-touch-icon\\.png$|robots\\.txt$|sitemap\\.xml$|health$|health/live$|health/ready$).*)',
    },
  ],
};
