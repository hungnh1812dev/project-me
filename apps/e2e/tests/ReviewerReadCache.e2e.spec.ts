import { expect, test, type Page } from '@playwright/test';

import { API_PATHS } from '../src/Api.endpoints';
import { ADMIN_COPY } from '../src/Apps.contract';
import { E2E_VISITOR_ROLE, RUN_ID } from '../src/E2e.constants';
import { e2eEnv } from '../src/E2e.env';
import {
  clickAfterHumanCheck,
  endReview,
  expectSignedIn,
  reviewerMenuTrigger,
  setReviewerAccess,
  setReviewerRoleRows,
  startReviewerSession,
} from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });

const nav = ADMIN_COPY.access.nav;
const entry = ADMIN_COPY.reviewer.entry;
const NOTE = `Reviewer read cache ${RUN_ID}`;
const READ_ROWS = ['*', 'accounts', 'backups'].map((subject) => ({ subject, action: 'read' }));
// The dev stack has no backup storage, so `GET /backups` fails there and a failed read is never kept; the accounts list reads on every stack.
const ACCOUNTS_SUFFIX = API_PATHS.ACCOUNTS;
const SESSIONS_SUFFIX = API_PATHS.REVIEWER.SESSIONS;
const STATUS_SUFFIX = API_PATHS.REVIEWER.STATUS;
const RETURNS_TO_SIGN_IN = 3;

/** Collects every GET to a path ending in `suffix`; the list grows as the page sends requests. */
function trackReads(page: Page, suffix: string): string[] {
  const urls: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'GET' && new URL(request.url()).pathname.endsWith(suffix))
      urls.push(request.url());
  });
  return urls;
}

function trackConsoleErrors(page: Page): string[] {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  return errors;
}

const mainMenu = (page: Page) => page.getByRole('navigation', { name: nav.label });
const openFromMenu = async (page: Page, name: string): Promise<void> => {
  await mainMenu(page).getByRole('link', { name, exact: true }).click();
};

/** A window focus and a tab switch, the two events that refetch a stale read. */
async function focusWindowAgain(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.dispatchEvent(new Event('blur'));
    window.dispatchEvent(new Event('focus'));
    document.dispatchEvent(new Event('visibilitychange'));
  });
}

test.describe.configure({ mode: 'serial' });

// One reviewer session (a session starts once per address in a few minutes), then the owner in the same tab.
test.describe('reviewer read cache', { tag: ['@cms-admin', '@reviewer'] }, () => {
  let page: Page;
  let consoleErrors: string[];

  test.beforeAll(async ({ browser, playwright }) => {
    const api = await playwright.request.newContext();
    await setReviewerAccess(api, false);
    await setReviewerRoleRows(api, READ_ROWS);
    await setReviewerAccess(api, true);
    await api.dispose();
    page = await (await browser.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
    consoleErrors = trackConsoleErrors(page);
  });

  test.afterAll(async ({ playwright }) => {
    const api = await playwright.request.newContext();
    await setReviewerAccess(api, false);
    await setReviewerRoleRows(api, []);
    await api.dispose();
    await page.context().close();
  });

  test('the sign-in page asks the entry status once, however often the visitor returns', async () => {
    const statusReads = trackReads(page, STATUS_SUFFIX);
    await page.goto('/login');
    await expect(page.getByRole('button', { name: entry.open })).toBeVisible();
    expect(statusReads).toHaveLength(1);

    for (let visit = 0; visit < RETURNS_TO_SIGN_IN; visit += 1) {
      await page.getByRole('link', { name: ADMIN_COPY.login.forgotPassword }).click();
      await page.goBack();
      await expect(page.getByRole('button', { name: entry.open })).toBeVisible();
    }
    await focusWindowAgain(page);
    await page.waitForTimeout(500);
    expect(statusReads).toHaveLength(1);
  });

  test('a refusal as closed hides the entry button at once, with no new status request', async ({
    request,
  }) => {
    const statusReads = trackReads(page, STATUS_SUFFIX);
    await page.goto('/login');
    await expect(page.getByRole('button', { name: entry.open })).toBeVisible();
    expect(statusReads).toHaveLength(1);

    await setReviewerAccess(request, false);
    await page.getByRole('button', { name: entry.open }).click();
    const dialog = page.getByRole('dialog', { name: entry.title });
    await dialog
      .getByRole('combobox', { name: entry.visitorRoleLabel })
      .selectOption(E2E_VISITOR_ROLE);
    await clickAfterHumanCheck(dialog.getByRole('button', { name: entry.submit }));

    await expect(page.getByRole('button', { name: entry.open })).toHaveCount(0);
    expect(statusReads).toHaveLength(1);

    await setReviewerAccess(request, true);
    await page.goto('/login');
    await expect(page.getByRole('button', { name: entry.open })).toBeVisible();
    expect(statusReads).toHaveLength(2);
  });

  test('a reviewer opens a screen again within the length with one request, and focus sends none', async () => {
    await startReviewerSession(page, NOTE);
    await expect(reviewerMenuTrigger(page)).toBeVisible();
    const accountsReads = trackReads(page, ACCOUNTS_SUFFIX);

    const heading = (name: string) => page.getByRole('heading', { level: 1, name });
    await openFromMenu(page, nav.accounts);
    await expect(heading(ADMIN_COPY.access.accounts.title)).toBeVisible();
    await expect.poll(() => accountsReads.length).toBe(1);

    await openFromMenu(page, nav.backups);
    await expect(heading(ADMIN_COPY.backups.title)).toBeVisible();
    await openFromMenu(page, nav.accounts);
    await expect(heading(ADMIN_COPY.access.accounts.title)).toBeVisible();
    await focusWindowAgain(page);
    await page.waitForTimeout(500);
    expect(accountsReads).toHaveLength(1);
    expect(consoleErrors).toEqual([]);
  });

  test('after End review the owner signs in in the same tab and every screen reads fresh', async () => {
    const accountsReads = trackReads(page, ACCOUNTS_SUFFIX);
    const sessionReads = trackReads(page, SESSIONS_SUFFIX);
    const accountsHeading = page.getByRole('heading', {
      level: 1,
      name: ADMIN_COPY.access.accounts.title,
    });

    await endReview(page);
    await page.getByRole('textbox', { name: ADMIN_COPY.login.emailLabel }).fill(e2eEnv.ownerEmail);
    await page.getByLabel(ADMIN_COPY.login.passwordLabel).fill(e2eEnv.ownerPassword);
    await clickAfterHumanCheck(page.getByRole('button', { name: ADMIN_COPY.login.submit }));
    await expectSignedIn(page);

    // The sign-in returns to the screen the reviewer left: it reads again, the reviewer's answer is gone.
    await expect(accountsHeading).toBeVisible();
    await expect.poll(() => accountsReads.length).toBe(1);

    for (let visit = 1; visit <= 2; visit += 1) {
      await openFromMenu(page, nav.reviewer);
      await expect.poll(() => sessionReads.length).toBe(visit);
      await openFromMenu(page, nav.accounts);
      await expect(accountsHeading).toBeVisible();
      await expect.poll(() => accountsReads.length).toBe(visit + 1);
    }
    expect(consoleErrors).toEqual([]);
  });
});
