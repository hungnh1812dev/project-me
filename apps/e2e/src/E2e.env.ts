import { SERIAL_WORKERS } from './E2e.constants';

function requireEnv(name: string): string {
  const value = process.env[name];
  if (value === undefined || value.trim() === '') {
    throw new Error(
      `${name} is not set. Run through \`SMOKE_E2E=1 pnpm smoke\` or see apps/e2e/README.md.`,
    );
  }
  return value;
}

function readWorkers(): number {
  const raw = process.env['E2E_WORKERS']?.trim();
  if (raw === undefined || raw === '') return SERIAL_WORKERS;
  const count = Number(raw);
  if (!Number.isInteger(count) || count < 1) {
    throw new Error(`E2E_WORKERS must be a positive integer, got "${raw}".`);
  }
  return count;
}

/** The only reader of `process.env` in the e2e suite. See `.env.example`. */
export const e2eEnv = Object.freeze({
  /** Origin of cms-admin, e.g. `http://admin.domain.localhost:8080`. */
  adminUrl: requireEnv('E2E_ADMIN_URL'),
  /** Base URL of cms-api as the admin calls it, e.g. `http://domain.localhost:8080/api/v1`. */
  apiBaseUrl: requireEnv('E2E_API_BASE_URL'),
  /** Origin of apps/web (smoke: the proxy's bare domain; dev: the Next dev server). */
  webUrl: requireEnv('E2E_WEB_URL'),
  ownerEmail: requireEnv('E2E_OWNER_EMAIL'),
  ownerPassword: requireEnv('E2E_OWNER_PASSWORD'),
  /**
   * Dedicated 2FA account seeded by scripts/smoke.sh, so the 2FA spec
   * never spends the owner's login budget (5 per email per 15 min).
   */
  twoFactorEmail: requireEnv('E2E_2FA_EMAIL'),
  twoFactorPassword: requireEnv('E2E_2FA_PASSWORD'),
  /**
   * Reader accounts seeded by scripts/smoke.sh: role `guest`, so
   * `/auth/me` lists no permission and the web may share their session. The
   * 2FA one has email codes on. Kept apart from the owner / admin accounts.
   */
  readerEmail: requireEnv('E2E_READER_EMAIL'),
  readerPassword: requireEnv('E2E_READER_PASSWORD'),
  reader2faEmail: requireEnv('E2E_READER_2FA_EMAIL'),
  reader2faPassword: requireEnv('E2E_READER_2FA_PASSWORD'),
  /** Optional editor account (role `editor`, seeded by the stack scripts); specs that need it skip when unset. */
  editorEmail: process.env['E2E_EDITOR_EMAIL']?.trim() || undefined,
  editorPassword: process.env['E2E_EDITOR_PASSWORD']?.trim() || undefined,
  /** Mailpit (SMTP sink of the smoke stack), e.g. `http://mail.domain.localhost:8080`. */
  mailpitUrl: requireEnv('E2E_MAILPIT_URL'),
  /** Smoke database container, user and name, read from compose by scripts/smoke.sh. */
  dbContainer: requireEnv('E2E_DB_CONTAINER'),
  dbUser: requireEnv('E2E_DB_USER'),
  dbName: requireEnv('E2E_DB_NAME'),
  /** True when the run targets the dev stack (`E2E_STACK=dev`); the full stack is the strict one. */
  isDevStack: process.env['E2E_STACK'] === 'dev',
  /** Worker count of the run (`E2E_WORKERS`, a positive integer); unset means one worker. */
  workers: readWorkers(),
  /** Set in CI to forbid `test.only` and retry once. */
  ci: process.env['CI'] !== undefined && process.env['CI'] !== '',
});
