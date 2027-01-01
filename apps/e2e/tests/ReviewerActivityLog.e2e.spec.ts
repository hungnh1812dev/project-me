import { expect, test, type APIRequestContext } from '@playwright/test';

import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import { skipWithoutContentTypes } from '../src/ContentTypes.fixture';
import { E2E_VISITOR_ROLE, HTTP, REVIEWER_ERROR_CODES, RUN_ID } from '../src/E2e.constants';
import {
  bearer,
  ownerApiToken,
  setReviewerAccess,
  setReviewerRoleRows,
  withHumanCheck,
} from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });
skipWithoutContentTypes('en-vocab');

const REQUEST_ACTION = 'reviewer.request';
const SESSION_CREATED_ACTION = 'reviewer.session_created';
const READABLE_SLUG = 'en-vocab';
const READ_ROWS = [{ subject: READABLE_SLUG, action: 'read' }];
const QUERY_MARKER = `secret-${RUN_ID}`;
const IPV4_LITERAL = /\b\d{1,3}(?:\.\d{1,3}){3}\b/;
const POLL_TIMEOUT_MS = 15_000;
const UNMATCHED_PATTERN = 'unmatched';

interface AuditRow {
  action: string;
  actor: { type: string; displayName?: string; roleName?: string };
  subject: string | null;
  metadata: Record<string, unknown> | null;
}

/** The reviewer session id is the `sub` claim of its access token. */
function sessionIdOf(accessToken: string): string {
  const payload = accessToken.split('.')[1] ?? '';
  const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as { sub: string };
  return claims.sub;
}

async function listRows(
  request: APIRequestContext,
  ownerToken: string,
  query: string,
): Promise<AuditRow[]> {
  const response = await request.get(`${apiUrl(API_PATHS.AUDIT_LOGS)}?${query}`, {
    headers: bearer(ownerToken),
  });
  expect(response.status()).toBe(HTTP.OK);
  return ((await response.json()) as { data: AuditRow[] }).data;
}

test.describe.configure({ mode: 'serial' });

