import { expect, test, type APIRequestContext, type APIResponse } from '@playwright/test';

import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import { HTTP, MS_PER_SECOND, RUN_ID } from '../src/E2e.constants';
import { e2eEnv } from '../src/E2e.env';
import { bearer, ownerApiToken, withHumanCheck } from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';
import { freshTotpCode } from '../src/Totp.fixture';

declareSpecSetup({ limited: true });

const LOGIN_FAILED = 'auth.login_failed';
const NO_STORE = 'no-store';
const SHA256_HEX = /^[0-9a-f]{64}$/;
const HASH_PREFIX = /^[0-9a-f]{8}$/;
const WINDOWS_CHROME_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36';
const WRONG_CODE = '000000';
const PAGE_ALL = 'pageSize=100';
const READ_RETRIES = 3;
const TOTP_STEP_TIMEOUT_MS = 120_000;
const EMPTY_RANGE = 'from=2000-01-01T00:00:00.000Z&to=2000-01-02T00:00:00.000Z';

interface AuditRow {
  id: string;
  action: string;
  actor: { type: string; displayName?: string };
  targetId: string | null;
  requestId: string | null;
  origin: string | null;
  authMethod: string | null;
  failureReason: string | null;
  userAgent: string | null;
  browser: { name: string; version: string | null; os: string } | null;
  ipHash: string | null;
  changes: unknown;
}

interface AuditPage {
  data: AuditRow[];
  meta: { total: number };
}

interface SignInEntry {
  accountId: string | null;
  actor: { type: string; displayName?: string; roleName?: string; emailHashPrefix?: string };
  failureCount: number;
  failuresByReason: Record<string, number>;
}

interface SignInPage {
  data: SignInEntry[];
  meta: { total: number };
}

