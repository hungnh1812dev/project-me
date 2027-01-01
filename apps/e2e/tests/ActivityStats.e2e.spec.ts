import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import { ADMIN_COPY } from '../src/Apps.contract';
import { HTTP, RUN_ID } from '../src/E2e.constants';
import {
  bearer,
  endReview,
  enterAsReviewer,
  ownerApiToken,
  setReviewerAccess,
  setReviewerRoleRows,
  signInAsOwner,
} from '../src/Session.fixture';
import { deleteAuditRowsMarked, insertPastAuditRows } from '../src/SmokeDatabase.client';
import { declareSpecSetup, ownData } from '../src/SpecSetup.fixture';
import { resetRateLimits } from '../src/SpecState.client';

declareSpecSetup({ limited: true });

const copy = ADMIN_COPY.status.activity;
const MARKER = `activity-stats-${RUN_ID}`;
const STATS_ROWS = [{ subject: 'activity_stats', action: 'read' }];
const OTHER_ROWS = [{ subject: 'accounts', action: 'read' }];
const STATS_KEYS = ['daily', 'dataFrom', 'days', 'from', 'groups', 'to'];
const DAY_KEYS = ['date', 'reviewerReads', 'reviewerVisits'];
const OLDEST_DAYS_AGO = 9;
const COUNTED = { visits: 2, reads: 3, media: 1 };

interface StatsBody {
  readonly daily: { date: string; reviewerVisits: number; reviewerReads: number }[];
  readonly groups: { group: string; count: number }[];
}

const activitySection = (page: Page) => page.getByRole('region', { name: copy.title, exact: true });

/** Collects the bearer token and the answers of every statistics call the page makes. */
function trackStats(page: Page): { tokens: string[] } {
  const tokens: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.endsWith(API_PATHS.ACTIVITY_STATS)) {
      tokens.push((request.headers()['authorization'] ?? '').replace('Bearer ', ''));
    }
  });
  return { tokens };
}

const readStats = (api: APIRequestContext, token: string) =>
  api.get(apiUrl(API_PATHS.ACTIVITY_STATS), { headers: bearer(token) });

test.describe.configure({ mode: 'serial' });

