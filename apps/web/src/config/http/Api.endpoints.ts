/**
 * The single map of cms-api paths (SPEC §5), relative to `APP_API_URL`.
 * No trailing slashes; the API client strips them anyway.
 */
export const API_ENDPOINTS = {
  AUTH: {
    LOGIN: '/auth/login',
    REFRESH: '/auth/refresh',
    LOGOUT: '/auth/logout',
    ME: '/auth/me',
  },
  /** Read-only content queries (POST only). */
  GRAPHQL: '/graphql',
  TWO_FACTOR: {
    VERIFY: '/auth/2fa/verify',
    EMAIL_CHALLENGE: '/auth/2fa/email-challenge',
  },
} as const;

/** cms-api paths at the server root, outside `/api/v1` (API-3), relative to `ServerEnv.appApiOrigin`. */
export const API_ROOT_ENDPOINTS = {
  HEALTH: {
    LIVE: '/health/live',
  },
} as const;

/** Base path of the BFF routes of this site (ADR 0018), the route folder `app/api/v1/`; the browser's only API. */
export const BFF_BASE_PATH = '/api/v1';

/** BFF routes, relative to `BFF_BASE_PATH`. */
export const BFF_ENDPOINTS = {
  HEALTH: '/health',
  SESSION: '/session',
  /** One CV by its `documentId`; the segment is encoded. */
  CV: (documentId: string) => `/cv/${encodeURIComponent(documentId)}` as const,
  /** One CV-B by its `documentId`; the segment is encoded. */
  CV_B: (documentId: string) => `/cv/b/${encodeURIComponent(documentId)}` as const,
  LOGIN: '/auth/login',
  EMAIL_CODE: '/auth/two-factor/email-code',
  VERIFY_TWO_FACTOR: '/auth/two-factor/verify',
  LOGOUT: '/auth/logout',
} as const;

/** The web server's own health routes (global rule 1, PS-8), outside `BFF_ENDPOINTS`; `proxy.ts` names the paths too. */
export const HEALTH_PATHS = {
  UPTIME: '/health',
  LIVE: '/health/live',
  READY: '/health/ready',
} as const;

/** Crawler files the site serves (PS-4); `proxy.ts` and `next.config.ts` name these paths too. */
export const CRAWLER_FILE_PATHS = {
  ROBOTS: '/robots.txt',
  SITEMAP: '/sitemap.xml',
} as const;

/** App icon files in `public/` (D27); `proxy.ts` names the paths too. */
export const APP_ICON_PATHS = {
  FAVICON: '/favicon.ico',
  ICON: '/icon.png',
  APPLE_TOUCH_ICON: '/apple-touch-icon.png',
} as const;

/** The CV pages (private link, PS-5): never in the sitemap, disallowed in robots.txt, sent with no-index and private cache headers. */
export const CV_PAGE_PATH = '/cv';

/** `/cv` and every path under it; a path that only starts with the letters `cv` is not one. */
export function isCvPagePath(pathname: string): boolean {
  return pathname === CV_PAGE_PATH || pathname.startsWith(`${CV_PAGE_PATH}/`);
}

/** The four about-me pages (AM-1); an address is built here only. */
export const ABOUT_ME_PAGE_PATHS = {
  ABOUT_ME: '/about-me',
  PROJECTS: '/about-me/projects',
  PERSONAL: '/about-me/personal',
  /** One project by its `documentId`; the segment is encoded. */
  project: (documentId: string) => `/about-me/projects/${encodeURIComponent(documentId)}` as const,
} as const;

/** Public pages the sitemap lists (PS-4, AM-11: project pages are found through the list); a new public page is one entry. */
export const SITEMAP_PAGE_PATHS = [
  '/',
  '/status',
  ABOUT_ME_PAGE_PATHS.ABOUT_ME,
  ABOUT_ME_PAGE_PATHS.PROJECTS,
  ABOUT_ME_PAGE_PATHS.PERSONAL,
] as const;