test.describe.serial(
  'owner: audit read API carries the request context and the sign-in summary',
  { tag: ['@cms-api', '@security-audit'] },
  () => {
    test.describe.configure({ timeout: TOTP_STEP_TIMEOUT_MS });
    let request: APIRequestContext;
    let ownerToken: string;
    let secret = '';
    let usedStep: number | undefined;

    const nextCode = async (): Promise<string> => {
      const { code, step } = await freshTotpCode(secret, usedStep);
      usedStep = step;
      return code;
    };

    /** Reads with the owner token; a 429 waits out its `Retry-After`. */
    async function read(path: string, query = ''): Promise<APIResponse> {
      let response = await request.get(`${apiUrl(path)}${query}`, {
        headers: bearer(ownerToken),
      });
      for (let attempt = 0; attempt < READ_RETRIES; attempt += 1) {
        if (response.status() !== HTTP.TOO_MANY_REQUESTS) break;
        const waitSeconds = Number(response.headers()['retry-after'] ?? 1);
        await new Promise((resolve) =>
          setTimeout(resolve, Math.max(waitSeconds, 1) * MS_PER_SECOND),
        );
        response = await request.get(`${apiUrl(path)}${query}`, { headers: bearer(ownerToken) });
      }
      return response;
    }

    async function readRows(query: string): Promise<AuditPage> {
      const response = await read(API_PATHS.AUDIT_LOGS, `?${query}`);
      expect(response.status()).toBe(HTTP.OK);
      return (await response.json()) as AuditPage;
    }

    async function readSummary(): Promise<SignInPage> {
      const response = await read(API_PATHS.AUDIT_LOGS_SIGN_INS, `?${PAGE_ALL}`);
      expect(response.status()).toBe(HTTP.OK);
      expect(response.headers()['cache-control']).toContain(NO_STORE);
      return (await response.json()) as SignInPage;
    }

    const ownerEntry = (page: SignInPage): SignInEntry | undefined =>
      page.data.find((entry) => entry.actor.type === 'account' && entry.actor.roleName === 'Owner');

    const loginAs = (email: string, password: string, headers: Record<string, string> = {}) =>
      request.post(apiUrl(API_PATHS.AUTH.LOGIN), {
        headers,
        data: withHumanCheck({ email, password }),
      });

    test.beforeAll(async ({ playwright }) => {
      request = await playwright.request.newContext();
      ownerToken = await ownerApiToken(request);
      const setup = await request.post(apiUrl(API_PATHS.AUTH.TWO_FACTOR_TOTP_SETUP), {
        headers: bearer(ownerToken),
      });
      expect(setup.status()).toBe(HTTP.OK);
      secret = ((await setup.json()) as { secret: string }).secret;
      const enabled = await request.post(apiUrl(API_PATHS.AUTH.TWO_FACTOR_ENABLE), {
        headers: bearer(ownerToken),
        data: { method: 'totp', password: e2eEnv.ownerPassword, code: await nextCode() },
      });
      expect(enabled.status()).toBe(HTTP.NO_CONTENT);
    });

    test.afterAll(async () => {
      if (secret !== '') {
        const disabled = await request.post(apiUrl(API_PATHS.AUTH.TWO_FACTOR_DISABLE), {
          headers: bearer(ownerToken),
          data: { password: e2eEnv.ownerPassword, code: await nextCode() },
        });
        expect(disabled.status()).toBe(HTTP.NO_CONTENT);
      }
      await request.dispose();
    });

    test('a row carries the request context and each filter narrows the list', async () => {
      const wrong = await loginAs(e2eEnv.ownerEmail, `${e2eEnv.ownerPassword}-wrong`, {
        'user-agent': WINDOWS_CHROME_AGENT,
      });
      expect(wrong.status()).toBe(HTTP.UNAUTHORIZED);
      const requestId = wrong.headers()['x-request-id'] ?? '';
      expect(requestId).not.toBe('');

      const own = await readRows(`requestId=${requestId}`);
      expect(own.meta.total).toBe(1);
      const row = own.data[0];
      expect(row).toMatchObject({
        action: LOGIN_FAILED,
        requestId,
        origin: 'api',
        authMethod: 'password',
        failureReason: 'bad_password',
        userAgent: WINDOWS_CHROME_AGENT,
        browser: { name: 'Chrome', os: 'Windows' },
        changes: null,
      });
      expect(row).not.toHaveProperty('ip');
      expect(row?.ipHash).toMatch(SHA256_HEX);

      const everything = await readRows(PAGE_ALL);
      const narrowed: [string, (candidate: AuditRow) => boolean][] = [
        ['origin=api', (candidate) => candidate.origin === 'api'],
        ['authMethod=password', (candidate) => candidate.authMethod === 'password'],
        ['failuresOnly=true', (candidate) => candidate.failureReason !== null],
        [`ipHash=${row?.ipHash ?? ''}`, (candidate) => candidate.ipHash === row?.ipHash],
        [
          `accountId=${row?.targetId ?? ''}`,
          (candidate) => candidate.targetId === row?.targetId || candidate.actor.type === 'account',
        ],
      ];
      for (const [query, matches] of narrowed) {
        const page = await readRows(`${query}&${PAGE_ALL}`);
        expect(page.meta.total, query).toBeGreaterThan(0);
        expect(page.data.every(matches), query).toBe(true);
        expect(page.meta.total, query).toBeLessThanOrEqual(everything.meta.total);
      }
      const byAccount = await readRows(`accountId=${row?.targetId ?? ''}`);
      expect(byAccount.meta.total).toBeLessThan(everything.meta.total);
      const noWeb = await readRows('origin=web');
      expect(noWeb.data.every((candidate) => candidate.origin === 'web')).toBe(true);
    });

    test('a bad filter value is a 400 that names the parameter and never echoes the value', async () => {
      const bad: [string, string][] = [
        ['requestId', 'bad value!'],
        ['ipHash', 'zzqcvalue'],
        ['origin', 'marsqc'],
        ['authMethod', 'teleportqc'],
        ['accountId', 'notanidqc'],
      ];
      for (const [name, value] of bad) {
        const response = await read(API_PATHS.AUDIT_LOGS, `?${name}=${encodeURIComponent(value)}`);
        expect(response.status(), name).toBe(HTTP.BAD_REQUEST);
        const body = await response.text();
        expect(body, name).toContain(`"${name}"`);
        expect(body, name).not.toContain(value);
        expect(body, name).not.toContain('stack');
      }
    });

    test('the summary counts wrong passwords and a wrong code per account, an unknown email once', async () => {
      const before = ownerEntry(await readSummary());
      const unknownEmail = `nobody-summary-${RUN_ID}@${new URL(e2eEnv.webUrl).hostname}`;

      let firstWrongRequestId = '';
      for (let attempt = 0; attempt < 2; attempt += 1) {
        const wrong = await loginAs(e2eEnv.ownerEmail, `${e2eEnv.ownerPassword}-wrong`);
        expect(wrong.status()).toBe(HTTP.UNAUTHORIZED);
        firstWrongRequestId ||= wrong.headers()['x-request-id'] ?? '';
      }
      const first = await loginAs(e2eEnv.ownerEmail, e2eEnv.ownerPassword);
      expect(first.status()).toBe(HTTP.OK);
      const { tempToken } = (await first.json()) as { tempToken: string };
      const badCode = await request.post(apiUrl(API_PATHS.AUTH.TWO_FACTOR_VERIFY), {
        data: withHumanCheck({ tempToken, code: WRONG_CODE }),
      });
      expect(badCode.status()).toBe(HTTP.UNAUTHORIZED);
      const unknown = await loginAs(unknownEmail, 'a-long-unused-password-for-e2e');
      expect(unknown.status()).toBe(HTTP.UNAUTHORIZED);

      await expect
        .poll(async () => ownerEntry(await readSummary())?.failureCount ?? 0, { timeout: 15_000 })
        .toBe((before?.failureCount ?? 0) + 3);
      const summary = await readSummary();
      const after = ownerEntry(summary);
      expect(after?.failuresByReason.bad_password).toBe(
        (before?.failuresByReason.bad_password ?? 0) + 2,
      );
      expect(after?.failuresByReason.bad_code).toBe((before?.failuresByReason.bad_code ?? 0) + 1);

      const ownRow = (await readRows(`requestId=${firstWrongRequestId}`)).data[0];
      expect(ownRow?.targetId).not.toBeNull();
      expect(after?.accountId).toBe(ownRow?.targetId);

      const unknownEntries = summary.data.filter((entry) => entry.actor.type === 'unknown_email');
      expect(unknownEntries.length).toBeGreaterThan(0);
      for (const entry of unknownEntries) {
        expect(entry.accountId).toBeNull();
        expect(entry.actor.emailHashPrefix).toMatch(HASH_PREFIX);
      }
      expect(unknownEntries.some((entry) => entry.failuresByReason.unknown_account === 1)).toBe(
        true,
      );
      expect(JSON.stringify(summary)).not.toContain(unknownEntries.length > 0 ? unknownEmail : '');
      const counts = summary.data.map((entry) => entry.failureCount);
      expect(counts).toEqual([...counts].sort((a, b) => b - a));
    });

    test('a range with no rows answers an empty page; only the owner reads', async () => {
      const empty = await read(API_PATHS.AUDIT_LOGS_SIGN_INS, `?${EMPTY_RANGE}`);
      expect(empty.status()).toBe(HTTP.OK);
      expect(((await empty.json()) as SignInPage).meta.total).toBe(0);

      const url = apiUrl(API_PATHS.AUDIT_LOGS_SIGN_INS);
      const anonymous = await request.get(url);
      expect(anonymous.status()).toBe(HTTP.UNAUTHORIZED);

      const adminLogin = await loginAs(e2eEnv.twoFactorEmail, e2eEnv.twoFactorPassword);
      expect(adminLogin.status()).toBe(HTTP.OK);
      const adminToken = ((await adminLogin.json()) as { accessToken: string }).accessToken;
      const admin = await request.get(url, { headers: bearer(adminToken) });
      expect(admin.status()).toBe(HTTP.FORBIDDEN);
      expect(await admin.text()).not.toContain('"data"');

      const created = await request.post(apiUrl(API_PATHS.API_TOKENS), {
        headers: bearer(ownerToken),
        data: {
          name: `audit read token ${RUN_ID}`,
          scope: { permissions: [{ subject: '*', action: 'read' }] },
        },
      });
      expect(created.status()).toBe(HTTP.CREATED);
      const apiToken = (await created.json()) as { id: string; token: string };
      try {
        const tokenRead = await request.get(url, { headers: bearer(apiToken.token) });
        expect(tokenRead.status()).toBe(HTTP.UNAUTHORIZED);
        const body = await tokenRead.text();
        expect(body).not.toContain('"data"');
        expect(body).not.toMatch(/at \S+ \(|node_modules/);
      } finally {
        const revoked = await request.post(
          apiUrl(`${API_PATHS.API_TOKENS}/${apiToken.id}/revoke`),
          { headers: bearer(ownerToken) },
        );
        expect(revoked.status()).toBeLessThan(HTTP.BAD_REQUEST);
      }
    });
  },
);
