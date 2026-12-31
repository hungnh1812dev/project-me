import type { z } from 'zod';

import {
  BACKUP_STORAGE_REQUIRED_KEYS,
  CONFIG_DEFAULTS,
  LOCAL_MEDIA_PROVIDER_OPT_IN,
  LOGIN_RATE_LIMIT_OVERRIDE_OPT_IN,
  MIN_SECRET_BYTES,
  OPTIONAL_SECRET_ENV_KEYS,
  RATE_LIMIT_OVERRIDE_ENV_KEYS,
  SECRET_ENV_KEYS,
  TURNSTILE_ALWAYS_PASS_TEST_SECRET,
  TURNSTILE_TEST_SECRET_OPT_IN,
} from './Config.constants';
import type { DatabaseEnv, Env } from './Env.schema';

type EnvIssueContext = z.RefinementCtx;
type EnvRule = (env: Env, ctx: EnvIssueContext) => void;

/** Keys that are optional in development but required in production. */
const PRODUCTION_REQUIRED_KEYS = [
  'ADMIN_ORIGIN',
  'WEB_ORIGIN',
  'JWT_ACCESS_KID',
  'TOTP_ENC_KID',
] as const;

/** Keys required whenever MEDIA_PROVIDER=cloudinary (any NODE_ENV). */
const CLOUDINARY_REQUIRED_KEYS = [
  'CLOUDINARY_CLOUD_NAME',
  'CLOUDINARY_API_KEY',
  'CLOUDINARY_API_SECRET',
] as const;

/** Keys required whenever MEDIA_PROVIDER=local (any NODE_ENV). */
const LOCAL_MEDIA_REQUIRED_KEYS = ['MEDIA_LOCAL_DIR', 'MEDIA_LOCAL_PUBLIC_URL'] as const;

/** Keys required whenever MEDIA_PROVIDER=s3 (any NODE_ENV). */
const S3_MEDIA_REQUIRED_KEYS = [
  'MEDIA_S3_BUCKET',
  'MEDIA_S3_ACCESS_KEY_ID',
  'MEDIA_S3_SECRET_ACCESS_KEY',
  'MEDIA_S3_PUBLIC_URL',
] as const;

/** Keys required whenever MAIL_PROVIDER=smtp (any NODE_ENV). */
const SMTP_REQUIRED_KEYS = ['SMTP_HOST', 'MAIL_FROM'] as const;

function addIssue(ctx: EnvIssueContext, key: string, message: string): void {
  ctx.addIssue({ code: 'custom', path: [key], message });
}

function addMissingIssues(
  env: Env,
  ctx: EnvIssueContext,
  keys: readonly (keyof Env)[],
  message: (key: string) => string,
): void {
  for (const key of keys) {
    if (env[key] === undefined) addIssue(ctx, key, message(key));
  }
}

function addShortSecretIssue(ctx: EnvIssueContext, key: string, value: string): void {
  if (Buffer.byteLength(value, 'utf8') < MIN_SECRET_BYTES) {
    addIssue(ctx, key, `${key} must be at least ${MIN_SECRET_BYTES} bytes in production`);
  }
}

const requireSmtpSettings: EnvRule = (env, ctx) => {
  if (env.MAIL_PROVIDER !== 'smtp') return;
  addMissingIssues(
    env,
    ctx,
    SMTP_REQUIRED_KEYS,
    (key) => `${key} is required when MAIL_PROVIDER=smtp`,
  );
};

const requireCloudinarySettings: EnvRule = (env, ctx) => {
  if (env.MEDIA_PROVIDER !== 'cloudinary') return;
  addMissingIssues(
    env,
    ctx,
    CLOUDINARY_REQUIRED_KEYS,
    (key) => `${key} is required when MEDIA_PROVIDER=cloudinary`,
  );
};

const requireLocalMediaSettings: EnvRule = (env, ctx) => {
  if (env.MEDIA_PROVIDER !== 'local') return;
  addMissingIssues(
    env,
    ctx,
    LOCAL_MEDIA_REQUIRED_KEYS,
    (key) => `${key} is required when MEDIA_PROVIDER=local`,
  );
};

const requireS3MediaSettings: EnvRule = (env, ctx) => {
  if (env.MEDIA_PROVIDER !== 's3') return;
  addMissingIssues(
    env,
    ctx,
    S3_MEDIA_REQUIRED_KEYS,
    (key) => `${key} is required when MEDIA_PROVIDER=s3`,
  );
  // Without an endpoint the store is AWS S3, which has no `auto` region.
  if (
    env.MEDIA_S3_ENDPOINT === undefined &&
    env.MEDIA_S3_REGION === CONFIG_DEFAULTS.MEDIA_S3_REGION
  ) {
    addIssue(
      ctx,
      'MEDIA_S3_REGION',
      'MEDIA_S3_REGION must be the bucket region (not auto) when MEDIA_S3_ENDPOINT is unset',
    );
  }
};

