import { expect, test, type APIRequestContext } from '@playwright/test';

import { createRoleWithRows, deleteRole } from '../src/Accounts.fixture';
import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import { ADMIN_COPY } from '../src/Apps.contract';
import {
  E2E_VISITOR_ROLE,
  HTTP,
  MS_PER_SECOND,
  REVIEWER_ERROR_CODES,
  RUN_ID,
} from '../src/E2e.constants';
import { e2eEnv } from '../src/E2e.env';
import {
  bearer,
  ownerApiToken,
  setReviewerAccess,
  signInAsOwner,
  withHumanCheck,
} from '../src/Session.fixture';
import { newestAuditRowId, readAuditRowsAfter } from '../src/SmokeDatabase.client';
import { declareSpecSetup } from '../src/SpecSetup.fixture';
import { freshTotpCode } from '../src/Totp.fixture';

declareSpecSetup({ limited: true });

const LOGIN_ACTION = 'auth.login_succeeded';
const PURGED_ACTION = 'audit_log.purged';
const NO_STORE = 'no-store';
/** A range far before any row the stack wrote, so a purge deletes nothing real. */
const EMPTY_RANGE = { from: '2000-01-01T00:00:00.000Z', to: '2000-01-02T00:00:00.000Z' };
const NO_SECOND_FACTOR = '';

const AUDIT_LOGS_SUBJECT = 'audit_logs';
const PERMISSION_INVALID_SUBJECT = 'PERMISSION_INVALID_SUBJECT';
const TOKEN_SCOPE_INVALID = 'TOKEN_SCOPE_INVALID';
const REAUTH_FAILED_ACTION = 'auth.reauth_failed';
const SETUP_REJECTED_ACTION = 'owner.setup_rejected';
const ANONYMOUS_ACTOR = 'anonymous';
/** Actor kinds a row stored with actor type `account` can read as. */
const ACCOUNT_STORED_ACTORS = ['account', 'deleted_account', 'unknown_email', ANONYMOUS_ACTOR];
const UNUSED_SETUP_TOKEN = 'e2e-audit-token-that-is-not-the-setup-token';
const DAY_MS = 86_400_000;
/** The list route allows 30 reads per actor per minute: a 429 waits out its `Retry-After`. */
const LIST_RETRIES = 3;
const TOTP_STEP_TIMEOUT_MS = 90_000;
/** Custom role ranks are 11 to 39; this one is used by this spec only. */
const SPEC_ROLE_RANK = 37;

interface AuditLogPage {
  data: {
    id: string;
    createdAt: string;
    action: string;
    actor: { type: string };
    metadata: unknown;
  }[];
  meta: { page: number; pageSize: number; total: number; oldestAt: string | null };
}

/** A closed setup submit that names a token writes one `owner.setup_rejected` row (no actor). */
async function rejectOwnerSetup(request: APIRequestContext): Promise<void> {
  const response = await request.post(apiUrl(API_PATHS.SETUP.OWNER), {
    data: withHumanCheck({
      email: `setup-audit@${new URL(e2eEnv.webUrl).hostname}`,
      password: 'a-long-unused-password-for-e2e',
      setupToken: UNUSED_SETUP_TOKEN,
    }),
  });
  expect(response.status()).toBe(HTTP.NOT_FOUND);
}

const listUrl = (query = ''): string => `${apiUrl(API_PATHS.AUDIT_LOGS)}${query}`;

async function readPage(
  request: APIRequestContext,
  token: string,
  query = '',
): Promise<AuditLogPage> {
  let response = await request.get(listUrl(query), { headers: bearer(token) });
  for (let attempt = 0; attempt < LIST_RETRIES; attempt += 1) {
    if (response.status() !== HTTP.TOO_MANY_REQUESTS) break;
    const waitSeconds = Number(response.headers()['retry-after'] ?? 1);
    await new Promise((resolve) => setTimeout(resolve, Math.max(waitSeconds, 1) * MS_PER_SECOND));
    response = await request.get(listUrl(query), { headers: bearer(token) });
  }
  expect(response.status()).toBe(HTTP.OK);
  return (await response.json()) as AuditLogPage;
}

