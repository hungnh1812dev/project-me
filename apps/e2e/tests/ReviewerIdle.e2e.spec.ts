import { expect, test, type APIRequestContext, type APIResponse } from '@playwright/test';

import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import { API_ERROR_CODES } from '../src/Apps.contract';
import { skipWithoutContentTypes } from '../src/ContentTypes.fixture';
import {
  E2E_VISITOR_ROLE,
  HTTP,
  REVIEWER_IDLE_TIMEOUT_SECONDS,
  REVIEWER_PASS_COOKIE,
  RUN_ID,
} from '../src/E2e.constants';
import { e2eEnv } from '../src/E2e.env';
import {
  bearer,
  ownerApiToken,
  setReviewerAccess,
  setReviewerRoleRows,
  withHumanCheck,
} from '../src/Session.fixture';
import { shiftReviewerSessionActivity } from '../src/SmokeDatabase.client';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });
skipWithoutContentTypes('en-vocab');

const IDLE_ACTION = 'reviewer.idle_end';
const READABLE_SLUG = 'en-vocab';
const READ_ROWS = [{ subject: READABLE_SLUG, action: 'read' }];
const IDLE_SHIFT_SECONDS = REVIEWER_IDLE_TIMEOUT_SECONDS + 60;
const POLL_TIMEOUT_MS = 15_000;
const SETTLE_MS = 2_000;

interface Entry {
  readonly token: string;
  readonly sessionId: string;
  readonly pass: string;
  readonly idleTimeoutSeconds: unknown;
}

interface AuditRow {
  action: string;
  metadata: Record<string, unknown> | null;
}

/** The reviewer session id is the `sub` claim of its access token. */
function sessionIdOf(accessToken: string): string {
  const payload = accessToken.split('.')[1] ?? '';
  return (JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { sub: string }).sub;
}

async function enter(request: APIRequestContext): Promise<{ status: number; entry?: Entry }> {
  const response = await request.post(apiUrl(API_PATHS.REVIEWER.SESSIONS), {
    data: withHumanCheck({ visitorRole: E2E_VISITOR_ROLE, note: `<p>Idle end ${RUN_ID}</p>` }),
  });
  if (response.status() !== HTTP.CREATED) return { status: response.status() };
  const body = (await response.json()) as { accessToken: string; idleTimeoutSeconds: unknown };
  const cookie = new RegExp(`${REVIEWER_PASS_COOKIE.NAME}=([^;]+)`).exec(
    response.headers()['set-cookie'] ?? '',
  );
  return {
    status: response.status(),
    entry: {
      token: body.accessToken,
      sessionId: sessionIdOf(body.accessToken),
      pass: cookie?.[1] ?? '',
      idleTimeoutSeconds: body.idleTimeoutSeconds,
    },
  };
}

async function errorCodeOf(response: APIResponse): Promise<string | undefined> {
  return ((await response.json()) as { errorCode?: string }).errorCode;
}

test.describe.configure({ mode: 'serial' });

// One session sits idle (a shifted `last_active_at`, no 5-minute wait); every call after it is refused.
test.describe('reviewer idle end', { tag: ['@cms-api', '@reviewer', '@security-audit'] }, () => {
  let api: APIRequestContext;
  let ownerToken: string;
  let entry: Entry;
  const guardedGet = (token: string): Promise<APIResponse> =>
    api.get(`${apiUrl(API_PATHS.collectionDocuments(READABLE_SLUG))}?pageSize=1`, {
      headers: bearer(token),
    });
  const idleRows = async (sessionId: string): Promise<AuditRow[]> => {
    const response = await api.get(
      `${apiUrl(API_PATHS.AUDIT_LOGS)}?reviewerOnly=true&reviewerSessionId=${sessionId}&pageSize=100`,
      { headers: bearer(ownerToken) },
    );
    expect(response.status()).toBe(HTTP.OK);
    return ((await response.json()) as { data: AuditRow[] }).data.filter(
      (row) => row.action === IDLE_ACTION,
    );
  };

  test.beforeAll(async ({ playwright }) => {
    api = await playwright.request.newContext();
    await setReviewerAccess(api, false);
    await setReviewerAccess(api, true);
    await setReviewerRoleRows(api, READ_ROWS);
    ownerToken = await ownerApiToken(api);
  });

  test.afterAll(async () => {
    await setReviewerAccess(api, false);
    await setReviewerRoleRows(api, []);
    await api.dispose();
  });

  test('the entry carries the idle length and a live token reads', async () => {
    const created = await enter(api);
    expect(created.status).toBe(HTTP.CREATED);
    entry = created.entry!;
    expect(entry.idleTimeoutSeconds).toBe(REVIEWER_IDLE_TIMEOUT_SECONDS);
    expect((await guardedGet(entry.token)).status()).toBe(HTTP.OK);
    expect(await idleRows(entry.sessionId)).toHaveLength(0);
  });

  test('an idle session is refused on a guarded route and on the pass renewal, with the cookie cleared', async () => {
    shiftReviewerSessionActivity(entry.sessionId, IDLE_SHIFT_SECONDS);

    const refused = await guardedGet(entry.token);
    expect(refused.status()).toBe(HTTP.UNAUTHORIZED);
    expect(await errorCodeOf(refused)).toBe(API_ERROR_CODES.REVIEWER_SESSION_IDLE);

    const renewal = await api.post(apiUrl(API_PATHS.REVIEWER.PASS_TOKEN), {
      headers: {
        Origin: new URL(e2eEnv.adminUrl).origin,
        Cookie: `${REVIEWER_PASS_COOKIE.NAME}=${entry.pass}`,
      },
    });
    expect(renewal.status()).toBe(HTTP.UNAUTHORIZED);
    expect(await errorCodeOf(renewal)).toBe(API_ERROR_CODES.REVIEWER_SESSION_IDLE);
    expect(renewal.headers()['set-cookie'] ?? '').toContain(`${REVIEWER_PASS_COOKIE.NAME}=;`);
  });

  test('the idle end leaves one audit row, however many calls find it', async () => {
    await expect
      .poll(async () => (await idleRows(entry.sessionId)).length, { timeout: POLL_TIMEOUT_MS })
      .toBe(1);
    expect((await guardedGet(entry.token)).status()).toBe(HTTP.UNAUTHORIZED);
    await new Promise((resolve) => setTimeout(resolve, SETTLE_MS));

    const rows = await idleRows(entry.sessionId);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.metadata).toMatchObject({
      idleTimeoutSeconds: REVIEWER_IDLE_TIMEOUT_SECONDS,
    });
    expect(rows[0]?.metadata).toHaveProperty('endedBy');
  });

  test('a new entry is admitted after the idle end', async ({ playwright }) => {
    const fresh = await playwright.request.newContext();
    const created = await enter(fresh);
    await fresh.dispose();
    expect(created.status).toBe(HTTP.CREATED);
    expect(created.entry?.idleTimeoutSeconds).toBe(REVIEWER_IDLE_TIMEOUT_SECONDS);
    expect((await guardedGet(created.entry!.token)).status()).toBe(HTTP.OK);
  });
});
