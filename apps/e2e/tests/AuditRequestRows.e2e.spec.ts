import { expect, test, type APIRequestContext } from '@playwright/test';

import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import { skipWithoutContentTypes } from '../src/ContentTypes.fixture';
import { E2E_VISITOR_ROLE, HTTP, RUN_ID } from '../src/E2e.constants';
import { e2eEnv } from '../src/E2e.env';
import {
  bearer,
  ownerApiToken,
  setReviewerAccess,
  setReviewerRoleRows,
  withHumanCheck,
} from '../src/Session.fixture';
import {
  newestAuditRowId,
  readAuditRowsAfter,
  type AuditRowRecord,
} from '../src/SmokeDatabase.client';
import { declareSpecSetup } from '../src/SpecSetup.fixture';
import { freshTotpCode } from '../src/Totp.fixture';

declareSpecSetup({ limited: true });

const LOGIN_SUCCEEDED = 'auth.login_succeeded';
const LOGIN_FAILED = 'auth.login_failed';
const SIGN_IN_BLOCKED = 'auth.sign_in_blocked';
const VERIFY_FAILED = 'two_factor.verify_failed';
const ACCOUNT_ROLE_CHANGED = 'account.role_changed';
const ACCOUNT_UPDATED = 'account.updated';
const API_TOKEN_UPDATED = 'api_token.updated';
const REVIEWER_REQUEST = 'reviewer.request';
const REDACTED = 'redacted';
const POLL_TIMEOUT_MS = 15_000;
const SETTLE_MS = 2_000;
const TOTP_STEP_TIMEOUT_MS = 120_000;
const SHA256_HEX = /^[0-9a-f]{64}$/;
const FORBIDDEN_METADATA_KEYS = ['twoFactorMethod', 'method', 'reason'];
/** A content subject a token scope may name (media and other system subjects are refused). */
const TOKEN_SUBJECT = 'common-text';
const READABLE_SLUG = 'en-vocab';
const READ_ROWS = [{ subject: READABLE_SLUG, action: 'read' }];

/** Polls until the writer (it records after the answer) has written `count` rows of the action. */
async function rowsOf(startId: number, action: string, count = 1): Promise<AuditRowRecord[]> {
  await expect
    .poll(() => readAuditRowsAfter(startId, action).length, { timeout: POLL_TIMEOUT_MS })
    .toBeGreaterThanOrEqual(count);
  return readAuditRowsAfter(startId, action);
}

function expectNoLegacyMetadata(rows: readonly AuditRowRecord[]): void {
  for (const row of rows) {
    for (const key of FORBIDDEN_METADATA_KEYS) {
      expect(row.metadata ?? {}, `${row.action} metadata`).not.toHaveProperty(key);
    }
  }
}

const login = (request: APIRequestContext, email: string, password: string) =>
  request.post(apiUrl(API_PATHS.AUTH.LOGIN), { data: withHumanCheck({ email, password }) });