test.describe.serial('owner: audit log API', { tag: ['@cms-api', '@security-audit'] }, () => {
  let request: APIRequestContext;
  let ownerToken: string;

  test.beforeAll(async ({ playwright }) => {
    request = await playwright.request.newContext();
    ownerToken = await ownerApiToken(request);
  });

  test.afterAll(async () => {
    await request.dispose();
  });

  test('both routes refuse a request with no session', async () => {
    const read = await request.get(listUrl());
    expect(read.status()).toBe(HTTP.UNAUTHORIZED);
    const purge = await request.post(apiUrl(API_PATHS.AUDIT_LOGS_PURGE), {
      data: { ...EMPTY_RANGE, password: e2eEnv.ownerPassword, code: NO_SECOND_FACTOR },
    });
    expect(purge.status()).toBe(HTTP.UNAUTHORIZED);
  });

  test('a non-owner account gets 403 on both routes', async () => {
    const login = await request.post(apiUrl(API_PATHS.AUTH.LOGIN), {
      data: withHumanCheck({ email: e2eEnv.readerEmail, password: e2eEnv.readerPassword }),
    });
    expect(login.status()).toBe(HTTP.OK);
    const { accessToken } = (await login.json()) as { accessToken: string };
    const read = await request.get(listUrl(), { headers: bearer(accessToken) });
    expect(read.status()).toBe(HTTP.FORBIDDEN);
    const purge = await request.post(apiUrl(API_PATHS.AUDIT_LOGS_PURGE), {
      headers: bearer(accessToken),
      data: { ...EMPTY_RANGE, password: e2eEnv.readerPassword, code: NO_SECOND_FACTOR },
    });
    expect(purge.status()).toBe(HTTP.FORBIDDEN);
  });

  test('the owner reads a page, newest first, never cached, with the owner login in it', async () => {
    const response = await request.get(listUrl(), { headers: bearer(ownerToken) });
    expect(response.status()).toBe(HTTP.OK);
    expect(response.headers()['cache-control']).toContain(NO_STORE);
    const page = (await response.json()) as AuditLogPage;
    expect(page.meta.page).toBe(1);
    expect(page.meta.total).toBeGreaterThan(0);
    expect(page.meta.oldestAt).not.toBeNull();
    const times = page.data.map((row) => Date.parse(row.createdAt));
    expect(times).toEqual([...times].sort((a, b) => b - a));

    const logins = await readPage(request, ownerToken, `?action=${LOGIN_ACTION}`);
    expect(logins.data.length).toBeGreaterThan(0);
    expect(logins.data.every((row) => row.action === LOGIN_ACTION)).toBe(true);
  });

  test('a bad filter is a 400 that does not echo the value', async () => {
    const badAction = 'definitely-not-an-action';
    const response = await request.get(listUrl(`?action=${badAction}`), {
      headers: bearer(ownerToken),
    });
    expect(response.status()).toBe(HTTP.BAD_REQUEST);
    expect(await response.text()).not.toContain(badAction);
    const badDate = await request.get(listUrl('?from=yesterday'), {
      headers: bearer(ownerToken),
    });
    expect(badDate.status()).toBe(HTTP.BAD_REQUEST);
  });

  test('purge: an owner without 2FA is refused with 403 AUTH_2FA_NOT_ENABLED and nothing is deleted', async () => {
    const headers = bearer(ownerToken);
    const purgeUrl = apiUrl(API_PATHS.AUDIT_LOGS_PURGE);
    const before = (await readPage(request, ownerToken)).meta.total;
    const purgedBefore = (await readPage(request, ownerToken, `?action=${PURGED_ACTION}`)).meta
      .total;

    const refused = await request.post(purgeUrl, {
      headers,
      data: { ...EMPTY_RANGE, password: e2eEnv.ownerPassword, code: NO_SECOND_FACTOR },
    });
    expect(refused.status()).toBe(HTTP.FORBIDDEN);
    expect(((await refused.json()) as { errorCode: string }).errorCode).toBe(
      'AUTH_2FA_NOT_ENABLED',
    );

    const records = await readPage(request, ownerToken, `?action=${PURGED_ACTION}`);
    expect(records.meta.total).toBe(purgedBefore);
    expect((await readPage(request, ownerToken)).meta.total).toBeGreaterThanOrEqual(before);
  });

  test('a rejected owner setup reads as the anonymous actor and the account filter keeps it', async () => {
    const afterId = newestAuditRowId();
    await rejectOwnerSetup(request);
    const rows = await readPage(request, ownerToken, `?action=${SETUP_REJECTED_ACTION}`);
    expect(rows.meta.total).toBeGreaterThan(0);
    expect(rows.data.every((row) => row.actor.type === ANONYMOUS_ACTOR)).toBe(true);
    // ALR-6 (SA-11): the reason is in the `failure_reason` column, no longer in the metadata.
    expect(rows.data[0]?.metadata ?? {}).not.toHaveProperty('reason');
    expect(readAuditRowsAfter(afterId, SETUP_REJECTED_ACTION).at(-1)?.failureReason).toBe('closed');

    const accounts = await readPage(request, ownerToken, `?actorType=account&pageSize=100`);
    expect(accounts.data.map((row) => row.id)).toContain(rows.data[0]?.id);
    expect(
      accounts.data.every((row) => ACCOUNT_STORED_ACTORS.includes(row.actor.type)),
      'account filter',
    ).toBe(true);
    for (const other of ['system', 'api_token']) {
      const page = await readPage(request, ownerToken, `?actorType=${other}&pageSize=100`);
      expect(
        page.data.some((row) => row.actor.type === ANONYMOUS_ACTOR),
        other,
      ).toBe(false);
    }
  });

  test('each filter narrows the list and a page is cut by page and pageSize', async () => {
    await rejectOwnerSetup(request);
    const all = await readPage(request, ownerToken);
    const total = all.meta.total;
    const newest = all.data[0]!;
    const narrowed = [
      `?action=${LOGIN_ACTION}`,
      '?actorType=system',
      `?from=${encodeURIComponent(new Date(Date.parse(newest.createdAt) + 1).toISOString())}`,
      `?to=${encodeURIComponent(new Date(Date.parse(all.meta.oldestAt ?? newest.createdAt) + 1).toISOString())}`,
    ];
    for (const query of narrowed) {
      const page = await readPage(request, ownerToken, query);
      expect(page.meta.total, query).toBeLessThan(total);
      expect(page.meta.oldestAt, query).toBe(all.meta.oldestAt);
    }
    const accounts = await readPage(request, ownerToken, '?actorType=account');
    expect(accounts.data.every((row) => ACCOUNT_STORED_ACTORS.includes(row.actor.type))).toBe(true);
    const second = await readPage(request, ownerToken, '?page=2&pageSize=1');
    expect(second.meta).toMatchObject({ page: 2, pageSize: 1, total });
    expect(second.data).toHaveLength(1);
    expect(second.data[0]?.id).toBe(all.data[1]?.id);
  });

  test('a bad actorType, date or pageSize is a 400 that names the parameter, not the value', async () => {
    for (const [name, value] of [
      ['actorType', 'x-spec-value'],
      ['from', 'abc-spec-value'],
      ['pageSize', '101'],
    ] as const) {
      const response = await request.get(listUrl(`?${name}=${value}`), {
        headers: bearer(ownerToken),
      });
      expect(response.status(), name).toBe(HTTP.BAD_REQUEST);
      // requestId is a random UUID that can contain the value by chance: check the rest of the body.
      const body = (await response.text()).replace(/"requestId":"[^"]*"/, '');
      expect(body, name).toContain(`"${name}"`);
      expect(body, name).not.toContain(value);
    }
  });

  test('an admin, a reviewer session and an owner API token get 403 on both routes', async ({
    playwright,
  }) => {
    const adminLogin = await request.post(apiUrl(API_PATHS.AUTH.LOGIN), {
      data: withHumanCheck({ email: e2eEnv.twoFactorEmail, password: e2eEnv.twoFactorPassword }),
    });
    expect(adminLogin.status()).toBe(HTTP.OK);
    const adminToken = ((await adminLogin.json()) as { accessToken: string }).accessToken;

    const created = await request.post(apiUrl(API_PATHS.API_TOKENS), {
      headers: bearer(ownerToken),
      data: {
        name: `audit owner token ${RUN_ID}`,
        scope: { permissions: [{ subject: '*', action: 'read' }] },
      },
    });
    expect(created.status()).toBe(HTTP.CREATED);
    const apiToken = (await created.json()) as { id: string; token: string };

    await setReviewerAccess(request, false);
    await setReviewerAccess(request, true);
    const reviewerClient = await playwright.request.newContext();
    const entry = await reviewerClient.post(apiUrl(API_PATHS.REVIEWER.SESSIONS), {
      data: withHumanCheck({
        visitorRole: E2E_VISITOR_ROLE,
        note: `<p>Audit log spec ${RUN_ID}</p>`,
      }),
    });
    expect(entry.status()).toBe(HTTP.CREATED);
    const reviewerToken = ((await entry.json()) as { accessToken: string }).accessToken;
    await reviewerClient.dispose();

    try {
      for (const [actor, token] of [
        ['admin', adminToken],
        ['api token', apiToken.token],
        ['reviewer', reviewerToken],
      ] as const) {
        const read = await request.get(listUrl(), { headers: bearer(token) });
        // An API token never authenticates on an owner route: 401 here, as on /roles.
        expect(read.status(), `${actor} read`).toBe(
          actor === 'api token' ? HTTP.UNAUTHORIZED : HTTP.FORBIDDEN,
        );
        if (actor === 'reviewer') {
          expect(((await read.json()) as { errorCode: string }).errorCode).toBe(
            REVIEWER_ERROR_CODES.READ_ONLY,
          );
        }
        expect(await read.text(), actor).not.toContain('"data"');
      }
      for (const [actor, token] of [
        ['admin', adminToken],
        ['api token', apiToken.token],
      ] as const) {
        const purge = await request.post(apiUrl(API_PATHS.AUDIT_LOGS_PURGE), {
          headers: bearer(token),
          data: { ...EMPTY_RANGE, password: e2eEnv.ownerPassword, code: NO_SECOND_FACTOR },
        });
        expect(purge.status(), `${actor} purge`).toBe(
          actor === 'api token' ? HTTP.UNAUTHORIZED : HTTP.FORBIDDEN,
        );
      }
      const reviewerPurge = await request.post(apiUrl(API_PATHS.AUDIT_LOGS_PURGE), {
        headers: bearer(reviewerToken),
        data: { ...EMPTY_RANGE, password: e2eEnv.ownerPassword, code: NO_SECOND_FACTOR },
      });
      expect(reviewerPurge.status()).toBe(HTTP.FORBIDDEN);

      const reviewerRows = await readPage(request, ownerToken, '?reviewerOnly=true');
      const everything = await readPage(request, ownerToken);
      expect(reviewerRows.meta.total).toBeGreaterThan(0);
      expect(reviewerRows.meta.total).toBeLessThan(everything.meta.total);
    } finally {
      await setReviewerAccess(request, false);
      const revoked = await request.post(apiUrl(`${API_PATHS.API_TOKENS}/${apiToken.id}/revoke`), {
        headers: bearer(ownerToken),
      });
      expect(revoked.status()).toBeLessThan(HTTP.BAD_REQUEST);
    }
  });

  test('a role or token scope that names audit_logs is a 400 and leaves the role and token as they were', async () => {
    const roleId = await createRoleWithRows(
      request,
      ownerToken,
      { slug: `e2e-audit-${RUN_ID}`, name: `E2E audit ${RUN_ID}`, rank: SPEC_ROLE_RANK },
      [{ subject: '*', action: 'read' }],
    );
    try {
      const saved = await request.put(apiUrl(`${API_PATHS.ROLES}/${roleId}/permissions`), {
        headers: bearer(ownerToken),
        data: { permissions: [{ subject: AUDIT_LOGS_SUBJECT, action: 'read' }] },
      });
      expect(saved.status()).toBe(HTTP.BAD_REQUEST);
      expect(((await saved.json()) as { errorCode: string }).errorCode).toBe(
        PERMISSION_INVALID_SUBJECT,
      );
      const reread = await request.get(apiUrl(`${API_PATHS.ROLES}/${roleId}`), {
        headers: bearer(ownerToken),
      });
      expect(JSON.stringify(await reread.json())).not.toContain(AUDIT_LOGS_SUBJECT);

      const refused = await request.post(apiUrl(API_PATHS.API_TOKENS), {
        headers: bearer(ownerToken),
        data: {
          name: `audit scope ${RUN_ID}`,
          scope: { permissions: [{ subject: AUDIT_LOGS_SUBJECT, action: 'read' }] },
        },
      });
      expect(refused.status()).toBe(HTTP.BAD_REQUEST);
      expect(((await refused.json()) as { errorCode: string }).errorCode).toBe(TOKEN_SCOPE_INVALID);

      const created = await request.post(apiUrl(API_PATHS.API_TOKENS), {
        headers: bearer(ownerToken),
        data: {
          name: `audit scope edit ${RUN_ID}`,
          scope: { permissions: [{ subject: '*', action: 'read' }] },
        },
      });
      expect(created.status()).toBe(HTTP.CREATED);
      const token = (await created.json()) as { id: string };
      const edited = await request.patch(apiUrl(`${API_PATHS.API_TOKENS}/${token.id}`), {
        headers: bearer(ownerToken),
        data: { scope: { permissions: [{ subject: AUDIT_LOGS_SUBJECT, action: 'read' }] } },
      });
      expect(edited.status()).toBe(HTTP.BAD_REQUEST);
      expect(((await edited.json()) as { errorCode: string }).errorCode).toBe(TOKEN_SCOPE_INVALID);
      await request.post(apiUrl(`${API_PATHS.API_TOKENS}/${token.id}/revoke`), {
        headers: bearer(ownerToken),
      });
    } finally {
      await deleteRole(request, ownerToken, roleId);
    }
  });
});