// The recorder writes after the response finishes, so every read of the rows polls.
test.describe(
  'reviewer activity rows',
  { tag: ['@cms-api', '@reviewer', '@security-audit'] },
  () => {
    let ownerToken: string;
    let reviewerToken: string;
    let sessionId: string;
    let api: APIRequestContext;
    const requestRows = async (): Promise<AuditRow[]> =>
      (
        await listRows(
          api,
          ownerToken,
          `reviewerOnly=true&reviewerSessionId=${sessionId}&pageSize=100`,
        )
      ).filter((row) => row.action === REQUEST_ACTION);

    test.beforeAll(async ({ playwright }) => {
      api = await playwright.request.newContext();
      await setReviewerAccess(api, false);
      await setReviewerAccess(api, true);
      await setReviewerRoleRows(api, READ_ROWS);
      ownerToken = await ownerApiToken(api);
      const entry = await api.post(apiUrl(API_PATHS.REVIEWER.SESSIONS), {
        data: withHumanCheck({
          visitorRole: E2E_VISITOR_ROLE,
          note: `<p>Activity log ${RUN_ID}</p>`,
        }),
      });
      expect(entry.status()).toBe(HTTP.CREATED);
      reviewerToken = ((await entry.json()) as { accessToken: string }).accessToken;
      sessionId = sessionIdOf(reviewerToken);
    });

    test.afterAll(async () => {
      await setReviewerAccess(api, false);
      await setReviewerRoleRows(api, []);
      await api.dispose();
    });

    test('an allowed read, a refused query and a refused write each leave one row with the route pattern, status and IP HMAC', async ({
      request,
    }) => {
      const documentsUrl = apiUrl(API_PATHS.collectionDocuments(READABLE_SLUG));
      const read = await request.get(`${documentsUrl}?pageSize=5`, {
        headers: bearer(reviewerToken),
      });
      expect(read.status()).toBe(HTTP.OK);
      const badQuery = await request.get(`${documentsUrl}?x=${QUERY_MARKER}`, {
        headers: bearer(reviewerToken),
      });
      expect(badQuery.status()).toBe(HTTP.BAD_REQUEST);
      const refused = await request.post(apiUrl(API_PATHS.collectionDocuments(READABLE_SLUG)), {
        headers: bearer(reviewerToken),
        data: {},
      });
      expect(refused.status()).toBe(HTTP.FORBIDDEN);
      expect(((await refused.json()) as { errorCode: string }).errorCode).toBe(
        REVIEWER_ERROR_CODES.READ_ONLY,
      );

      await expect
        .poll(async () => (await requestRows()).length, { timeout: POLL_TIMEOUT_MS })
        .toBe(3);
      const rows = await requestRows();
      const pattern = API_PATHS.collectionDocuments(':slug');
      const statusesOf = (method: string): unknown[] =>
        rows.filter((row) => row.metadata?.method === method).map((row) => row.metadata?.status);
      expect(statusesOf('GET').sort()).toEqual([HTTP.OK, HTTP.BAD_REQUEST]);
      for (const row of rows) expect(row.metadata?.routePattern).toBe(pattern);
      const writeRow = rows.find((row) => row.metadata?.method === 'POST');
      expect(writeRow?.metadata).toMatchObject({
        routePattern: pattern,
        status: HTTP.FORBIDDEN,
      });
      for (const row of rows) {
        // The raw `ip` is neither stored nor answered (SA-10, SA-14).
        expect(row).not.toHaveProperty('ip');
        const text = JSON.stringify(row);
        expect(text).not.toMatch(IPV4_LITERAL);
        expect(text).not.toContain(QUERY_MARKER);
        expect(text).not.toContain(READABLE_SLUG + '?');
      }
    });

    test('the session start is listed with the requests of the same session', async ({
      request,
    }) => {
      const rows = await listRows(
        request,
        ownerToken,
        `reviewerOnly=true&reviewerSessionId=${sessionId}&pageSize=100`,
      );
      expect(rows.filter((row) => row.action === SESSION_CREATED_ACTION)).toHaveLength(1);
    });

    test('the owner session and an owner API token leave no reviewer row', async ({ request }) => {
      const before = (await requestRows()).length;
      const owner = await request.get(
        `${apiUrl(API_PATHS.collectionDocuments(READABLE_SLUG))}?pageSize=5`,
        {
          headers: bearer(ownerToken),
        },
      );
      expect(owner.status()).toBe(HTTP.OK);
      const created = await request.post(apiUrl(API_PATHS.API_TOKENS), {
        headers: bearer(ownerToken),
        data: {
          name: `activity log ${RUN_ID}`,
          scope: { permissions: [{ subject: READABLE_SLUG, action: 'read' }] },
        },
      });
      expect(created.status()).toBe(HTTP.CREATED);
      const apiToken = (await created.json()) as { id: string; token: string };
      try {
        const viaToken = await request.get(apiUrl(API_PATHS.collectionDocuments(READABLE_SLUG)), {
          headers: bearer(apiToken.token),
        });
        expect(viaToken.status()).toBe(HTTP.OK);
      } finally {
        const revoked = await request.post(
          `${apiUrl(API_PATHS.API_TOKENS)}/${apiToken.id}/revoke`,
          {
            headers: bearer(ownerToken),
          },
        );
        expect(revoked.status()).toBeLessThan(HTTP.BAD_REQUEST);
      }
      const anonymous = await request.get(apiUrl(API_PATHS.collectionDocuments(READABLE_SLUG)));
      expect([HTTP.OK, HTTP.UNAUTHORIZED]).toContain(anonymous.status());
      const forged = await request.get(apiUrl(API_PATHS.collectionDocuments(READABLE_SLUG)), {
        headers: bearer('forged.token.value'),
      });
      expect([HTTP.OK, HTTP.UNAUTHORIZED]).toContain(forged.status());

      // A grace period for a late write, then the count must not have moved.
      await new Promise((resolve) => setTimeout(resolve, 1500));
      expect((await requestRows()).length).toBe(before);
    });

    test('the rows of a live reviewer name the account and the route subject, refused or not', async ({
      request,
    }) => {
      const unknown = await request.get(apiUrl(`/no-such-route-${RUN_ID}`), {
        headers: bearer(reviewerToken),
      });
      expect(unknown.status()).toBe(HTTP.NOT_FOUND);
      const status = await request.get(apiUrl(API_PATHS.REVIEWER.STATUS), {
        headers: bearer(reviewerToken),
      });
      expect(status.status()).toBe(HTTP.OK);
      const read = await request.get(
        `${apiUrl(API_PATHS.collectionDocuments(READABLE_SLUG))}?pageSize=5`,
        {
          headers: bearer(reviewerToken),
        },
      );
      expect(read.status()).toBe(HTTP.OK);

      const rowsOf = async (pattern: string): Promise<AuditRow[]> =>
        (await requestRows()).filter((row) => row.metadata?.routePattern === pattern);
      await expect
        .poll(async () => (await rowsOf(UNMATCHED_PATTERN)).length, { timeout: POLL_TIMEOUT_MS })
        .toBeGreaterThan(0);
      const documentPattern = API_PATHS.collectionDocuments(':slug');
      await expect
        .poll(async () => (await rowsOf(documentPattern)).length, { timeout: POLL_TIMEOUT_MS })
        .toBeGreaterThan(0);
      // A successful call that reads no document leaves no row (SA-4).
      expect(await rowsOf(API_PATHS.REVIEWER.STATUS)).toEqual([]);
      const unmatched = (await rowsOf(UNMATCHED_PATTERN))[0];
      expect(unmatched?.metadata?.status).toBe(HTTP.NOT_FOUND);
      const documentRows = await rowsOf(documentPattern);
      for (const row of [unmatched, documentRows[0]]) {
        expect(row?.actor.type).toBe('account');
        expect(row?.actor.displayName).toEqual(expect.any(String));
        expect(row?.actor.roleName).toEqual(expect.any(String));
      }
      expect(documentRows.some((row) => row.subject === READABLE_SLUG)).toBe(true);
    });
  },
);
