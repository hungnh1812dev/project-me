import { expect, test, type APIRequestContext, type APIResponse } from '@playwright/test';

import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import { API_ERROR_CODES } from '../src/Apps.contract';
import { skipWithoutContentTypes } from '../src/ContentTypes.fixture';
import {
  E2E_VISITOR_ROLE,
  HTTP,
  PAGE_CV_B_SLUG,
  REVIEWER_ERROR_CODES,
  REVIEWER_PASS_COOKIE,
  REVIEWER_READABLE_SYSTEM_SUBJECTS,
  RUN_ID,
} from '../src/E2e.constants';
import { e2eEnv } from '../src/E2e.env';
import {
  bearer,
  setReviewerAccess,
  setReviewerRoleRows,
  withHumanCheck,
} from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: true });
skipWithoutContentTypes(PAGE_CV_B_SLUG);

const READ_ROWS = ['*', ...REVIEWER_READABLE_SYSTEM_SUBJECTS].map((subject) => ({
  subject,
  action: 'read',
}));
/** System subjects the reviewer role can never read (RV-6). */
const CLOSED_SYSTEM_SUBJECTS = ['api_tokens', 'audit_logs', 'reviewer_settings'];
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';
const BACKUP_VIEW_KEYS = ['createdAt', 'kind', 'sizeBytes'];
const REVIEWER_PATH = `${new URL(e2eEnv.apiBaseUrl).pathname.replace(/\/$/, '')}${REVIEWER_PASS_COOKIE.PATH_SEGMENT}`;

/** Write routes a reviewer token must never reach: each answers 403 REVIEWER_READ_ONLY before any check. */
const WRITE_ROUTES = [
  { method: 'POST', path: API_PATHS.collectionDocuments(PAGE_CV_B_SLUG) },
  { method: 'PUT', path: API_PATHS.collectionDocument(PAGE_CV_B_SLUG, UNKNOWN_ID) },
  { method: 'DELETE', path: API_PATHS.collectionDocument(PAGE_CV_B_SLUG, UNKNOWN_ID) },
  { method: 'POST', path: API_PATHS.collectionDocumentPublish(PAGE_CV_B_SLUG, UNKNOWN_ID) },
  { method: 'POST', path: API_PATHS.ROLES },
  { method: 'POST', path: API_PATHS.ACCOUNTS },
  { method: 'POST', path: API_PATHS.API_TOKENS },
  { method: 'POST', path: API_PATHS.MEDIA },
  { method: 'PATCH', path: API_PATHS.AUTH.ME },
  { method: 'PUT', path: API_PATHS.REVIEWER.SETTINGS },
] as const;

interface Entry {
  readonly status: number;
  readonly body: { accessToken?: string; readableSubjects?: string[]; errorCode?: string };
  readonly setCookie: string;
  readonly retryAfter: string | undefined;
}

async function readEntry(response: APIResponse): Promise<Entry> {
  return {
    status: response.status(),
    body: (await response.json()) as Entry['body'],
    setCookie: response.headers()['set-cookie'] ?? '',
    retryAfter: response.headers()['retry-after'],
  };
}

/** One entry from a fresh browser-less client, so each entry starts without a pass and takes its own seat. */
async function enterFreshly(newContext: () => Promise<APIRequestContext>): Promise<Entry> {
  const client = await newContext();
  const response = await client.post(apiUrl(API_PATHS.REVIEWER.SESSIONS), {
    data: withHumanCheck({ visitorRole: E2E_VISITOR_ROLE, note: `<p>Api lock ${RUN_ID}</p>` }),
  });
  const entry = await readEntry(response);
  await client.dispose();
  return entry;
}

const passValueOf = (setCookie: string): string => {
  const match = new RegExp(`${REVIEWER_PASS_COOKIE.NAME}=([^;]+)`).exec(setCookie);
  expect(match).not.toBeNull();
  return match?.[1] ?? '';
};

const sortedKeys = (value: unknown): string[] => Object.keys(value as object).sort();

test.describe.configure({ mode: 'serial' });

