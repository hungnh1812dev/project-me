import { expect, test, type APIRequestContext } from '@playwright/test';

import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import { HTTP } from '../src/E2e.constants';
import { e2eEnv } from '../src/E2e.env';
import { bearer, ownerApiToken, withHumanCheck } from '../src/Session.fixture';

const LOGIN_ACTION = 'auth.login_succeeded';
const PURGED_ACTION = 'audit_log.purged';
const NO_STORE = 'no-store';
/** A range far before any row the stack wrote, so a purge deletes nothing real. */
const EMPTY_RANGE = { from: '2000-01-01T00:00:00.000Z', to: '2000-01-02T00:00:00.000Z' };
const NO_SECOND_FACTOR = '';

interface AuditLogPage {
  data: { id: string; createdAt: string; action: string; metadata: unknown }[];
  meta: { page: number; pageSize: number; total: number; oldestAt: string | null };
}

const listUrl = (query = ''): string => `${apiUrl(API_PATHS.AUDIT_LOGS)}${query}`;

async function readPage(
  request: APIRequestContext,
  token: string,
  query = '',
): Promise<AuditLogPage> {
  const response = await request.get(listUrl(query), { headers: bearer(token) });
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
    const badDate = await request.get(listUrl('?from=yesterday'), { headers: bearer(ownerToken) });
    expect(badDate.status()).toBe(HTTP.BAD_REQUEST);
  });

  test('purge: an owner without 2FA is refused with 403 AUTH_2FA_NOT_ENABLED and nothing is deleted', async () => {
    const headers = bearer(ownerToken);
    const purgeUrl = apiUrl(API_PATHS.AUDIT_LOGS_PURGE);
    const before = (await readPage(request, ownerToken)).meta.total;

    const refused = await request.post(purgeUrl, {
      headers,
      data: { ...EMPTY_RANGE, password: e2eEnv.ownerPassword, code: NO_SECOND_FACTOR },
    });
    expect(refused.status()).toBe(HTTP.FORBIDDEN);
    expect(((await refused.json()) as { errorCode: string }).errorCode).toBe(
      'AUTH_2FA_NOT_ENABLED',
    );

    const records = await readPage(request, ownerToken, `?action=${PURGED_ACTION}`);
    expect(records.meta.total).toBe(0);
    expect((await readPage(request, ownerToken)).meta.total).toBeGreaterThanOrEqual(before);
  });

  test('purge: a body with no password is a 400', async () => {
    const purgeUrl = apiUrl(API_PATHS.AUDIT_LOGS_PURGE);
    const headers = bearer(ownerToken);
    const noPassword = await request.post(purgeUrl, { headers, data: EMPTY_RANGE });
    expect(noPassword.status()).toBe(HTTP.BAD_REQUEST);
  });
});