test.describe.serial(
  'sign-in audit rows carry method and reason in their columns',
  { tag: ['@cms-api', '@security-audit'] },
  () => {
    test.describe.configure({ timeout: TOTP_STEP_TIMEOUT_MS });
    let request: APIRequestContext;
    let ownerToken: string;
    let startId = 0;
    let secret = '';
    let usedStep: number | undefined;

    const nextCode = async (): Promise<string> => {
      const { code, step } = await freshTotpCode(secret, usedStep);
      usedStep = step;
      return code;
    };

    test.beforeAll(async ({ playwright }) => {
      request = await playwright.request.newContext();
      startId = newestAuditRowId();
    });

    test.afterAll(async () => {
      test.setTimeout(TOTP_STEP_TIMEOUT_MS);
      if (secret !== '') {
        const disabled = await request.post(apiUrl(API_PATHS.AUTH.TWO_FACTOR_DISABLE), {
          headers: bearer(ownerToken),
          data: { password: e2eEnv.ownerPassword, code: await nextCode() },
        });
        expect(disabled.status()).toBe(HTTP.NO_CONTENT);
      }
      await request.dispose();
    });

    test('a password sign-in, a wrong password and an unknown email record method and reason', async () => {
      ownerToken = await ownerApiToken(request);
      const wrong = await login(request, e2eEnv.ownerEmail, `${e2eEnv.ownerPassword}-wrong`);
      expect(wrong.status()).toBe(HTTP.UNAUTHORIZED);
      const unknown = await login(
        request,
        `nobody-${RUN_ID}@${new URL(e2eEnv.webUrl).hostname}`,
        'a-long-unused-password-for-e2e',
      );
      expect(unknown.status()).toBe(HTTP.UNAUTHORIZED);

      const succeeded = await rowsOf(startId, LOGIN_SUCCEEDED);
      expect(succeeded.at(-1)).toMatchObject({ authMethod: 'password', failureReason: null });
      const failed = await rowsOf(startId, LOGIN_FAILED, 2);
      expect(failed.map((row) => [row.authMethod, row.failureReason])).toEqual([
        ['password', 'bad_password'],
        ['password', 'unknown_account'],
      ]);
      expectNoLegacyMetadata([...succeeded, ...failed]);
    });

    test('a refused sign-in (no body, malformed body, no human check) adds no sign-in row', async () => {
      await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
      const before = newestAuditRowId();
      const url = apiUrl(API_PATHS.AUTH.LOGIN);
      const noBody = await request.post(url);
      const malformed = await request.post(url, {
        headers: { 'content-type': 'application/json' },
        data: '{"email": ',
      });
      const noHumanCheck = await request.post(url, {
        data: { email: e2eEnv.ownerEmail, password: e2eEnv.ownerPassword },
      });
      for (const response of [noBody, malformed, noHumanCheck]) {
        expect(response.status()).toBeGreaterThanOrEqual(HTTP.BAD_REQUEST);
      }
      await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));
      // The count of blocked sign-ins (SA-22) is stored once a minute, maybe just now.
      const added = readAuditRowsAfter(before).filter(({ action }) => action !== SIGN_IN_BLOCKED);
      expect(added).toEqual([]);
    });

    test('a TOTP sign-in, a wrong code and a wrong password on a 2FA account', async () => {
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
      const afterEnable = newestAuditRowId();

      const first = await login(request, e2eEnv.ownerEmail, e2eEnv.ownerPassword);
      expect(first.status()).toBe(HTTP.OK);
      const { requires2FA, tempToken } = (await first.json()) as {
        requires2FA: boolean;
        tempToken: string;
      };
      expect(requires2FA).toBe(true);

      const verify = (code: string) =>
        request.post(apiUrl(API_PATHS.AUTH.TWO_FACTOR_VERIFY), {
          data: withHumanCheck({ tempToken, code }),
        });
      const badCode = await verify('000000');
      expect(badCode.status()).toBe(HTTP.UNAUTHORIZED);
      const goodCode = await verify(await nextCode());
      expect(goodCode.status()).toBe(HTTP.OK);
      const wrongPassword = await login(
        request,
        e2eEnv.ownerEmail,
        `${e2eEnv.ownerPassword}-wrong`,
      );
      expect(wrongPassword.status()).toBe(HTTP.UNAUTHORIZED);

      const verifyFailed = await rowsOf(afterEnable, VERIFY_FAILED);
      expect(verifyFailed.at(-1)).toMatchObject({
        authMethod: 'password_totp',
        failureReason: 'bad_code',
      });
      const succeeded = await rowsOf(afterEnable, LOGIN_SUCCEEDED);
      expect(succeeded.at(-1)).toMatchObject({ authMethod: 'password_totp' });
      const failed = await rowsOf(afterEnable, LOGIN_FAILED);
      // A failed first step never shows the account's second factor (SA-11).
      expect(failed.at(-1)).toMatchObject({
        authMethod: 'password',
        failureReason: 'bad_password',
      });
      expectNoLegacyMetadata([...verifyFailed, ...succeeded, ...failed]);
    });
  },
);

