import { expect, test, type APIRequestContext, type APIResponse } from '@playwright/test';

import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import { API_ERROR_CODES } from '../src/Apps.contract';
import { skipWithoutContentTypes } from '../src/ContentTypes.fixture';
import {
  E2E_VISITOR_ROLE,
  HTTP,
  REVIEWER_IDLE_TIMEOUT_SECONDS,
  RUN_ID,
} from '../src/E2e.constants';
import { e2eEnv } from '../src/E2e.env';
import {
  bearer,
  setReviewerAccess,
  setReviewerRoleRows,
  withHumanCheck,
} from '../src/Session.fixture';
import {
  clearReviewerSessions,
  readReviewerSession,
  shiftReviewerSessionActivity,
} from '../src/SmokeDatabase.client';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });
skipWithoutContentTypes('en-vocab');

const READABLE_SLUG = 'en-vocab';
const READ_ROWS = [{ subject: READABLE_SLUG, action: 'read' }];
const SHIFT_INSIDE_IDLE_SECONDS = 120;
const SHIFT_PAST_IDLE_SECONDS = REVIEWER_IDLE_TIMEOUT_SECONDS + 100;
const SWEEP_TIMEOUT_MS = 100_000;
const SWEEP_TIMEOUT_MARGIN_MS = 20_000;
const SWEEP_POLL_MS = 3_000;
const SECOND_TOLERANCE = 1;

interface Entry {
  readonly token: string;
  readonly sessionId: string;
}

function sessionIdOf(accessToken: string): string {
  const payload = accessToken.split('.')[1] ?? '';
  return (JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { sub: string }).sub;
}

async function enter(request: APIRequestContext): Promise<Entry> {
  const response = await request.post(apiUrl(API_PATHS.REVIEWER.SESSIONS), {
    data: withHumanCheck({ visitorRole: E2E_VISITOR_ROLE, note: `<p>Idle rules ${RUN_ID}</p>` }),
  });
  expect(response.status()).toBe(HTTP.CREATED);
  const body = (await response.json()) as { accessToken: string };
  return { token: body.accessToken, sessionId: sessionIdOf(body.accessToken) };
}

async function errorCodeOf(response: APIResponse): Promise<string | undefined> {
  return ((await response.json()) as { errorCode?: string }).errorCode;
}

const guardedGet = (api: APIRequestContext, token: string): Promise<APIResponse> =>
  api.get(`${apiUrl(API_PATHS.collectionDocuments(READABLE_SLUG))}?pageSize=1`, {
    headers: bearer(token),
  });

test.describe.configure({ mode: 'serial' });

// What counts as activity and what is not an idle end (RV-16, D32); stored time is shifted, no real wait except the job sweep.
test.describe('reviewer idle rules', { tag: ['@cms-api', '@reviewer'] }, () => {
  let api: APIRequestContext;
  const passOrigin = { Origin: new URL(e2eEnv.adminUrl).origin };

  // Seats (2 per IP) are held by earlier sessions; each test starts from an empty table.
  test.beforeEach(() => clearReviewerSessions());

  test.beforeAll(async ({ playwright }) => {
    api = await playwright.request.newContext();
    await setReviewerAccess(api, false);
    await setReviewerAccess(api, true);
    await setReviewerRoleRows(api, READ_ROWS);
  });

  test.afterAll(async () => {
    await setReviewerAccess(api, false);
    await setReviewerRoleRows(api, []);
    await api.dispose();
  });

  test('only a guarded call moves last activity; the status route and a pass renewal do not', async () => {
    const entry = await enter(api);
    shiftReviewerSessionActivity(entry.sessionId, SHIFT_INSIDE_IDLE_SECONDS);
    const before = readReviewerSession(entry.sessionId).lastActiveAt;

    expect(
      (await api.get(apiUrl(API_PATHS.REVIEWER.STATUS), { headers: bearer(entry.token) })).status(),
    ).toBe(HTTP.OK);
    expect(
      (
        await api.get(apiUrl(API_PATHS.REVIEWER.UNKNOWN_ROUTE), { headers: bearer(entry.token) })
      ).status(),
    ).toBe(HTTP.NOT_FOUND);
    const renewal = await api.post(apiUrl(API_PATHS.REVIEWER.PASS_TOKEN), { headers: passOrigin });
    expect(renewal.status()).toBeLessThan(HTTP.BAD_REQUEST);
    expect(readReviewerSession(entry.sessionId).lastActiveAt).toBe(before);

    expect((await guardedGet(api, entry.token)).status()).toBe(HTTP.OK);
    expect(readReviewerSession(entry.sessionId).lastActiveAt).toBeGreaterThan(before);
  });

  test('a replaced session and End review leave no idle end', async ({ playwright }) => {
    const browser = await playwright.request.newContext();
    const first = await enter(browser);
    const second = await enter(browser);
    const replaced = await guardedGet(browser, first.token);
    expect(replaced.status()).toBe(HTTP.UNAUTHORIZED);
    expect(await errorCodeOf(replaced)).not.toBe(API_ERROR_CODES.REVIEWER_SESSION_IDLE);

    const end = await browser.delete(apiUrl(API_PATHS.REVIEWER.PASS), { headers: passOrigin });
    expect(end.status()).toBeLessThan(HTTP.BAD_REQUEST);
    await browser.dispose();

    for (const id of [first.sessionId, second.sessionId]) {
      const row = readReviewerSession(id);
      expect(row.endReason).toBeNull();
      expect(row.idleEndRows).toBe(0);
    }
  });

  test('the job ends an idle session at its idle moment, once', async ({ playwright }) => {
    test.setTimeout(SWEEP_TIMEOUT_MS + SWEEP_TIMEOUT_MARGIN_MS);
    const fresh = await playwright.request.newContext();
    const entry = await enter(fresh);
    shiftReviewerSessionActivity(entry.sessionId, SHIFT_PAST_IDLE_SECONDS);

    await expect
      .poll(() => readReviewerSession(entry.sessionId).endReason, {
        timeout: SWEEP_TIMEOUT_MS,
        intervals: [SWEEP_POLL_MS],
      })
      .toBe('idle');
    const row = readReviewerSession(entry.sessionId);
    const idleMoment = row.lastActiveAt + REVIEWER_IDLE_TIMEOUT_SECONDS;
    expect(Math.abs((row.endedAt ?? 0) - idleMoment)).toBeLessThan(SECOND_TOLERANCE);
    // The seat frees at `endedAt` by rule (`seatReleaseAtOf`); the column stays empty until the toggle goes off.
    expect(row.seatReleasedAt).toBeNull();
    expect(row.idleEndRows).toBe(1);
    expect(row.idleEndedBy).toBe('job');
    expect((await guardedGet(fresh, entry.token)).status()).toBe(HTTP.UNAUTHORIZED);
    expect(readReviewerSession(entry.sessionId).idleEndRows).toBe(1);
    await fresh.dispose();
  });
});
