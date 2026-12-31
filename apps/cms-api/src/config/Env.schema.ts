import { isAbsolute } from 'node:path';

import { z } from 'zod';

import {
  ALLOWED_ORIGIN_PROTOCOLS,
  AUDIT_LOG_RETENTION_DAYS_MAX,
  AUDIT_LOG_RETENTION_DAYS_MIN,
  BACKUP_STORAGE_PREFIX_PATTERN,
  CONFIG_DEFAULTS,
  DB_SSL_MODES,
  JWT_KID_PATTERN,
  LOGIN_RATE_LIMIT_OVERRIDE_OPT_IN,
  MAIL_PROVIDERS,
  MAX_RATE_LIMIT_OVERRIDE,
  MEDIA_PROVIDERS,
  MEDIA_S3_PREFIX_PATTERN,
  NODE_ENVS,
  RATE_LIMIT_OVERRIDE_ENV_KEYS,
  TOTP_ISSUER_MAX_LENGTH,
  TOTP_ISSUER_PATTERN,
  TURNSTILE_TEST_SECRET_OPT_IN,
  type RateLimitOverrideEnvKey,
} from './Config.constants';
import { ENV_RULES, requireRootCertificateForVerifyFull } from './Env.rules';
import {
  emptyToUndefined,
  envBoolean,
  optionalSecret,
  optionalText,
  portNumber,
} from './EnvValidators.rules';

/** True for a bare http(s) origin: no path, query, fragment or trailing slash. */
function isHttpOrigin(value: string): boolean {
  try {
    const url = new URL(value);
    return ALLOWED_ORIGIN_PROTOCOLS.includes(url.protocol) && url.origin === value;
  } catch {
    return false;
  }
}

/** True for an absolute http(s) URL with no query, fragment or trailing slash; a path is allowed. */
function isHttpUrlWithoutQueryOrTrailingSlash(value: string): boolean {
  try {
    const url = new URL(value);
    return (
      ALLOWED_ORIGIN_PROTOCOLS.includes(url.protocol) &&
      url.username === '' &&
      url.password === '' &&
      !value.includes('?') &&
      !value.includes('#') &&
      !value.endsWith('/')
    );
  } catch {
    return false;
  }
}

const HOSTNAME_PATTERN = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?$/;

/** Comma-separated bare hostnames, lower-cased; an empty entry or a non-hostname is refused. */
const hostnameList = z
  .string()
  .transform((value) => value.split(',').map((entry) => entry.trim().toLowerCase()))
  .refine((hostnames) => hostnames.every((hostname) => HOSTNAME_PATTERN.test(hostname)), {
    message: 'must be a comma-separated list of bare hostnames, e.g. domain.com,admin.domain.com',
  });

/** Optional exact origin (scheme + host [+ port]); empty = unset. */
const optionalOrigin = z.preprocess(
  emptyToUndefined,
  z
    .string()
    .refine(isHttpOrigin, {
      message:
        'must be a bare http(s) origin, e.g. https://admin.example.com (no path or trailing slash)',
    })
    .optional(),
);

/** Optional positive-integer override of a rate-limit rule; empty = unset. */
const optionalRateLimit = z.preprocess(
  emptyToUndefined,
  z.coerce.number().int().min(1).max(MAX_RATE_LIMIT_OVERRIDE).optional(),
);

const rateLimitOverrideShape = Object.fromEntries(
  RATE_LIMIT_OVERRIDE_ENV_KEYS.map((key) => [key, optionalRateLimit]),
) as Record<RateLimitOverrideEnvKey, typeof optionalRateLimit>;

/** Key id env vars (JWT and TOTP encryption keys): header- and log-safe. */
const optionalKid = z.preprocess(
  emptyToUndefined,
  z
    .string()
    .regex(JWT_KID_PATTERN, {
      message: 'must be 1-64 characters of A-Z a-z 0-9 . _ -',
    })
    .optional(),
);

/**
 * The database keys alone, so the migration commands (init container) load
 * them without any app secret (ADR 0012 §4). `envSchema` spreads this shape.
 */
export const databaseEnvShape = {
  DB_HOST: z.string().min(1),
  DB_PORT: portNumber(CONFIG_DEFAULTS.DB_PORT),
  DB_NAME: z.string().min(1),
  DB_USERNAME: z.string().min(1),
  DB_PASSWORD: z.string().min(1),
  DB_SSL_MODE: z.preprocess(
    emptyToUndefined,
    z.enum(DB_SSL_MODES).default(CONFIG_DEFAULTS.DB_SSL_MODE),
  ),
  DB_SSL_ROOT_CERT_PATH: z.preprocess(
    emptyToUndefined,
    z.string().refine(isAbsolute, { message: 'must be an absolute path' }).optional(),
  ),
};

export const databaseEnvSchema = z
  .object(databaseEnvShape)
  .superRefine(requireRootCertificateForVerifyFull);

/** Inferred from the plain object: the refinement above takes this type. */
export type DatabaseEnv = z.infer<z.ZodObject<typeof databaseEnvShape>>;

/**
 * Raw environment contract. Every key is listed in `.env.example`.
 * Production-only rules (D17) live in the `superRefine` below.
 */
