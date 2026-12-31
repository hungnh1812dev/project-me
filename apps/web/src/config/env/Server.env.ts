import 'server-only';

import { BFF_RATE_LIMITS } from '../http/Http.constants';
import { stripTrailingSlashes } from '../http/StripTrailingSlashes.rules';
import { CLOUDINARY_IMAGE_ORIGIN } from '../security/Security.constants';
import { assertAppEnvMatchesBuild, parseAppEnv, type AppEnv } from './AppEnv.rules';
import { optionalText, requireEnv } from './RequireEnv.rules';

/** Shortest WEB_SESSION_SECRET accepted in production (256 bits). */
export const SESSION_SECRET_MIN_BYTES = 32;

/** Shortest WEB_BFF_PROOF_SECRET accepted when it is set (256 bits). */
export const BFF_PROOF_SECRET_MIN_BYTES = 32;

/** Proxies in front of the web server when TRUST_PROXY_HOPS is unset (D7). */
export const DEFAULT_TRUST_PROXY_HOPS = 1;

/** The only value of the test-stack opt-ins (ALLOW_BFF_RATE_LIMIT_OVERRIDE, ALLOW_HTTP_MEDIA_ORIGIN): the smoke stack's production build may use a test-only setting. */
export const SMOKE_STACK_OPT_IN = 'smoke';

/** Env key that raises a BFF bucket's limit per visitor IP; test stacks only (ADR 0018 section 2.7). */
export const BFF_RATE_LIMIT_OVERRIDE_ENV_KEYS = {
  auth: 'BFF_AUTH_RATE_LIMIT_IP',
} as const satisfies Partial<Record<keyof typeof BFF_RATE_LIMITS, string>>;

/** cms-api API token (D5): `ak_live_` + base64url. */
const API_TOKEN_PATTERN = /^ak_live_[A-Za-z0-9_-]+$/;

/** One Google Tag Manager container ID. */
export const TAG_MANAGER_ID_PATTERN = /^GTM-[A-Z0-9]{4,12}$/;

export interface ServerEnv {
  /** cms-api base URL reachable from the Next server (never sent to the browser). */
  appApiUrl: string;
  /** Origin of `appApiUrl`, for cms-api root paths outside `/api/v1` (API-3). */
  appApiOrigin: string;
  /** cms-api API token for server content reads (WEB-2); server only, never logged. Required in production. */
  appApiToken: string | undefined;
  /** When set, replaces every server call's data cache lifetime; 0 disables caching. */
  revalidateOverrideSeconds: number | undefined;
  /** The stack this server runs on, equal to the value it was built with (WEB-9). */
  appEnv: AppEnv;
  /** Whether a failed content read may fall back to the mock data: only where APP_ENV is not production (WEB-5). */
  isMockFallbackOn: boolean;
  /** Exact origin of this site; the only `Origin` a state-changing BFF route accepts. */
  webOrigin: string;
  /** Key material for the sealed session cookies. */
  sessionSecret: string;
  /** Shared with cms-api (SA-15): sent as the proof header on every BFF call; server only, never logged. Unset = cms-api records web sign-ins as `api`. */
  bffProofSecret: string | undefined;
  /** Proxy hops to skip from the right of `X-Forwarded-For` to reach the visitor (D7). */
  trustProxyHops: number;
  /** Header a trusted CDN sets to the visitor IP (e.g. `CF-Connecting-IP`); wins over `X-Forwarded-For`. */
  clientIpHeader: string | undefined;
  /** Test stacks only: a bucket's limit per visitor IP in place of `BFF_RATE_LIMITS`. */
  bffRateLimitOverrides: Partial<Record<keyof typeof BFF_RATE_LIMITS, number>>;
  /** Origin of the media bucket or CDN (`WEB_MEDIA_ORIGIN`) whose images the CSP and the richtext sanitizer accept besides Cloudinary; unset when the key is. */
  mediaImageOrigin: string | undefined;
  /** Google Tag Manager container ID (`WEB_GTM_ID`); unset = no tag and no consent banner. */
  tagManagerId: string | undefined;
}

type EnvSource = Record<string, string | undefined>;

function parseWebOrigin(raw: string | undefined): string {
  const value = stripTrailingSlashes(requireEnv('WEB_ORIGIN', raw).trim());
  const isHttp = URL.canParse(value) && /^https?:$/.test(new URL(value).protocol);
  if (!isHttp || new URL(value).origin !== value) {
    throw new Error('WEB_ORIGIN must be an absolute http(s) origin without a path.');
  }
  return value;
}

