import { expect, test } from '@playwright/test';

import { API_PATHS, apiUrl, BFF_PATHS } from '../src/Api.endpoints';
import { e2eEnv } from '../src/E2e.env';
import { signInOnWebAsReader, submitWebSignIn, withHumanCheck } from '../src/Session.fixture';
import { newestAuditRowId, readAuditRowsAfter } from '../src/SmokeDatabase.client';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: true });

const PROOF_HEADER = 'X-Web-Bff-Proof';
const MADE_UP_PROOF = 'e2e-made-up-proof-that-is-not-the-web-bff-secret';
const SHA256_HEX = /^[0-9a-f]{64}$/;
const WEB_ORIGIN = 'web';
const API_ORIGIN = 'api';
const WEB_VISITOR_AGENT = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AuditWebOrigin-e2e/1.0';

/**
 * ALR-12 and ALR-13 on the full stack: a sign-in through the web BFF is recorded with origin `web`
 * (the BFF proves its calls with the secret both apps got), while a direct call to cms-api with a
 * made-up proof is recorded as `api`. Needs the smoke database to read the new rows.
 */
test.describe('audit request origin', { tag: ['@web', '@cms-api', '@security-audit'] }, () => {
  test.describe.configure({ retries: 0 });
  test.use({ userAgent: WEB_VISITOR_AGENT });

  test('a web sign-in is recorded as web with the visitor agent and a hashed ip; a direct call with a made-up proof is api', async ({
    page,
    request,
  }) => {
    const afterId = newestAuditRowId();
    await page.goto(e2eEnv.webUrl);
    await signInOnWebAsReader(page);

    const webRows = readAuditRowsAfter(afterId).filter((row) => row.origin === WEB_ORIGIN);
    expect(webRows.length, 'rows written by the web sign-in').toBeGreaterThan(0);
    for (const row of webRows) {
      expect(row.ip, row.action).toBeNull();
      expect(row.ipHash, row.action).toMatch(SHA256_HEX);
      expect(row.userAgent, row.action).toBe(WEB_VISITOR_AGENT);
    }
    // The signed-in header proves refresh and session calls of the same visit were accepted.
    const session = await page.request.get(`${e2eEnv.webUrl}${BFF_PATHS.SESSION}`);
    expect(session.status()).toBe(200);
    expect(((await session.json()) as { user: unknown }).user).not.toBeNull();

    const directAfterId = newestAuditRowId();
    const madeUpEmail = `no-such-visitor-${Date.now()}@example.invalid`;
    const direct = await request.post(apiUrl(API_PATHS.AUTH.LOGIN), {
      headers: { [PROOF_HEADER]: MADE_UP_PROOF },
      data: withHumanCheck({ email: madeUpEmail, password: 'not-the-password-1A!' }),
    });
    expect(direct.status()).toBe(401);
    const directRows = readAuditRowsAfter(directAfterId);
    expect(directRows.length).toBeGreaterThan(0);
    for (const row of directRows) expect(row.origin, row.action).toBe(API_ORIGIN);
  });

  test('a failed web sign-in for a made-up email is recorded as web with no raw ip', async ({
    page,
  }) => {
    const afterId = newestAuditRowId();
    await page.goto(e2eEnv.webUrl);
    await submitWebSignIn(page, `nobody-${Date.now()}@example.invalid`, 'not-the-password-1A!');
    const failedRows = () =>
      readAuditRowsAfter(afterId).filter((row) => row.failureReason !== null);
    await expect.poll(() => failedRows().length).toBeGreaterThan(0);
    const failed = failedRows();
    for (const row of failed) {
      expect(row.origin, row.action).toBe(WEB_ORIGIN);
      expect(row.ip, row.action).toBeNull();
      expect(row.ipHash, row.action).toMatch(SHA256_HEX);
    }
  });
});