const requireSmtpCredentialsTogether: EnvRule = (env, ctx) => {
  if ((env.SMTP_USER === undefined) !== (env.SMTP_PASSWORD === undefined)) {
    addIssue(
      ctx,
      'SMTP_PASSWORD',
      'SMTP_USER and SMTP_PASSWORD must be set together or both left empty',
    );
  }
};

const requireBackupStorageKeysTogether: EnvRule = (env, ctx) => {
  const isAnySet = BACKUP_STORAGE_REQUIRED_KEYS.some((key) => env[key] !== undefined);
  if (!isAnySet) return;
  addMissingIssues(
    env,
    ctx,
    BACKUP_STORAGE_REQUIRED_KEYS,
    (key) => `${key} is required when any other BACKUP_STORAGE_* key is set (all four or none)`,
  );
};

const requirePreviousTotpKeyPair: EnvRule = (env, ctx) => {
  if ((env.TOTP_ENC_PREVIOUS_KEY === undefined) !== (env.TOTP_ENC_PREVIOUS_KID === undefined)) {
    addIssue(
      ctx,
      'TOTP_ENC_PREVIOUS_KID',
      'TOTP_ENC_PREVIOUS_KEY and TOTP_ENC_PREVIOUS_KID must be set together or both left empty',
    );
  }
};

const requireDistinctPreviousTotpKid: EnvRule = (env, ctx) => {
  const totpEncKid = env.TOTP_ENC_KID ?? CONFIG_DEFAULTS.TOTP_ENC_KID;
  if (env.TOTP_ENC_PREVIOUS_KID === totpEncKid) {
    addIssue(ctx, 'TOTP_ENC_PREVIOUS_KID', 'TOTP_ENC_PREVIOUS_KID must differ from TOTP_ENC_KID');
  }
};

const rejectRateLimitOverrideWithoutOptIn: EnvRule = (env, ctx) => {
  if (env.ALLOW_LOGIN_RATE_LIMIT_OVERRIDE === LOGIN_RATE_LIMIT_OVERRIDE_OPT_IN) return;
  for (const key of RATE_LIMIT_OVERRIDE_ENV_KEYS) {
    if (env[key] !== undefined) {
      addIssue(
        ctx,
        key,
        `${key} is not allowed in production without ALLOW_LOGIN_RATE_LIMIT_OVERRIDE=${LOGIN_RATE_LIMIT_OVERRIDE_OPT_IN}`,
      );
    }
  }
};

const rejectFakeMediaProvider: EnvRule = (env, ctx) => {
  if (env.MEDIA_PROVIDER === 'fake') {
    addIssue(ctx, 'MEDIA_PROVIDER', 'MEDIA_PROVIDER=fake is not allowed in production');
  }
};

const rejectLocalMediaProviderWithoutOptIn: EnvRule = (env, ctx) => {
  if (env.MEDIA_PROVIDER !== 'local') return;
  if (env.ALLOW_LOCAL_MEDIA_PROVIDER === LOCAL_MEDIA_PROVIDER_OPT_IN) return;
  addIssue(
    ctx,
    'MEDIA_PROVIDER',
    `MEDIA_PROVIDER=local is not allowed in production without ALLOW_LOCAL_MEDIA_PROVIDER=${LOCAL_MEDIA_PROVIDER_OPT_IN}`,
  );
};

const rejectConsoleMailProvider: EnvRule = (env, ctx) => {
  if (env.MAIL_PROVIDER === 'console') {
    addIssue(ctx, 'MAIL_PROVIDER', 'MAIL_PROVIDER=console is not allowed in production');
  }
};

const rejectSchemaSave: EnvRule = (env, ctx) => {
  if (env.SCHEMA_SAVE_ENABLED) {
    addIssue(ctx, 'SCHEMA_SAVE_ENABLED', 'SCHEMA_SAVE_ENABLED is not allowed in production');
  }
};

const requireHttpsBackupEndpoint: EnvRule = (env, ctx) => {
  const endpoint = env.BACKUP_STORAGE_ENDPOINT;
  if (endpoint !== undefined && !endpoint.startsWith('https:')) {
    addIssue(
      ctx,
      'BACKUP_STORAGE_ENDPOINT',
      'BACKUP_STORAGE_ENDPOINT must be an https: origin in production',
    );
  }
};

const requireHttpsMediaS3PublicUrl: EnvRule = (env, ctx) => {
  const publicUrl = env.MEDIA_S3_PUBLIC_URL;
  if (env.MEDIA_PROVIDER === 's3' && publicUrl !== undefined && !publicUrl.startsWith('https:')) {
    addIssue(ctx, 'MEDIA_S3_PUBLIC_URL', 'MEDIA_S3_PUBLIC_URL must be an https: URL in production');
  }
};

