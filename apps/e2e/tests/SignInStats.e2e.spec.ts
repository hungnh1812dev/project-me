import { expect, test, type Page } from '@playwright/test';

import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import { ADMIN_COPY } from '../src/Apps.contract';
import { HTTP, RUN_ID } from '../src/E2e.constants';
import {
  bearer,
  enterAsReviewer,
  setReviewerAccess,
  setReviewerRoleRows,
  signInAsOwner,
  withHumanCheck,
} from '../src/Session.fixture';
import { newestAuditRowId, readAuditRowsAfter } from '../src/SmokeDatabase.client';
import { declareSpecSetup } from '../src/SpecSetup.fixture';
import { resetRateLimits } from '../src/SpecState.client';

declareSpecSetup({ limited: true });

const copy = ADMIN_COPY.status.signIns;
const BLOCKED_ACTION = 'auth.sign_in_blocked';
/** Together above the 10 unsuccessful sign-ins in one hour that raise the warning. */
const UNKNOWN_EMAIL_TRIES = 3;
const BLOCKED_TRIES = 8;
/** Blocked sign-ins are stored once a minute. */
const STORED_TIMEOUT_MS = 90_000;
const TEST_TIMEOUT_MS = 150_000;
const PASSWORD = 'not the right password';

const signInSection = (page: Page) => page.getByRole('region', { name: copy.title, exact: true });

/** Collects the bearer token of every call the page makes to `path`. */
function trackCalls(page: Page, path: string): string[] {
  const tokens: string[] = [];
  page.on('request', (request) => {
    if (new URL(request.url()).pathname.endsWith(path)) {
      tokens.push((request.headers()['authorization'] ?? '').replace('Bearer ', ''));
    }
  });
  return tokens;
}

test.describe('sign-in security', { tag: ['@cms-admin', '@cms-api'] }, () => {
  test('warns the owner after many failed and blocked sign-ins', async ({ page, request }) => {
    test.setTimeout(TEST_TIMEOUT_MS);
    const before = newestAuditRowId();
    const login = apiUrl(API_PATHS.AUTH.LOGIN);
    for (let index = 0; index < UNKNOWN_EMAIL_TRIES; index += 1) {
      const email = `nobody-${RUN_ID}-${index}@example.test`;
      const failed = await request.post(login, {
        data: withHumanCheck({ email, password: PASSWORD }),
      });
      expect(failed.status()).toBe(HTTP.UNAUTHORIZED);
    }
    // No human-check token: refused by the human check, later by the rate limit.
    for (let index = 0; index < BLOCKED_TRIES; index += 1) {
      const blocked = await request.post(login, {
        data: { email: `nobody-${RUN_ID}@example.test`, password: PASSWORD },
      });
      expect(blocked.ok()).toBe(false);
    }
    const storedCount = () =>
      readAuditRowsAfter(before, BLOCKED_ACTION).reduce(
        (sum, { metadata }) => sum + Number(metadata?.['count'] ?? 0),
        0,
      );
    await expect.poll(storedCount, { timeout: STORED_TIMEOUT_MS }).toBe(BLOCKED_TRIES);
    const rows = readAuditRowsAfter(before, BLOCKED_ACTION);
    expect(rows.length).toBeLessThan(BLOCKED_TRIES);
    expect(JSON.stringify(rows)).not.toContain(RUN_ID);

    await resetRateLimits();
    await signInAsOwner(page);
    await page.goto('/');
    const section = signInSection(page);
    await expect(section.getByText(copy.alertTitle)).toBeVisible();
    await expect(section.getByText(copy.alerts.many_unsuccessful)).toBeVisible();
    await section.getByRole('button', { name: copy.ranges['7d'] }).click();
    await expect(section.getByText(copy.chart.dayNote)).toBeVisible();
    await section.getByRole('link', { name: copy.openSignIns }).click();
    await expect(page).toHaveURL(/\/audit-logs\?view=sign-ins$/);
  });

  test('a reviewer who may see the other charts gets neither the section nor the numbers', async ({
    page,
    request,
  }) => {
    await setReviewerAccess(request, false);
    await setReviewerRoleRows(request, [{ subject: 'activity_stats', action: 'read' }]);
    const granted = trackCalls(page, API_PATHS.ACTIVITY_STATS);
    const refused = trackCalls(page, API_PATHS.AUDIT_LOGS_SIGN_IN_STATS);
    await enterAsReviewer(page, request);
    await page.goto('/');
    await expect(
      page.getByRole('region', { name: ADMIN_COPY.status.activity.title, exact: true }),
    ).toBeVisible();
    await expect(signInSection(page)).toHaveCount(0);
    await expect.poll(() => granted.length).toBeGreaterThan(0);
    expect(refused).toHaveLength(0);

    const url = apiUrl(`${API_PATHS.AUDIT_LOGS_SIGN_IN_STATS}?range=24h`);
    const direct = await request.get(url, { headers: bearer(granted.at(-1) ?? '') });
    expect(direct.status()).toBe(HTTP.FORBIDDEN);
    expect(await direct.text()).not.toContain('totals');
    expect((await request.get(url)).status()).toBe(HTTP.UNAUTHORIZED);
  });

  test.afterAll(async ({ playwright }) => {
    const api = await playwright.request.newContext();
    await setReviewerAccess(api, false);
    await setReviewerRoleRows(api, []);
    await api.dispose();
  });
});