function parseSessionSecret(raw: string | undefined, source: EnvSource): string {
  const secret = requireEnv('WEB_SESSION_SECRET', raw);
  if (source.NODE_ENV === 'production' && Buffer.byteLength(secret) < SESSION_SECRET_MIN_BYTES) {
    throw new Error(`WEB_SESSION_SECRET must be at least ${SESSION_SECRET_MIN_BYTES} bytes.`);
  }
  return secret;
}

/** The message names the key and never the value. */
function parseBffProofSecret(raw: string | undefined): string | undefined {
  const secret = optionalText(raw);
  if (secret !== undefined && Buffer.byteLength(secret) < BFF_PROOF_SECRET_MIN_BYTES) {
    throw new Error(
      `WEB_BFF_PROOF_SECRET must be at least ${BFF_PROOF_SECRET_MIN_BYTES} bytes when set.`,
    );
  }
  return secret;
}

function parseTrustProxyHops(raw: string | undefined): number {
  const text = optionalText(raw);
  if (text === undefined) return DEFAULT_TRUST_PROXY_HOPS;
  const hops = Number(text);
  if (!Number.isInteger(hops) || hops < 0) {
    throw new Error('TRUST_PROXY_HOPS must be a non-negative integer.');
  }
  return hops;
}

/**
 * ADR 0018 section 2.7. The opt-in is unset, blank or `smoke` everywhere; each
 * override is an integer >= 1, and production refuses one without the opt-in.
 */
function parseBffRateLimitOverrides(
  source: EnvSource,
): Partial<Record<keyof typeof BFF_RATE_LIMITS, number>> {
  const optIn = optionalText(source.ALLOW_BFF_RATE_LIMIT_OVERRIDE);
  if (optIn !== undefined && optIn !== SMOKE_STACK_OPT_IN) {
    throw new Error(`ALLOW_BFF_RATE_LIMIT_OVERRIDE must be unset or ${SMOKE_STACK_OPT_IN}.`);
  }
  const overrides: Partial<Record<keyof typeof BFF_RATE_LIMITS, number>> = {};
  for (const [bucket, envKey] of Object.entries(BFF_RATE_LIMIT_OVERRIDE_ENV_KEYS) as [
    keyof typeof BFF_RATE_LIMITS,
    string,
  ][]) {
    const text = optionalText(source[envKey]);
    if (text === undefined) continue;
    const limit = Number(text);
    if (!Number.isInteger(limit) || limit < 1) {
      throw new Error(`${envKey} must be an integer >= 1.`);
    }
    if (source.NODE_ENV === 'production' && optIn !== SMOKE_STACK_OPT_IN) {
      throw new Error(
        `${envKey} is not allowed in production without ALLOW_BFF_RATE_LIMIT_OVERRIDE.`,
      );
    }
    overrides[bucket] = limit;
  }
  return overrides;
}

function parseAppApiUrl(raw: string | undefined): string {
  const value = stripTrailingSlashes(requireEnv('APP_API_URL', raw).trim());
  if (!URL.canParse(value)) {
    throw new Error('APP_API_URL must be an absolute URL.');
  }
  return value;
}

/** Exactly one `http(s)://host[:port]` origin: no path, query, fragment, credentials, wildcard or second value. */
const MEDIA_ORIGIN_PATTERN = /^(https?):\/\/[a-z0-9.-]+(?::\d{1,5})?$/;

/**
 * ADR 0018 section 2.7. An `https:` origin always; an `http:` origin (the local
 * media origin of the dev and smoke stacks) only when ALLOW_HTTP_MEDIA_ORIGIN is
 * `smoke`. The opt-in is unset, blank or `smoke` everywhere.
 */