// One entry feeds every check; the per-address limit test comes last because it takes the two seats of this address.
test.describe('reviewer API lock', { tag: ['@cms-api', '@reviewer'] }, () => {
  let entry: Entry;
  let accessToken: string;
  let pass: string;

  test.beforeAll(async ({ playwright }) => {
    const api = await playwright.request.newContext();
    await setReviewerAccess(api, false);
    await setReviewerAccess(api, true);
    await setReviewerRoleRows(api, READ_ROWS);
    await api.dispose();
    entry = await enterFreshly(() => playwright.request.newContext());
    accessToken = entry.body.accessToken ?? '';
    pass = passValueOf(entry.setCookie);
  });

  test.afterAll(async ({ playwright }) => {
    const api = await playwright.request.newContext();
    await setReviewerAccess(api, false);
    await setReviewerRoleRows(api, []);
    await api.dispose();
  });

  test('the entry answers a token and the readable subjects, and sets the pass cookie on the reviewer path only', () => {
    expect(entry.status).toBe(HTTP.CREATED);
    expect(accessToken).not.toBe('');
    // The `*` row also lists every content type; the system subjects are exactly the granted ones.
    const subjects = entry.body.readableSubjects ?? [];
    expect(subjects).toEqual(expect.arrayContaining([...REVIEWER_READABLE_SYSTEM_SUBJECTS]));
    for (const closed of CLOSED_SYSTEM_SUBJECTS) expect(subjects).not.toContain(closed);
    const attributes = entry.setCookie
      .split(';')
      .map((part) => part.trim())
      .map((part) => part.toLowerCase());
    expect(attributes).toContain('httponly');
    expect(attributes).toContain('secure');
    expect(attributes).toContain('samesite=strict');
    expect(attributes).toContain(`path=${REVIEWER_PATH}`.toLowerCase());
    expect(attributes).toContain(`max-age=${REVIEWER_PASS_COOKIE.MAX_AGE_SECONDS}`);
    expect(attributes.some((part) => part.startsWith('domain='))).toBe(false);
    expect(JSON.stringify(entry.body)).not.toContain(pass);
  });

  test('every write route answers 403 REVIEWER_READ_ONLY', async ({ request }) => {
    for (const route of WRITE_ROUTES) {
      const response = await request.fetch(apiUrl(route.path), {
        method: route.method,
        headers: bearer(accessToken),
        data: {},
      });
      expect(response.status(), `${route.method} ${route.path}`).toBe(HTTP.FORBIDDEN);
      expect(((await response.json()) as { errorCode: string }).errorCode).toBe(
        REVIEWER_ERROR_CODES.READ_ONLY,
      );
    }
  });

  test('a draft read is refused with 400', async ({ request }) => {
    const response = await request.get(
      `${apiUrl(API_PATHS.collectionDocuments(PAGE_CV_B_SLUG))}?status=draft`,
      {
        headers: bearer(accessToken),
      },
    );
    expect(response.status()).toBe(HTTP.BAD_REQUEST);
  });

  test('the account, role and account-list views carry no id, e-mail or secret', async ({
    request,
  }) => {
    const me = await request.get(apiUrl(API_PATHS.AUTH.ME), { headers: bearer(accessToken) });
    expect(me.status()).toBe(HTTP.OK);
    const profile = (await me.json()) as { role: unknown };
    expect(sortedKeys(profile)).toEqual(['displayName', 'role']);
    expect(sortedKeys(profile.role)).toEqual(['name', 'slug']);

    const roles = await request.get(apiUrl(API_PATHS.ROLES), { headers: bearer(accessToken) });
    expect(roles.status()).toBe(HTTP.OK);
    const roleItems = ((await roles.json()) as { data: unknown[] }).data;
    expect(roleItems.length).toBeGreaterThan(0);
    for (const role of roleItems)
      expect(sortedKeys(role)).toEqual(['isSystem', 'name', 'rank', 'slug']);

    const accounts = await request.get(apiUrl(API_PATHS.ACCOUNTS), {
      headers: bearer(accessToken),
    });
    expect(accounts.status()).toBe(HTTP.OK);
    const accountItems = ((await accounts.json()) as { data: unknown[] }).data;
    expect(accountItems.length).toBeGreaterThan(0);
    for (const account of accountItems) {
      expect(sortedKeys(account)).toEqual(['createdAt', 'displayName', 'roleName', 'status']);
    }
  });

  test('the backups view lists kind, date and size only', async ({ request }) => {
    const response = await request.get(apiUrl(API_PATHS.BACKUPS), {
      headers: bearer(accessToken),
    });
    // The dev and smoke stacks have no backup bucket: the route is then closed with its own code.
    if (response.status() === HTTP.NOT_FOUND) {
      expect(((await response.json()) as { errorCode: string }).errorCode).toBe(
        API_ERROR_CODES.BACKUPS_NOT_CONFIGURED,
      );
      return;
    }
    expect(response.status()).toBe(HTTP.OK);
    const listing = (await response.json()) as { data: unknown[]; meta: unknown };
    for (const backup of listing.data) expect(sortedKeys(backup)).toEqual(BACKUP_VIEW_KEYS);
    expect(sortedKeys(listing.meta)).toEqual(['count']);
  });

  test('the pass renews on the reviewer route and is refused on /auth/refresh', async ({
    request,
  }) => {
    const headers = {
      Origin: new URL(e2eEnv.adminUrl).origin,
      Cookie: `${REVIEWER_PASS_COOKIE.NAME}=${pass}`,
    };
    const refused = await request.post(apiUrl(API_PATHS.AUTH.REFRESH), { headers });
    expect(refused.status()).toBe(HTTP.UNAUTHORIZED);
    expect(refused.headers()['set-cookie'] ?? '').not.toContain(REVIEWER_PASS_COOKIE.NAME);

    const renewed = await request.post(apiUrl(API_PATHS.REVIEWER.PASS_TOKEN), { headers });
    expect(renewed.status()).toBe(HTTP.OK);
    expect(((await renewed.json()) as { accessToken: string }).accessToken).not.toBe('');
  });

  test('the third entry from one address answers 429 REVIEWER_IP_LIMITED', async ({
    playwright,
  }) => {
    const second = await enterFreshly(() => playwright.request.newContext());
    expect(second.status).toBe(HTTP.CREATED);

    const third = await enterFreshly(() => playwright.request.newContext());
    expect(third.status).toBe(HTTP.TOO_MANY_REQUESTS);
    expect(third.body.errorCode).toBe(API_ERROR_CODES.REVIEWER_IP_LIMITED);
    expect(Number(third.retryAfter)).toBeGreaterThan(0);
  });
});