/**
 * The purge asks for the owner's second factor, and the stack owner has none.
 * This block turns TOTP on for the owner, runs the purge cases and turns it off
 * again. The purge route allows 5 tries per actor and 10 per address in 10
 * minutes. This spec sends 5 owner purge tries (the 2FA-off refusal above, a
 * wrong code, a wrong password, one valid purge and one bad range) and stays
 * inside the limit on its own. The runner restarts cms-api after the file, so
 * the next spec starts with a full allowance; a second run of this file on a
 * stack the runner did not restart within 10 minutes gets 429.
 */
test.describe.serial('owner: audit log purge', { tag: ['@cms-api', '@security-audit'] }, () => {
  let request: APIRequestContext;
  let ownerToken: string;
  let secret = '';
  // Each valid code waits for the next 30 s TOTP step: hooks and tests need room.
  test.describe.configure({ timeout: TOTP_STEP_TIMEOUT_MS });
  let usedStep: number | undefined;

  const nextCode = async (): Promise<string> => {
    const { code, step } = await freshTotpCode(secret, usedStep);
    usedStep = step;
    return code;
  };

  const purge = (data: object) =>
    request.post(apiUrl(API_PATHS.AUDIT_LOGS_PURGE), { headers: bearer(ownerToken), data });

  test.beforeAll(async ({ playwright }) => {
    // A hook does not take the describe timeout; it waits for a TOTP step too.
    test.setTimeout(TOTP_STEP_TIMEOUT_MS);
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
    test.setTimeout(TOTP_STEP_TIMEOUT_MS);
    const disabled = await request.post(apiUrl(API_PATHS.AUTH.TWO_FACTOR_DISABLE), {
      headers: bearer(ownerToken),
      data: { password: e2eEnv.ownerPassword, code: await nextCode() },
    });
    expect(disabled.status()).toBe(HTTP.NO_CONTENT);
    await request.dispose();
  });

  test('a wrong code and a wrong password purge nothing, answer alike and each leave one reauth_failed row', async () => {
    const before = (await readPage(request, ownerToken)).meta.total;
    const failedBefore = (await readPage(request, ownerToken, `?action=${REAUTH_FAILED_ACTION}`))
      .meta.total;
    const wrongCode = await purge({
      ...EMPTY_RANGE,
      password: e2eEnv.ownerPassword,
      code: '000000',
    });
    const wrongPassword = await purge({
      ...EMPTY_RANGE,
      password: `${e2eEnv.ownerPassword}-wrong`,
      code: await nextCode(),
    });
    expect(wrongCode.status()).toBe(HTTP.FORBIDDEN);
    expect(wrongPassword.status()).toBe(HTTP.FORBIDDEN);
    expect(((await wrongCode.json()) as { errorCode: string }).errorCode).toBe(
      'AUTH_INVALID_2FA_CODE',
    );
    expect(((await wrongPassword.json()) as { errorCode: string }).errorCode).toBe(
      'AUTH_INVALID_CREDENTIALS',
    );

    const failed = await readPage(request, ownerToken, `?action=${REAUTH_FAILED_ACTION}`);
    expect(failed.meta.total).toBe(failedBefore + 2);
    const serialised = JSON.stringify(failed.data.slice(0, 2));
    expect(serialised).not.toContain(e2eEnv.ownerPassword);
    expect(serialised).not.toContain('000000');
    expect((await readPage(request, ownerToken)).meta.total).toBe(before + 2);
  });

  test('a valid purge deletes only its range and leaves one audit_log.purged row', async () => {
    // Two rows of the range: reader sign-ins the owner can tell apart by time.
    const from = new Date();
    for (let attempt = 0; attempt < 2; attempt += 1) {
      const login = await request.post(apiUrl(API_PATHS.AUTH.LOGIN), {
        data: withHumanCheck({ email: e2eEnv.readerEmail, password: e2eEnv.readerPassword }),
      });
      expect(login.status()).toBe(HTTP.OK);
    }
    const to = new Date();
    const range = `from=${encodeURIComponent(from.toISOString())}&to=${encodeURIComponent(to.toISOString())}`;
    const inRange = (await readPage(request, ownerToken, `?${range}`)).meta.total;
    expect(inRange).toBeGreaterThanOrEqual(2);
    const total = (await readPage(request, ownerToken)).meta.total;
    const purgedBefore = (await readPage(request, ownerToken, `?action=${PURGED_ACTION}`)).meta
      .total;

    const response = await purge({
      from: from.toISOString(),
      to: to.toISOString(),
      password: e2eEnv.ownerPassword,
      code: await nextCode(),
    });
    expect(response.status()).toBe(HTTP.OK);
    expect(response.headers()['cache-control']).toContain(NO_STORE);
    const { deletedCount } = (await response.json()) as { deletedCount: number };
    expect(deletedCount).toBe(inRange);

    expect((await readPage(request, ownerToken)).meta.total).toBe(total - deletedCount + 1);
    const records = await readPage(request, ownerToken, `?action=${PURGED_ACTION}`);
    expect(records.meta.total).toBe(purgedBefore + 1);
    expect(records.data[0]?.metadata).toMatchObject({
      from: from.toISOString(),
      to: to.toISOString(),
      deletedCount,
    });
  });

  test('a range with from after to and to in the future is a 400 naming both fields and deletes nothing', async () => {
    const total = (await readPage(request, ownerToken)).meta.total;
    const now = Date.now();
    const response = await purge({
      from: new Date(now + 2 * DAY_MS).toISOString(),
      to: new Date(now + DAY_MS).toISOString(),
      password: e2eEnv.ownerPassword,
      code: await nextCode(),
    });
    expect(response.status()).toBe(HTTP.BAD_REQUEST);
    const body = await response.text();
    expect(body).toContain('"to"');
    expect(body).toContain('"from"');
    expect((await readPage(request, ownerToken)).meta.total).toBe(total);
  });
});