test.describe.serial(
  'access writes list their changes, never a value',
  { tag: ['@cms-api', '@security-audit'] },
  () => {
    let request: APIRequestContext;
    let ownerToken: string;
    let startId = 0;

    test.beforeAll(async ({ playwright }) => {
      request = await playwright.request.newContext();
      ownerToken = await ownerApiToken(request);
      startId = newestAuditRowId();
    });

    test.afterAll(async () => {
      await request.dispose();
    });

    test('a role change, a display name edit and a token scope edit', async () => {
      const headers = bearer(ownerToken);
      const roles = (await (await request.get(apiUrl(API_PATHS.ROLES), { headers })).json()) as {
        data: { id: string; slug: string; manageable: boolean; rank: number }[];
      };
      const accounts = (await (
        await request.get(`${apiUrl(API_PATHS.ACCOUNTS)}?pageSize=100`, { headers })
      ).json()) as {
        data: {
          id: string;
          email: string;
          displayName: string;
          role: { id: string; slug: string };
        }[];
      };
      const target = accounts.data.find((account) => account.email === e2eEnv.editorEmail);
      expect(target).toBeDefined();
      const original = target!;
      const other = roles.data.find(
        (role) => role.slug === 'admin' && role.id !== original.role.id,
      );
      expect(other).toBeDefined();
      const accountUrl = apiUrl(`${API_PATHS.ACCOUNTS}/${original.id}`);
      try {
        const changed = await request.patch(accountUrl, { headers, data: { roleId: other!.id } });
        expect(changed.status()).toBe(HTTP.OK);
        const renamed = await request.patch(accountUrl, {
          headers,
          data: { displayName: `E2E renamed ${RUN_ID}` },
        });
        expect(renamed.status()).toBe(HTTP.OK);
      } finally {
        await request.patch(accountUrl, { headers, data: { roleId: original.role.id } });
        await request.patch(accountUrl, { headers, data: { displayName: original.displayName } });
      }

      const roleRows = await rowsOf(startId, ACCOUNT_ROLE_CHANGED);
      expect(roleRows[0]?.changes).toEqual([
        { field: 'role', before: original.role.slug, after: 'admin' },
      ]);
      const nameRows = await rowsOf(startId, ACCOUNT_UPDATED);
      expect(nameRows[0]?.changes).toEqual([
        { field: 'displayName', before: REDACTED, after: REDACTED },
      ]);

      const created = await request.post(apiUrl(API_PATHS.API_TOKENS), {
        headers,
        data: {
          name: `audit changes ${RUN_ID}`,
          scope: { permissions: [{ subject: '*', action: 'read' }] },
        },
      });
      expect(created.status()).toBe(HTTP.CREATED);
      const token = (await created.json()) as { id: string };
      const edited = await request.patch(apiUrl(`${API_PATHS.API_TOKENS}/${token.id}`), {
        headers,
        data: {
          scope: {
            permissions: [
              { subject: TOKEN_SUBJECT, action: 'update' },
              { subject: TOKEN_SUBJECT, action: 'read' },
            ],
          },
        },
      });
      expect(edited.status()).toBe(HTTP.OK);
      await request.post(apiUrl(`${API_PATHS.API_TOKENS}/${token.id}/revoke`), { headers });
      const tokenRows = await rowsOf(startId, API_TOKEN_UPDATED);
      expect(tokenRows[0]?.changes).toEqual([
        {
          field: 'scopes',
          before: ['*:read'],
          after: [`${TOKEN_SUBJECT}:read`, `${TOKEN_SUBJECT}:update`],
        },
      ]);

      const text = JSON.stringify(
        readAuditRowsAfter(startId).filter((row) =>
          [ACCOUNT_ROLE_CHANGED, ACCOUNT_UPDATED, API_TOKEN_UPDATED].includes(row.action),
        ),
      );
      expect(text).not.toContain(original.email);
      expect(text).not.toContain(`E2E renamed ${RUN_ID}`);
      expect(text).not.toContain(original.displayName);
      expect(text).not.toContain(token.id);
    });
  },
);

test.describe.serial(
  'reviewer request rows hold their own request id and an IP hash',
  { tag: ['@cms-api', '@reviewer', '@security-audit'] },
  () => {
    skipWithoutContentTypes(READABLE_SLUG);
    let api: APIRequestContext;
    let startId = 0;
    let reviewerToken: string;

    test.beforeAll(async ({ playwright }) => {
      api = await playwright.request.newContext();
      await setReviewerAccess(api, false);
      await setReviewerAccess(api, true);
      await setReviewerRoleRows(api, READ_ROWS);
      startId = newestAuditRowId();
      const entry = await api.post(apiUrl(API_PATHS.REVIEWER.SESSIONS), {
        data: withHumanCheck({
          visitorRole: E2E_VISITOR_ROLE,
          note: `<p>Request ids ${RUN_ID}</p>`,
        }),
      });
      expect(entry.status()).toBe(HTTP.CREATED);
      reviewerToken = ((await entry.json()) as { accessToken: string }).accessToken;
    });

    test.afterAll(async () => {
      await setReviewerAccess(api, false);
      await setReviewerRoleRows(api, []);
      await api.dispose();
    });

    test('two requests at once each record the id of their own answer', async () => {
      const url = `${apiUrl(API_PATHS.collectionDocuments(READABLE_SLUG))}?pageSize=1`;
      const [first, second] = await Promise.all([
        api.get(url, { headers: bearer(reviewerToken) }),
        api.get(url, { headers: bearer(reviewerToken) }),
      ]);
      const ids = [first, second].map((response) => response.headers()['x-request-id']);
      expect(ids[0]).toBeTruthy();
      expect(ids[1]).toBeTruthy();
      expect(ids[0]).not.toBe(ids[1]);

      await expect
        .poll(
          () =>
            readAuditRowsAfter(startId, REVIEWER_REQUEST).filter((row) =>
              ids.includes(row.requestId ?? ''),
            ).length,
          { timeout: POLL_TIMEOUT_MS },
        )
        .toBe(2);
      for (const row of readAuditRowsAfter(startId, REVIEWER_REQUEST)) {
        expect(row.ip).toBeNull();
        expect(row.ipHash ?? '').toMatch(SHA256_HEX);
      }
    });
  },
);