export const envSchema = z
  .object({
    NODE_ENV: z.enum(NODE_ENVS).default(CONFIG_DEFAULTS.NODE_ENV),
    PORT: portNumber(CONFIG_DEFAULTS.PORT),
    ...databaseEnvShape,
    TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(CONFIG_DEFAULTS.TRUST_PROXY_HOPS),
    CLIENT_IP_HEADER: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .regex(/^[A-Za-z0-9-]+$/)
        .transform((header) => header.toLowerCase())
        .optional(),
    ),
    ALLOW_LOGIN_RATE_LIMIT_OVERRIDE: z.preprocess(
      emptyToUndefined,
      z.literal(LOGIN_RATE_LIMIT_OVERRIDE_OPT_IN).optional(),
    ),
    ...rateLimitOverrideShape,
    ADMIN_ORIGIN: optionalOrigin,
    WEB_ORIGIN: optionalOrigin,
    MAIL_PROVIDER: z.enum(MAIL_PROVIDERS).default(CONFIG_DEFAULTS.MAIL_PROVIDER),
    JWT_ACCESS_SECRET: optionalSecret,
    JWT_ACCESS_KID: optionalKid,
    OTP_PEPPER: optionalSecret,
    TOTP_ENC_KEY: optionalSecret,
    TOTP_ENC_KID: optionalKid,
    TOTP_ENC_PREVIOUS_KEY: optionalSecret,
    TOTP_ENC_PREVIOUS_KID: optionalKid,
    TOTP_ISSUER: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .trim()
        .regex(TOTP_ISSUER_PATTERN, {
          message: `must be 1-${TOTP_ISSUER_MAX_LENGTH} characters without a colon`,
        })
        .optional(),
    ),
    SMTP_HOST: optionalText,
    SMTP_PORT: portNumber(CONFIG_DEFAULTS.SMTP_PORT),
    SMTP_SECURE: envBoolean(CONFIG_DEFAULTS.SMTP_SECURE),
    SMTP_USER: optionalText,
    SMTP_PASSWORD: optionalText,
    MAIL_FROM: optionalText,
    MEDIA_PROVIDER: z.enum(MEDIA_PROVIDERS).default(CONFIG_DEFAULTS.MEDIA_PROVIDER),
    CLOUDINARY_CLOUD_NAME: optionalText,
    CLOUDINARY_API_KEY: optionalText,
    CLOUDINARY_API_SECRET: optionalText,
    CLOUDINARY_FOLDER: optionalText,
    MEDIA_LOCAL_DIR: z.preprocess(
      emptyToUndefined,
      z.string().refine(isAbsolute, { message: 'must be an absolute path' }).optional(),
    ),
    MEDIA_LOCAL_PUBLIC_URL: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .refine(isHttpUrlWithoutQueryOrTrailingSlash, {
          message:
            'must be an absolute http(s) URL with no credentials, query, fragment or trailing slash, e.g. https://example.com/api/v1/media-files',
        })
        .optional(),
    ),
    ALLOW_LOCAL_MEDIA_PROVIDER: optionalText,
    MEDIA_S3_BUCKET: optionalText,
    MEDIA_S3_REGION: z.preprocess(
      emptyToUndefined,
      z.string().min(1).default(CONFIG_DEFAULTS.MEDIA_S3_REGION),
    ),
    MEDIA_S3_ENDPOINT: optionalOrigin,
    MEDIA_S3_ACCESS_KEY_ID: optionalSecret,
    MEDIA_S3_SECRET_ACCESS_KEY: optionalSecret,
    MEDIA_S3_PUBLIC_URL: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .refine(isHttpUrlWithoutQueryOrTrailingSlash, {
          message:
            'must be an absolute http(s) URL with no credentials, query, fragment or trailing slash, e.g. https://media.example.com',
        })
        .optional(),
    ),
    MEDIA_S3_PREFIX: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .regex(MEDIA_S3_PREFIX_PATTERN, {
          message: 'must be segments of a-z, 0-9 and - joined by /, e.g. media/prod',
        })
        .optional(),
    ),
    OWNER_SETUP_TOKEN: optionalSecret,
    WEB_BFF_PROOF_SECRET: optionalSecret,
    REVIEWER_FEATURE_ENABLED: envBoolean(CONFIG_DEFAULTS.REVIEWER_FEATURE_ENABLED),
    SCHEMA_SAVE_ENABLED: envBoolean(CONFIG_DEFAULTS.SCHEMA_SAVE_ENABLED),
    AUDIT_LOG_RETENTION_DAYS: z.preprocess(
      emptyToUndefined,
      z.coerce
        .number()
        .int()
        .min(AUDIT_LOG_RETENTION_DAYS_MIN)
        .max(AUDIT_LOG_RETENTION_DAYS_MAX)
        .default(CONFIG_DEFAULTS.AUDIT_LOG_RETENTION_DAYS),
    ),
    TURNSTILE_SECRET_KEY: optionalSecret,
    TURNSTILE_EXPECTED_HOSTNAME: z.preprocess(emptyToUndefined, hostnameList.optional()),
    ALLOW_TURNSTILE_TEST_SECRET: z.preprocess(
      emptyToUndefined,
      z.literal(TURNSTILE_TEST_SECRET_OPT_IN).optional(),
    ),
    BACKUP_STORAGE_ENDPOINT: optionalOrigin,
    BACKUP_STORAGE_REGION: z.preprocess(
      emptyToUndefined,
      z.string().min(1).default(CONFIG_DEFAULTS.BACKUP_STORAGE_REGION),
    ),
    BACKUP_STORAGE_BUCKET: optionalText,
    BACKUP_STORAGE_PREFIX: z.preprocess(
      emptyToUndefined,
      z
        .string()
        .regex(BACKUP_STORAGE_PREFIX_PATTERN, {
          message: 'must end with / and not start with /, e.g. postgres/',
        })
        .default(CONFIG_DEFAULTS.BACKUP_STORAGE_PREFIX),
    ),
    BACKUP_STORAGE_ACCESS_KEY_ID: optionalSecret,
    BACKUP_STORAGE_SECRET_ACCESS_KEY: optionalSecret,
  })
  .superRefine((env, ctx) => {
    for (const rule of ENV_RULES) rule(env, ctx);
  });

export type Env = z.infer<typeof envSchema>;