const requireHttpsMediaS3Endpoint: EnvRule = (env, ctx) => {
  const endpoint = env.MEDIA_S3_ENDPOINT;
  if (env.MEDIA_PROVIDER === 's3' && endpoint !== undefined && !endpoint.startsWith('https:')) {
    addIssue(ctx, 'MEDIA_S3_ENDPOINT', 'MEDIA_S3_ENDPOINT must be an https: origin in production');
  }
};

const requireSafeTurnstileSecret: EnvRule = (env, ctx) => {
  const secret = env.TURNSTILE_SECRET_KEY;
  if (secret === undefined) {
    addIssue(ctx, 'TURNSTILE_SECRET_KEY', 'TURNSTILE_SECRET_KEY is required in production');
  } else if (secret === TURNSTILE_ALWAYS_PASS_TEST_SECRET) {
    if (env.ALLOW_TURNSTILE_TEST_SECRET !== TURNSTILE_TEST_SECRET_OPT_IN) {
      addIssue(
        ctx,
        'TURNSTILE_SECRET_KEY',
        `the Turnstile test secret is not allowed in production without ALLOW_TURNSTILE_TEST_SECRET=${TURNSTILE_TEST_SECRET_OPT_IN}`,
      );
    }
  } else if (env.TURNSTILE_EXPECTED_HOSTNAME === undefined) {
    addIssue(
      ctx,
      'TURNSTILE_EXPECTED_HOSTNAME',
      'TURNSTILE_EXPECTED_HOSTNAME is required in production with a real Turnstile secret',
    );
  }
};

const requireProductionKeys: EnvRule = (env, ctx) => {
  addMissingIssues(env, ctx, PRODUCTION_REQUIRED_KEYS, (key) => `${key} is required in production`);
};

const requireStrongSecrets: EnvRule = (env, ctx) => {
  for (const key of SECRET_ENV_KEYS) {
    const value = env[key];
    if (value === undefined) {
      addIssue(ctx, key, `${key} is required in production`);
    } else {
      addShortSecretIssue(ctx, key, value);
    }
  }
  for (const key of OPTIONAL_SECRET_ENV_KEYS) {
    const value = env[key];
    if (value !== undefined) addShortSecretIssue(ctx, key, value);
  }
};

const requireStrongWebBffProofSecret: EnvRule = (env, ctx) => {
  const value = env.WEB_BFF_PROOF_SECRET;
  if (value !== undefined && Buffer.byteLength(value, 'utf8') < MIN_SECRET_BYTES) {
    addIssue(
      ctx,
      'WEB_BFF_PROOF_SECRET',
      `WEB_BFF_PROOF_SECRET must be at least ${MIN_SECRET_BYTES} bytes when set`,
    );
  }
};

const PRODUCTION_RULES: readonly EnvRule[] = [
  rejectRateLimitOverrideWithoutOptIn,
  rejectFakeMediaProvider,
  rejectLocalMediaProviderWithoutOptIn,
  rejectConsoleMailProvider,
  rejectSchemaSave,
  requireHttpsBackupEndpoint,
  requireHttpsMediaS3PublicUrl,
  requireHttpsMediaS3Endpoint,
  requireProductionKeys,
  requireSafeTurnstileSecret,
  requireStrongSecrets,
];

/** Shared by `databaseEnvSchema` (migration commands) and `envSchema`. */
export function requireRootCertificateForVerifyFull(env: DatabaseEnv, ctx: EnvIssueContext): void {
  if (env.DB_SSL_MODE === 'verify-full' && !env.DB_SSL_ROOT_CERT_PATH) {
    addIssue(
      ctx,
      'DB_SSL_ROOT_CERT_PATH',
      'DB_SSL_ROOT_CERT_PATH is required when DB_SSL_MODE=verify-full',
    );
  }
}

const ALWAYS_RULES: readonly EnvRule[] = [
  requireRootCertificateForVerifyFull,
  requireSmtpSettings,
  requireCloudinarySettings,
  requireLocalMediaSettings,
  requireS3MediaSettings,
  requireSmtpCredentialsTogether,
  requireBackupStorageKeysTogether,
  requirePreviousTotpKeyPair,
  requireDistinctPreviousTotpKid,
  requireStrongWebBffProofSecret,
];

const runProductionRules: EnvRule = (env, ctx) => {
  if (env.NODE_ENV !== 'production') return;
  for (const rule of PRODUCTION_RULES) rule(env, ctx);
};

/** Cross-field rules in the order their messages are reported. */
export const ENV_RULES: readonly EnvRule[] = [...ALWAYS_RULES, runProductionRules];