test.describe('activity statistics', { tag: ['@cms-admin', '@cms-api', '@reviewer'] }, () => {
  test.beforeAll(async ({ playwright }) => {
    insertPastAuditRows(MARKER, [
      { action: 'role.created', daysAgo: OLDEST_DAYS_AGO },
      ...Array.from({ length: COUNTED.visits }, () => ({
        action: 'reviewer.session_created',
        daysAgo: 1,
      })),
      ...Array.from({ length: COUNTED.reads }, () => ({
        action: 'reviewer.request',
        daysAgo: 1,
        status: 200,
      })),
      { action: 'media.deleted', daysAgo: 2 },
      // None of these may move a number.
      { action: 'reviewer.request', daysAgo: 1, status: 403 },
      { action: 'auth.login_failed', daysAgo: 1 },
      { action: 'auth.login_succeeded', daysAgo: 1 },
      { action: 'password.changed', daysAgo: 1 },
      { action: 'account.disabled', daysAgo: 1 },
      { action: 'api_token.created', daysAgo: 1 },
      { action: 'audit_log.purged', daysAgo: 1 },
    ]);
    ownData('spec', () => Promise.resolve(deleteAuditRowsMarked(MARKER)));
    // The rows went in behind the API, so an answer kept from an earlier spec is dropped.
    await resetRateLimits();
    const api = await playwright.request.newContext();
    await setReviewerAccess(api, false);
    await setReviewerRoleRows(api, STATS_ROWS);
    await api.dispose();
  });

  test.afterAll(async ({ playwright }) => {
    const api = await playwright.request.newContext();
    await setReviewerAccess(api, false);
    await setReviewerRoleRows(api, []);
    await api.dispose();
  });

  test('the owner sees the charts, switches the range and reaches the audit log', async ({
    page,
  }) => {
    await signInAsOwner(page);
    await page.goto('/');
    const section = activitySection(page);
    const visits = section.getByRole('region', { name: copy.charts.visits.title });
    await expect(visits.getByText(copy.charts.visits.total(COUNTED.visits))).toBeVisible();
    await expect(
      section
        .getByRole('region', { name: copy.charts.reads.title })
        .getByText(copy.charts.reads.total(COUNTED.reads)),
    ).toBeVisible();

    const slider = visits.getByRole('slider');
    await slider.focus();
    await expect(slider).toHaveAttribute('aria-valuetext', new RegExp(`${COUNTED.visits} visits$`));
    await page.keyboard.press('ArrowLeft');
    await expect(slider).toHaveAttribute('aria-valuetext', /0 visits$/);

    await section.getByRole('button', { name: copy.range(30) }).click();
    await expect(visits.getByRole('listitem')).toHaveCount(OLDEST_DAYS_AGO - 1);
    await section.getByRole('link', { name: copy.openAuditLog }).click();
    await expect(page).toHaveURL(/\/audit-logs$/);
  });

  test('a granted reviewer gets the same answer, no audit log, and loses it with the grant', async ({
    page,
    request,
  }) => {
    const tracked = trackStats(page);
    await enterAsReviewer(page, request);
    await page.goto('/');
    const section = activitySection(page);
    await expect(section.getByText(copy.charts.visits.title)).toBeVisible();
    await expect(section.getByRole('link')).toHaveCount(0);
    const reviewerToken = tracked.tokens.at(-1) ?? '';
    expect(reviewerToken).not.toBe('');

    const forReviewer = await readStats(request, reviewerToken);
    const forOwner = await readStats(request, await ownerApiToken(request));
    expect([forReviewer.status(), forOwner.status()]).toEqual([HTTP.OK, HTTP.OK]);
    const text = await forReviewer.text();
    expect(text).toBe(await forOwner.text());
    expect(text).not.toContain(MARKER);
    expect(forReviewer.headers()['cache-control']).toBe('no-store');
    const body = JSON.parse(text) as StatsBody;
    expect(Object.keys(body).sort()).toEqual(STATS_KEYS);
    for (const day of body.daily) expect(Object.keys(day).sort()).toEqual(DAY_KEYS);
    expect(body.groups).toEqual([
      { group: 'reviewer', count: COUNTED.visits + COUNTED.reads },
      { group: 'media', count: COUNTED.media },
    ]);

    for (const path of [API_PATHS.AUDIT_LOGS, API_PATHS.AUDIT_LOGS_SIGN_INS]) {
      const closed = await request.get(apiUrl(path), { headers: bearer(reviewerToken) });
      expect(closed.status(), path).toBe(HTTP.FORBIDDEN);
    }
    await page.goto('/audit-logs');
    await expect(page.getByRole('table')).toHaveCount(0);
    expect(await page.content()).not.toContain(MARKER);

    await setReviewerRoleRows(request, OTHER_ROWS);
    // The owner's call above left the answer in the cache; the refusal must not depend on it.
    const refused = await readStats(request, reviewerToken);
    expect([HTTP.UNAUTHORIZED, HTTP.FORBIDDEN]).toContain(refused.status());
    expect(await refused.text()).not.toContain('reviewerVisits');
  });

  test('a reviewer without the grant sees no section and the page sends no request', async ({
    page,
    request,
  }) => {
    await setReviewerRoleRows(request, OTHER_ROWS);
    const tracked = trackStats(page);
    await enterAsReviewer(page, request);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: ADMIN_COPY.status.cardTitle })).toBeVisible();
    await expect(activitySection(page)).toHaveCount(0);
    expect(tracked.tokens).toHaveLength(0);
    await endReview(page);
  });

  test('a visitor without a session gets 401', async ({ request }) => {
    const response = await request.get(apiUrl(API_PATHS.ACTIVITY_STATS));
    expect(response.status()).toBe(HTTP.UNAUTHORIZED);
  });
});
