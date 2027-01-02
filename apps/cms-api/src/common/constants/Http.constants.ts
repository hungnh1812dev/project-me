import { RETRY_AFTER_HEADER } from './Limits.constants';

/** Header that carries the per-request correlation id, in and out. */
export const REQUEST_ID_HEADER = 'x-request-id';

/** Inbound request ids are accepted only if they match this shape. */
export const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{1,128}$/;

/** Express app settings (see https://expressjs.com/en/5x/api.html#app.settings.table). */
export const EXPRESS_SETTINGS = {
  STRICT_ROUTING: 'strict routing',
  TRUST_PROXY: 'trust proxy',
  X_POWERED_BY: 'x-powered-by',
} as const;

/** CORS for the admin origin (SPEC §6, D14). Origins come from config only. */
export const HTTP_METHODS = {
  GET: 'GET',
  HEAD: 'HEAD',
  POST: 'POST',
} as const;

export const CORS_ALLOWED_METHODS = ['GET', 'HEAD', 'POST', 'PUT', 'PATCH', 'DELETE'] as const;

export const CORS_ALLOWED_HEADERS = ['Authorization', 'Content-Type', REQUEST_ID_HEADER] as const;

/**
 * Response headers cross-origin JS may read: the request id, and
 * `Retry-After` so the admin can say how long to wait after a 429.
 */
export const CORS_EXPOSED_HEADERS = [REQUEST_ID_HEADER, RETRY_AFTER_HEADER] as const;

/** How long browsers may cache a preflight result. */
export const CORS_PREFLIGHT_MAX_AGE_SECONDS = 600;

/**
 * API response hardening (SPEC D17): the API serves JSON only, so no
 * resource may load from it and it may not be framed. Traefik adds none.
 * HSTS, nosniff and Referrer-Policy use the same values as apps/web.
 */
export const CONTENT_SECURITY_POLICY_HEADER = 'content-security-policy';
export const API_CONTENT_SECURITY_POLICY = "default-src 'none'; frame-ancestors 'none'";
export const HSTS_MAX_AGE_SECONDS = 63_072_000;
export const API_SECURITY_RESPONSE_HEADERS = {
  [CONTENT_SECURITY_POLICY_HEADER]: API_CONTENT_SECURITY_POLICY,
  'strict-transport-security': `max-age=${HSTS_MAX_AGE_SECONDS}; includeSubDomains`,
  'x-content-type-options': 'nosniff',
  'referrer-policy': 'strict-origin-when-cross-origin',
} as const;

/** Token responses must never be cached. */
export const NO_STORE_HEADER = { NAME: 'Cache-Control', VALUE: 'no-store' };

/** Request header stored with each refresh token. */
export const USER_AGENT_HEADER = 'user-agent';

/**
 * Largest request body, in bytes after inflating (D28 point 2). GraphQL, document
 * writes, bulk and uploads have their own limits in their modules.
 */
export const BODY_LIMITS = {
  /** Routes that need no session. */
  PUBLIC_MAX_BYTES: 16 * 1024,
  /** Every other route that reads a JSON or form body. */
  SIGNED_IN_MAX_BYTES: 100 * 1024,
} as const;