test.describe(
  'audit log is not a grantable subject in the admin app',
  { tag: ['@cms-admin', '@security-audit'] },
  () => {
    const AUDIT_LABEL = /audit[ _]?logs?/i;

    test('the role matrix and the token scope editor show no audit log row', async ({
      page,
      request,
    }) => {
      const errors: string[] = [];
      page.on('pageerror', (error) => errors.push(error.message));
      page.on('console', (message) => {
        if (message.type() === 'error') errors.push(message.text());
      });
      const ownerToken = await ownerApiToken(request);
      const roles = (await (
        await request.get(apiUrl(API_PATHS.ROLES), { headers: bearer(ownerToken) })
      ).json()) as { data: { id: string; slug: string }[] };
      const editor = roles.data.find((role) => role.slug === 'editor');
      expect(editor).toBeDefined();

      await signInAsOwner(page);
      await page.goto(`/roles/${editor!.id}`);
      await expect(page.getByRole('checkbox').first()).toBeVisible();
      expect(await page.getByRole('checkbox').count()).toBeGreaterThan(0);
      await expect(page.getByRole('main').getByText(AUDIT_LABEL)).toHaveCount(0);
      await expect(page.getByRole('checkbox', { name: AUDIT_LABEL })).toHaveCount(0);

      await page
        .getByRole('navigation', { name: ADMIN_COPY.access.nav.label })
        .getByRole('link', { name: ADMIN_COPY.access.nav.apiTokens })
        .click();
      await page.getByRole('button', { name: ADMIN_COPY.access.apiTokens.create }).click();
      const dialog = page.getByRole('dialog', { name: ADMIN_COPY.access.tokenForm.createTitle });
      await expect(dialog.getByRole('checkbox').first()).toBeVisible();
      await expect(dialog.getByText(AUDIT_LABEL)).toHaveCount(0);
      await expect(dialog.getByRole('checkbox', { name: AUDIT_LABEL })).toHaveCount(0);
      expect(errors.filter((text) => !/401/.test(text))).toEqual([]);
    });
  },
);
