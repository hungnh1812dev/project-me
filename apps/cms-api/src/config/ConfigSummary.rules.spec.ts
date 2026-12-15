import {
  devEnv,
  productionEnv,
  TEST_DB_HOST,
  TEST_DB_NAME,
  TEST_DB_PASSWORD,
  TEST_DB_USERNAME,
  TEST_MAIL_FROM,
  TEST_SECRET_32_BYTES,
  TEST_SMTP_HOST,
  TEST_SMTP_PASSWORD,
  TEST_SMTP_USER,
} from '../../test/fixtures/Env.fixture';
import { loadAppConfig } from './AppConfig.setup';
import {
  CONFIG_DEFAULTS,
  OPTIONAL_SECRET_ENV_KEYS,
  REDACTED,
  SECRET_ENV_KEYS,
} from './Config.constants';
import { summarizeConfig } from './ConfigSummary.rules';
import { envSchema } from './Env.schema';

/** Env keys whose values must never reach the log, beyond the secret lists. */
const OTHER_SECRET_ENV_KEYS = [
  'DB_PASSWORD',
  'SMTP_PASSWORD',
  'CLOUDINARY_API_KEY',
  'CLOUDINARY_API_SECRET',
  'TURNSTILE_SECRET_KEY',
  'BACKUP_STORAGE_ACCESS_KEY_ID',
  'BACKUP_STORAGE_SECRET_ACCESS_KEY',
  'MEDIA_S3_ACCESS_KEY_ID',
  'MEDIA_S3_SECRET_ACCESS_KEY',
] as const;

const SECRET_KEYS_IN_SUMMARY: readonly string[] = [
  ...SECRET_ENV_KEYS,
  ...OPTIONAL_SECRET_ENV_KEYS,
  ...OTHER_SECRET_ENV_KEYS,
];

/** Valid values for keys whose format is not free text. */
const FORMATTED_SENTINELS: Readonly<Record<string, string>> = {
  NODE_ENV: 'development',
  PORT: '3101',
  DB_PORT: '3102',
  DB_SSL_MODE: 'require',
  DB_SSL_ROOT_CERT_PATH: '/sentinel/db-ca.crt',
  MEDIA_LOCAL_DIR: '/sentinel/media-dir',
  MEDIA_LOCAL_PUBLIC_URL: 'https://sentinel-media.example.test/files',
  MEDIA_S3_ENDPOINT: 'https://sentinel-s3-endpoint.example.test',
  MEDIA_S3_PUBLIC_URL: 'https://sentinel-s3-media.example.test',
  MEDIA_S3_PREFIX: 'sentinel-s3-prefix',
  TRUST_PROXY_HOPS: '3',
  SMTP_PORT: '3103',
  SMTP_SECURE: 'true',
  REVIEWER_FEATURE_ENABLED: 'true',
  SCHEMA_SAVE_ENABLED: 'true',
  MAIL_PROVIDER: 'smtp',
  MEDIA_PROVIDER: 'cloudinary',
  ADMIN_ORIGIN: 'https://sentinel-admin.example.test',
  WEB_ORIGIN: 'https://sentinel-web.example.test',
  BACKUP_STORAGE_ENDPOINT: 'https://sentinel-backup.example.test',
  BACKUP_STORAGE_PREFIX: 'sentinel-backup-prefix/',
  ALLOW_LOGIN_RATE_LIMIT_OVERRIDE: 'smoke',
  ALLOW_TURNSTILE_TEST_SECRET: 'smoke',
  TURNSTILE_EXPECTED_HOSTNAME: 'sentinel-web.example.test,sentinel-admin.example.test',
  LOGIN_RATE_LIMIT_IP: '3104',
  LOGIN_RATE_LIMIT_EMAIL: '3105',
  REFRESH_RATE_LIMIT_IP: '3106',
  SETUP_STATUS_RATE_LIMIT_IP: '3107',
  SETUP_SUBMIT_RATE_LIMIT_IP: '3108',
  TWO_FACTOR_EMAIL_RATE_LIMIT_IP: '3109',
  TWO_FACTOR_MANAGE_RATE_LIMIT_IP: '3110',
  ACCOUNT_INVITE_RATE_LIMIT_IP: '3111',
  ACCOUNT_INVITE_RATE_LIMIT_ACTOR: '3112',
  OTP_ISSUE_RATE_LIMIT_ACCOUNT: '3113',
  PASSWORD_SUBMIT_RATE_LIMIT_IP: '3114',
  PASSWORD_CHANGE_RATE_LIMIT_IP: '3115',
  AUDIT_LOG_RETENTION_DAYS: '3116',
  AUDIT_LOG_PURGE_RATE_LIMIT_IP: '3117',
  AUDIT_LOG_PURGE_RATE_LIMIT_ACTOR: '3118',
};

/** Keys with one or two valid values cannot be unique. */
const BOOLEAN_KEYS = [
  'SMTP_SECURE',
  'REVIEWER_FEATURE_ENABLED',
  'SCHEMA_SAVE_ENABLED',
  'ALLOW_TURNSTILE_TEST_SECRET',
];

/** One unique, format-valid value per schema key. */
function sentinelEnv(): Record<string, string> {
  return Object.fromEntries(
    Object.keys(envSchema.shape).map((key) => [
      key,
      FORMATTED_SENTINELS[key] ?? `sentinel-${key.toLowerCase().replaceAll('_', '-')}-value`,
    ]),
  );
}

