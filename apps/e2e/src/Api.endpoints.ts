import { e2eEnv } from './E2e.env';

/**
 * cms-api paths the specs call or watch, relative to `e2eEnv.apiBaseUrl`.
 * The only file that spells them out; `eslint.config.mjs` rejects them elsewhere.
 */
export const API_PATHS = {
  AUTH: {
    LOGIN: '/auth/login',
    REGISTER: '/auth/register',
    REFRESH: '/auth/refresh',
    ME: '/auth/me',
    REQUEST_OTP: '/auth/password/request-otp',
    PASSWORD_RESET: '/auth/password/reset',
    TWO_FACTOR_TOTP_SETUP: '/auth/2fa/totp/setup',
    TWO_FACTOR_ENABLE: '/auth/2fa/enable',
    TWO_FACTOR_DISABLE: '/auth/2fa/disable',
    TWO_FACTOR_VERIFY: '/auth/2fa/verify',
  },
  SETUP: {
    STATUS: '/setup/status',
    OWNER: '/setup/owner',
  },
  /** Prefix shared by every auth route. */
  AUTH_PREFIX: '/auth/',
  ACCOUNTS: '/accounts',
  CONTENT_TYPES_VALIDATE: '/content-types/validate',
  SCHEMA_SAVE_FILES: '/content-types/schema-save/files',
  API_TOKENS: '/api-tokens',
  GRAPHQL: '/graphql',
  /** Test stacks only (cms-api serves it when ALLOW_LOGIN_RATE_LIMIT_OVERRIDE=smoke). */
  TEST_SUPPORT_RESET_RATE_LIMITS: '/test-support/rate-limits/reset',
  MEDIA: '/media',
  ROLES: '/roles',
  BACKUPS: '/backups',
  ACTIVITY_STATS: '/activity-stats',
  DOCUMENT_STATS: '/document-stats',
  AUDIT_LOGS: '/audit-logs',
  AUDIT_LOGS_PURGE: '/audit-logs/purge',
  AUDIT_LOGS_SIGN_INS: '/audit-logs/sign-ins',
  AUDIT_LOGS_SIGN_IN_STATS: '/audit-logs/sign-in-stats',
  REVIEWER: {
    /** Prefix shared by every reviewer route, the pass routes included. */
    PREFIX: '/reviewer/',
    SETTINGS: '/reviewer/settings',
    SESSIONS: '/reviewer/sessions',
    STATUS: '/reviewer/status',
    PASS: '/reviewer/pass',
    PASS_TOKEN: '/reviewer/pass/token',
    /** A reviewer path no route serves, to prove the reviewer recorder keeps the 404 a row. */
    UNKNOWN_ROUTE: '/reviewer/unknown-route',
  },
  /** Prefix of every document route, a kind segment follows. */
  DOCUMENTS: '/documents/',
  collectionDocuments: (slug: string) => `/documents/collection/${slug}`,
  collectionDocument: (slug: string, id: string) => `/documents/collection/${slug}/${id}`,
  collectionDocumentPublish: (slug: string, id: string) =>
    `/documents/collection/${slug}/${id}/publish`,
  collectionDocumentUnpublish: (slug: string, id: string) =>
    `/documents/collection/${slug}/${id}/unpublish`,
  collectionDocumentDiscard: (slug: string, id: string) =>
    `/documents/collection/${slug}/${id}/discard`,
  collectionDocumentsBulk: (slug: string) => `/documents/collection/${slug}/bulk`,
  /** A single type's one document: no document id in any path (CE-15). */
  singleDocument: (slug: string) => `/documents/single/${slug}`,
  singleDocumentPublish: (slug: string) => `/documents/single/${slug}/publish`,
  singleDocumentDiscard: (slug: string) => `/documents/single/${slug}/discard`,
  media: (id: string) => `/media/${id}`,
  /** Tail of the presence route under a document. */
  PRESENCE_SEGMENT: '/presence',
} as const;

/** Absolute URL of a cms-api path. */
export const apiUrl = (path: string): string => `${e2eEnv.apiBaseUrl}${path}`;

/** The three health paths every app serves at the root of its origin (global RULES "Health routes"). */
export const HEALTH_PATHS = {
  UPTIME: '/health',
  LIVE: '/health/live',
  READY: '/health/ready',
} as const;

/** A path under `/health` that no app serves: 404 on every origin. */
export const HEALTH_OTHER_PATH = '/health/other';

/** Closed health paths: the proxy answers 403 on both hosts, with and without a trailing slash. */
export const PROXY_CLOSED_HEALTH_PATHS = [
  HEALTH_PATHS.LIVE,
  `${HEALTH_PATHS.LIVE}/`,
  HEALTH_PATHS.READY,
  `${HEALTH_PATHS.READY}/`,
] as const;

/**
 * cms-api health probes at the root of its origin (outside `/api/v1`), and the removed
 * `/api/v1` ones. Read with `apiOriginUrl`.
 */
export const API_ROOT_PATHS = {
  HEALTH: HEALTH_PATHS.UPTIME,
  HEALTH_LIVE: HEALTH_PATHS.LIVE,
  HEALTH_READY: HEALTH_PATHS.READY,
} as const;

/** Removed health paths, relative to `e2eEnv.apiBaseUrl` (read with `apiUrl`): every one answers 404. */
export const REMOVED_API_HEALTH_PATHS = {
  LIVE: '/health/live',
  READY: '/health/ready',
} as const;

/** Absolute URL of a path at the root of the cms-api origin (not under `/api/v1`). */
export const apiOriginUrl = (path: string): string => `${new URL(e2eEnv.apiBaseUrl).origin}${path}`;

/** web BFF paths, relative to `e2eEnv.webUrl`. The browser calls only these on the web origin. */
export const BFF_PATHS = {
  PREFIX: '/api/v1/',
  HEALTH: '/api/v1/health',
  SESSION: '/api/v1/session',
  CV: '/api/v1/cv',
  AUTH: {
    LOGIN: '/api/v1/auth/login',
    LOGOUT: '/api/v1/auth/logout',
    TWO_FACTOR_VERIFY: '/api/v1/auth/two-factor/verify',
    TWO_FACTOR_EMAIL_CODE: '/api/v1/auth/two-factor/email-code',
  },
} as const;

/** Removed BFF path (pure rename to `/api/v1`, no alias): every route under it answers 404. */
export const REMOVED_BFF_PATHS = {
  HEALTH: '/bff/v1/health',
  SESSION: '/bff/v1/session',
  CV: '/bff/v1/cv',
  LOGIN: '/bff/v1/auth/login',
} as const;

const BFF_ROUTES: readonly string[] = [
  BFF_PATHS.HEALTH,
  BFF_PATHS.SESSION,
  BFF_PATHS.CV,
  ...Object.values(BFF_PATHS.AUTH),
];

/**
 * True for a browser request that reaches cms-api instead of the BFF. The BFF and cms-api
 * share the `/api/v1` prefix, so they are told apart by origin; when the stack serves both
 * on one origin, a web-origin `/api/` path that is not a known BFF route counts as a stray call.
 */
export const isCmsApiRequest = (url: string): boolean => {
  const target = new URL(url);
  const cmsApi = new URL(e2eEnv.apiBaseUrl);
  const web = new URL(e2eEnv.webUrl);
  if (target.origin === cmsApi.origin && target.origin !== web.origin) return true;
  return (
    target.origin === web.origin &&
    target.pathname.startsWith('/api/') &&
    !BFF_ROUTES.includes(target.pathname) &&
    !target.pathname.startsWith(`${BFF_PATHS.CV}/`)
  );
};