function parseMediaImageOrigin(source: EnvSource): string | undefined {
  const optIn = optionalText(source.ALLOW_HTTP_MEDIA_ORIGIN);
  if (optIn !== undefined && optIn !== SMOKE_STACK_OPT_IN) {
    throw new Error(`ALLOW_HTTP_MEDIA_ORIGIN must be unset or ${SMOKE_STACK_OPT_IN}.`);
  }
  const value = optionalText(source.WEB_MEDIA_ORIGIN);
  if (value === undefined) return undefined;
  const protocol = MEDIA_ORIGIN_PATTERN.exec(value)?.[1];
  if (protocol === undefined || !URL.canParse(value) || new URL(value).origin !== value) {
    throw new Error(
      'WEB_MEDIA_ORIGIN must be one https origin (https://host[:port]) without a path.',
    );
  }
  if (protocol === 'http' && optIn !== SMOKE_STACK_OPT_IN) {
    throw new Error(
      `WEB_MEDIA_ORIGIN is an http origin: it needs ALLOW_HTTP_MEDIA_ORIGIN=${SMOKE_STACK_OPT_IN} (test stacks only).`,
    );
  }
  return value;
}

function parseTagManagerId(raw: string | undefined): string | undefined {
  const value = optionalText(raw);
  if (value === undefined) return undefined;
  if (!TAG_MANAGER_ID_PATTERN.test(value)) {
    throw new Error(
      'WEB_GTM_ID must be one Google Tag Manager container ID (GTM, a dash, then 4 to 12 capitals or digits).',
    );
  }
  return value;
}

/** The message names the key and never the value. */
function parseAppApiToken(raw: string | undefined, source: EnvSource): string | undefined {
  const token = optionalText(raw);
  if (token === undefined) {
    if (source.NODE_ENV === 'production') {
      throw new Error('APP_API_TOKEN is required in production. See .env.example.');
    }
    return undefined;
  }
  if (!API_TOKEN_PATTERN.test(token)) {
    throw new Error('APP_API_TOKEN must be an API token (ak_live_ followed by base64url).');
  }
  return token;
}

function parseRevalidateOverride(raw: string | undefined): number | undefined {
  const text = optionalText(raw);
  if (text === undefined) return undefined;
  const seconds = Number(text);
  if (!Number.isInteger(seconds) || seconds < 0) {
    throw new Error('WEB_REVALIDATE_SECONDS must be a non-negative integer.');
  }
  return seconds;
}

/**
 * Pure and testable; throws on any invalid value. `buildAppEnv` is the value
 * `next.config.ts` inlined at build; it is a parameter because only the literal
 * `process.env.APP_ENV_BUILD` is replaced at build, never a lookup on `source`.
 */
export function parseServerEnv(source: EnvSource, buildAppEnv: string | undefined): ServerEnv {
  const appEnv = parseAppEnv(source.APP_ENV);
  assertAppEnvMatchesBuild(appEnv, buildAppEnv);

  const appApiUrl = parseAppApiUrl(source.APP_API_URL);
  return {
    appApiUrl,
    appApiOrigin: new URL(appApiUrl).origin,
    appApiToken: parseAppApiToken(source.APP_API_TOKEN, source),
    revalidateOverrideSeconds: parseRevalidateOverride(source.WEB_REVALIDATE_SECONDS),
    appEnv,
    isMockFallbackOn: appEnv !== 'production',
    webOrigin: parseWebOrigin(source.WEB_ORIGIN),
    sessionSecret: parseSessionSecret(source.WEB_SESSION_SECRET, source),
    bffProofSecret: parseBffProofSecret(source.WEB_BFF_PROOF_SECRET),
    trustProxyHops: parseTrustProxyHops(source.TRUST_PROXY_HOPS),
    clientIpHeader: optionalText(source.CLIENT_IP_HEADER),
    bffRateLimitOverrides: parseBffRateLimitOverrides(source),
    mediaImageOrigin: parseMediaImageOrigin(source),
    tagManagerId: parseTagManagerId(source.WEB_GTM_ID),
  };
}

let cached: Readonly<ServerEnv> | undefined;

/** Read at runtime on the server; validated once (fails start via instrumentation). */
export function getServerEnv(): Readonly<ServerEnv> {
  cached ??= Object.freeze(parseServerEnv(process.env, process.env.APP_ENV_BUILD));
  return cached;
}

/** Origins an image may load from (CSP `img-src`, richtext images, header icon): Cloudinary plus `WEB_MEDIA_ORIGIN` when set. */
export function allowedImageOrigins(): string[] {
  const { mediaImageOrigin } = getServerEnv();
  return mediaImageOrigin === undefined
    ? [CLOUDINARY_IMAGE_ORIGIN]
    : [CLOUDINARY_IMAGE_ORIGIN, mediaImageOrigin];
}