describe('summarizeConfig', () => {
  it('redacts secrets and database credentials', () => {
    const config = loadAppConfig(productionEnv());
    const summary = JSON.stringify(summarizeConfig(config));
    expect(summary).not.toContain(TEST_SECRET_32_BYTES);
    expect(summary).not.toContain(TEST_DB_PASSWORD);
    expect(summarizeConfig(config).database).toEqual({
      host: TEST_DB_HOST,
      port: 5432,
      database: TEST_DB_NAME,
      user: TEST_DB_USERNAME,
      password: REDACTED,
    });
  });

  it('redacts the SMTP password', () => {
    const config = loadAppConfig(
      productionEnv({
        SMTP_USER: TEST_SMTP_USER,
        SMTP_PASSWORD: TEST_SMTP_PASSWORD,
      }),
    );
    const summary = summarizeConfig(config);
    expect(JSON.stringify(summary)).not.toContain(TEST_SMTP_PASSWORD);
    expect(summary.mail).toEqual({
      provider: 'smtp',
      from: TEST_MAIL_FROM,
      smtp: {
        host: TEST_SMTP_HOST,
        port: CONFIG_DEFAULTS.SMTP_PORT,
        secure: CONFIG_DEFAULTS.SMTP_SECURE,
        user: TEST_SMTP_USER,
        password: REDACTED,
      },
    });
  });

  it('shows the local media block', () => {
    const config = loadAppConfig(
      devEnv({
        MEDIA_PROVIDER: 'local',
        MEDIA_LOCAL_DIR: '/var/media',
        MEDIA_LOCAL_PUBLIC_URL: 'http://localhost:8080/api/v1/media-files',
      }),
    );
    expect(summarizeConfig(config).media).toEqual({
      provider: 'local',
      cloudinary: undefined,
      local: { directory: '/var/media', publicUrl: 'http://localhost:8080/api/v1/media-files' },
      s3: undefined,
    });
  });

  it('shows the S3 media block with both keys only as set or unset', () => {
    const config = loadAppConfig(
      devEnv({
        MEDIA_PROVIDER: 's3',
        MEDIA_S3_BUCKET: 'media-bucket',
        MEDIA_S3_ACCESS_KEY_ID: 'access-key-id-value',
        MEDIA_S3_SECRET_ACCESS_KEY: 'secret-access-key-value',
        MEDIA_S3_PUBLIC_URL: 'https://media.example.test',
        MEDIA_S3_ENDPOINT: 'https://account.r2.example.test',
        MEDIA_S3_PREFIX: 'media/prod',
      }),
    );
    const { media } = summarizeConfig(config);
    expect(media).toMatchObject({
      provider: 's3',
      s3: {
        bucket: 'media-bucket',
        region: 'auto',
        endpoint: 'https://account.r2.example.test',
        publicUrl: 'https://media.example.test',
        prefix: 'media/prod',
        accessKeyId: REDACTED,
        secretAccessKey: REDACTED,
      },
    });
    expect(JSON.stringify(media)).not.toMatch(/access-key-id-value|secret-access-key-value/);
  });

  it('shows the human check group and keeps the Turnstile secret out of it', () => {
    const config = loadAppConfig(
      devEnv({
        TURNSTILE_SECRET_KEY: 'ts-secret-value',
        TURNSTILE_EXPECTED_HOSTNAME: 'web.example.test,admin.example.test',
        ALLOW_TURNSTILE_TEST_SECRET: 'smoke',
      }),
    );
    const summary = summarizeConfig(config);
    expect(summary.humanCheck).toEqual({
      expectedHostnames: ['web.example.test', 'admin.example.test'],
      isTestSecretAllowed: true,
    });
    expect(summary.secrets).toMatchObject({ turnstileSecretKey: REDACTED });
    expect(JSON.stringify(summary)).not.toContain('ts-secret-value');
  });

  it('shows an empty hostname list and a closed test secret by default', () => {
    expect(summarizeConfig(loadAppConfig(devEnv())).humanCheck).toEqual({
      expectedHostnames: [],
      isTestSecretAllowed: false,
    });
  });

  it('shows the schema save switch, on or off', () => {
    expect(summarizeConfig(loadAppConfig(devEnv())).schemaSave).toEqual({ isEnabled: false });
    expect(
      summarizeConfig(loadAppConfig(devEnv({ SCHEMA_SAVE_ENABLED: 'true' }))).schemaSave,
    ).toEqual({ isEnabled: true });
  });

  it('shows unset secrets as unset', () => {
    const summary = summarizeConfig(loadAppConfig(devEnv()));
    expect(summary.secrets).toEqual({
      jwtAccessSecret: 'unset',
      otpPepper: 'unset',
      totpEncKey: 'unset',
      totpEncPreviousKey: 'unset',
      turnstileSecretKey: 'unset',
      ownerSetupToken: 'unset',
    });
  });

  describe('sentinel values', () => {
    const env = sentinelEnv();
    const summary = JSON.stringify(summarizeConfig(loadAppConfig(env)));

    it('gives every schema key a unique value', () => {
      const values = Object.entries(env)
        .filter(([key]) => !BOOLEAN_KEYS.includes(key))
        .map(([, value]) => value);
      expect(new Set(values).size).toBe(values.length);
    });

    it.each(SECRET_KEYS_IN_SUMMARY)('does not log %s', (key) => {
      expect(Object.keys(env)).toContain(key);
      expect(summary).not.toContain(env[key]);
    });
  });
});
