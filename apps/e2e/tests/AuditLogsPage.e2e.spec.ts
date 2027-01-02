import {
  expect,
  test,
  type APIRequestContext,
  type APIResponse,
  type Locator,
  type Page,
} from '@playwright/test';

import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import { ADMIN_COPY, API_ENDPOINTS, API_ERROR_CODES, APP_ROUTES } from '../src/Apps.contract';
import {
  E2E_VISITOR_ROLE,
  HTTP,
  MS_PER_SECOND,
  RUN_ID,
  TWO_FACTOR_TEST_TIMEOUT_MS,
} from '../src/E2e.constants';
import { e2eEnv } from '../src/E2e.env';
import { toast } from '../src/Locators.fixture';
import {
  bearer,
  ownerApiToken,
  setReviewerAccess,
  showOwnerAsRole,
  signInAsOwner,
  withHumanCheck,
} from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';
import { freshTotpCode } from '../src/Totp.fixture';

declareSpecSetup({ limited: true });

const copy = ADMIN_COPY.auditLogs;
const security = ADMIN_COPY.security;
const nav = ADMIN_COPY.access.nav;

const LOGIN_ACTION = 'auth.login_succeeded';
const PURGED_ACTION = 'audit_log.purged';
const MS_PER_MINUTE = 60 * MS_PER_SECOND;
/** Length of `YYYY-MM-DDTHH:mm`, the value of a `datetime-local` input. */
const LOCAL_MINUTE_LENGTH = 16;
const LIST_RETRIES = 3;
const LIST_RETRY_NAME = /^retry$/i;
const RATE_WINDOW_WAIT_MS = 20 * MS_PER_SECOND;
const SEEDED_ADMIN_ROLE = 'admin';
const SEEDED_READER_LOGINS = 2;
const RANGE_SETTLE_MS = 1_000;
const REVIEWER_ACTIONS = [
  copy.actions['reviewer.session_created'],
  copy.actions['reviewer.request'],
  copy.actions['reviewer.session_ended'],
  copy.actions['reviewer.idle_end'],
  copy.actions['reviewer.settings_changed'],
];

interface AuditLogPage {
  data: { id: string; createdAt: string; action: string; metadata: unknown }[];
  meta: { total: number; oldestAt: string | null };
}

/** The local `YYYY-MM-DDTHH:mm` of an instant, the way the purge dialog and its inputs write it. */
function localMinuteOf(instant: number): string {
  const date = new Date(instant);
  const shifted = new Date(date.getTime() - date.getTimezoneOffset() * MS_PER_MINUTE);
  return shifted.toISOString().slice(0, LOCAL_MINUTE_LENGTH);
}

const minuteStartOf = (instant: number): number =>
  Math.floor(instant / MS_PER_MINUTE) * MS_PER_MINUTE;

const rangeQuery = (from: string, to: string): string =>
  `?from=${encodeURIComponent(new Date(from).toISOString())}&to=${encodeURIComponent(new Date(to).toISOString())}`;

const actionLabel = (action: string): string => copy.actions[action] ?? action;

const mainMenu = (page: Page): Locator => page.getByRole('navigation', { name: nav.label });
const auditLogsLink = (page: Page): Locator =>
  mainMenu(page).getByRole('link', { name: nav.auditLogs, exact: true });

const tableRows = (page: Page): Locator => page.getByRole('table').locator('tbody tr');
const cellsOf = (page: Page, column: number): Locator =>
  tableRows(page).locator(`:scope > :nth-child(${column})`);
const ACTION_COLUMN = 2;
const ACTOR_COLUMN = 3;
const ORIGIN_COLUMN = 6;
const RESULT_COLUMN = 9;
const rangeText = (page: Page): Locator => page.getByText(/\d+\s*[–-]\s*\d+ of \d+/);

/** The list route allows 30 reads per actor per minute: a refused read shows the retry state, so wait and retry it. */
async function waitForRange(page: Page): Promise<void> {
  const retry = page.getByRole('button', { name: LIST_RETRY_NAME });
  for (let attempt = 0; attempt < LIST_RETRIES; attempt += 1) {
    await expect(rangeText(page).first().or(retry)).toBeVisible();
    if (await rangeText(page).first().isVisible()) return;
    await page.waitForTimeout(RATE_WINDOW_WAIT_MS);
    await retry.click();
  }
}

async function shownTotal(page: Page): Promise<number> {
  await waitForRange(page);
  const text = (await rangeText(page).first().innerText()).trim();
  const match = /of (\d+)$/.exec(text);
  expect(match, `range text "${text}"`).not.toBeNull();
  return Number(match?.[1]);
}

/**
 * The page and its purge run on the owner's session in one browser page: the
 * login limit (5 per email in 15 minutes) leaves no room for one login per
 * test. The purge dialog asks for a second factor, so the block turns TOTP on
 * for the stack owner after the first tests and off again at the end, as
 * `AuditLogs.e2e.spec.ts` does. The purge route allows 5 tries per actor in
 * 10 minutes. This spec sends one real purge try (the valid one); the
 * wrong-code try is answered by a stub and never reaches the API. The runner
 * restarts cms-api after each audit spec, so this file starts with a full
 * allowance.
 */
test.describe.serial(
  'owner: audit log page',
  { tag: ['@cms-admin', '@cms-api', '@security-audit'] },
  () => {
    test.describe.configure({ timeout: TWO_FACTOR_TEST_TIMEOUT_MS });
    let page: Page;
    let request: APIRequestContext;
    let ownerToken: string;
    let secret = '';
    let usedStep: number | undefined;
    let isTotpOn = false;

    const nextCode = async (): Promise<string> => {
      const { code, step } = await freshTotpCode(secret, usedStep);
      usedStep = step;
      return code;
    };

    /** The list route allows 30 reads per actor per minute: a 429 waits out its `Retry-After`. */
    const getLog = async (query: string): Promise<APIResponse> => {
      for (let attempt = 0; attempt < LIST_RETRIES; attempt += 1) {
        const response = await request.get(`${apiUrl(API_PATHS.AUDIT_LOGS)}${query}`, {
          headers: bearer(ownerToken),
        });
        if (response.status() !== HTTP.TOO_MANY_REQUESTS) return response;
        const waitSeconds = Number(response.headers()['retry-after'] ?? 1);
        await page.waitForTimeout(Math.max(waitSeconds, 1) * MS_PER_SECOND);
      }
      return request.get(`${apiUrl(API_PATHS.AUDIT_LOGS)}${query}`, {
        headers: bearer(ownerToken),
      });
    };

    const readLog = async (query = ''): Promise<AuditLogPage> => {
      const response = await getLog(query);
      expect(response.status()).toBe(HTTP.OK);
      return (await response.json()) as AuditLogPage;
    };

    const openPageFromMenu = async (): Promise<void> => {
      await auditLogsLink(page).click();
      await expect(page).toHaveURL(new RegExp(`${APP_ROUTES.AUDIT_LOGS}$`));
      await expect(page.getByRole('heading', { level: 1, name: copy.title })).toBeVisible();
      await expect(tableRows(page).first()).toBeVisible();
    };

    const openPurgeDialog = async (): Promise<Locator> => {
      await page.getByRole('button', { name: copy.purge.button }).click();
      const dialog = page.getByRole('dialog', { name: copy.purge.title });
      await expect(dialog).toBeVisible();
      return dialog;
    };

    test.beforeAll(async ({ browser, playwright }) => {
      request = await playwright.request.newContext();
      ownerToken = await ownerApiToken(request);
      page = await browser.newPage();
      await signInAsOwner(page);
      // A run right after another may still sit in the previous minute's read budget.
      await readLog();
    });

    test.afterAll(async () => {
      // A hook does not take the describe timeout; it waits for a TOTP step.
      test.setTimeout(TWO_FACTOR_TEST_TIMEOUT_MS);
      if (isTotpOn) {
        const disabled = await request.post(apiUrl(API_PATHS.AUTH.TWO_FACTOR_DISABLE), {
          headers: bearer(ownerToken),
          data: { password: e2eEnv.ownerPassword, code: await nextCode() },
        });
        expect(disabled.status()).toBe(HTTP.NO_CONTENT);
      }
      await page.close();
      await request.dispose();
    });

    test('the System settings menu lists the page, newest event first, and a row opens its detail', async () => {
      await expect(mainMenu(page).getByRole('heading', { name: nav.systemSettings })).toBeVisible();
      await openPageFromMenu();

      const stamps = await page
        .getByRole('table')
        .locator('tbody time')
        .evaluateAll((nodes) =>
          nodes.map((node) => Date.parse(node.getAttribute('datetime') ?? '')),
        );
      expect(stamps.length).toBeGreaterThan(0);
      expect(stamps).toEqual([...stamps].sort((a, b) => b - a));
      expect(await shownTotal(page)).toBeGreaterThan(0);

      await page
        .getByRole('button', { name: /^Details of the event at / })
        .first()
        .click();
      const detail = page.getByRole('dialog', { name: copy.detail.title });
      await expect(detail).toBeVisible();
      for (const term of [
        copy.detail.time,
        copy.detail.action,
        copy.detail.actor,
        copy.detail.target,
      ]) {
        await expect(detail.getByText(term, { exact: true })).toBeVisible();
      }
      await expect(detail.getByText(copy.detail.metadata, { exact: true })).toBeVisible();
      await detail.getByRole('button', { name: copy.detail.close }).click();
      await expect(detail).toHaveCount(0);
    });

    test('the action select narrows the table and the total, and Clear filters brings the rows back', async () => {
      await openPageFromMenu();
      const everything = await shownTotal(page);

      await page.getByLabel(copy.filters.action).selectOption({ label: actionLabel(LOGIN_ACTION) });
      await expect(page).toHaveURL(/action=auth\.login_succeeded/);
      await expect(cellsOf(page, ACTION_COLUMN).first()).toHaveText(
        copy.actions[LOGIN_ACTION] ?? '',
      );
      await expect
        .poll(async () =>
          (await cellsOf(page, ACTION_COLUMN).allInnerTexts()).every(
            (label) => label.trim() === copy.actions[LOGIN_ACTION],
          ),
        )
        .toBe(true);
      const narrowed = await shownTotal(page);
      const after = (await readLog(`?action=${LOGIN_ACTION}`)).meta.total;
      expect(narrowed).toBeGreaterThan(0);
      expect(narrowed).toBeLessThanOrEqual(after);
      expect(narrowed).toBeLessThan(everything);

      await page.getByRole('button', { name: copy.filters.clear }).click();
      await expect(page).not.toHaveURL(/action=/);
      await expect(page.getByRole('button', { name: copy.filters.clear })).toHaveCount(0);
      expect(await shownTotal(page)).toBeGreaterThanOrEqual(everything);
    });

    test('the actor type and the reviewer session id narrow the table and stay in the URL (SA-3)', async () => {
      await openPageFromMenu();
      await page
        .getByLabel(copy.filters.actorType)
        .selectOption({ label: copy.actorTypes.account });
      await expect(page).toHaveURL(/actor=account/);
      const accountTotal = (await readLog('?actorType=account')).meta.total;
      await expect.poll(() => shownTotal(page)).toBeLessThanOrEqual(accountTotal);
      await expect(tableRows(page).first()).toBeVisible();

      const sessionInput = page.getByLabel(copy.filters.reviewerSession, { exact: true });
      await sessionInput.fill('no-such-session');
      await sessionInput.press('Enter');
      await expect(page).toHaveURL(/session=no-such-session/);
      await expect(page.getByText(copy.emptyFiltered)).toBeVisible();
      await page.getByRole('button', { name: copy.filters.clear }).click();
      await expect(tableRows(page).first()).toBeVisible();
    });

    test('the Reviewer activity toggle shows only reviewer rows and narrows the total', async ({
      playwright,
    }) => {
      await setReviewerAccess(request, false);
      await setReviewerAccess(request, true);
      const reviewerClient = await playwright.request.newContext();
      try {
        const entry = await reviewerClient.post(apiUrl(API_PATHS.REVIEWER.SESSIONS), {
          data: withHumanCheck({
            visitorRole: E2E_VISITOR_ROLE,
            note: `<p>Audit log page spec ${RUN_ID}</p>`,
          }),
        });
        expect(entry.status()).toBe(HTTP.CREATED);
      } finally {
        await reviewerClient.dispose();
        await setReviewerAccess(request, false);
      }

      await openPageFromMenu();
      const everything = await shownTotal(page);

      const toggle = page.getByRole('switch', { name: copy.filters.reviewerOnly });
      await toggle.click();
      await expect(page).toHaveURL(/reviewer=1/);
      await expect(toggle).toBeChecked();
      await expect(cellsOf(page, ACTION_COLUMN).first()).toBeVisible();
      await expect
        .poll(async () =>
          (await cellsOf(page, ACTION_COLUMN).allInnerTexts()).every((label) =>
            REVIEWER_ACTIONS.includes(label.trim()),
          ),
        )
        .toBe(true);
      const narrowed = await shownTotal(page);
      const after = (await readLog('?reviewerOnly=true')).meta.total;
      expect(narrowed).toBeGreaterThan(0);
      expect(narrowed).toBeLessThanOrEqual(after);
      expect(narrowed).toBeLessThan(everything);

      await toggle.click();
      await expect(toggle).not.toBeChecked();
      await expect(page).not.toHaveURL(/reviewer=/);
    });

    test('the table shows request, origin, browser and result, the filters narrow it and the detail shows the request', async () => {
      const wrong = await request.post(apiUrl(API_PATHS.AUTH.LOGIN), {
        data: withHumanCheck({
          email: e2eEnv.ownerEmail,
          password: `${e2eEnv.ownerPassword}-wrong`,
        }),
      });
      expect(wrong.status()).toBe(HTTP.UNAUTHORIZED);
      const requestId = wrong.headers()['x-request-id'] ?? '';
      expect(requestId).not.toBe('');

      await openPageFromMenu();
      for (const column of [
        copy.columns.origin,
        copy.columns.request,
        copy.columns.browser,
        copy.columns.result,
      ]) {
        await expect(page.getByRole('columnheader', { name: column, exact: true })).toBeVisible();
      }

      const requestField = page.getByLabel(copy.filters.requestId, { exact: true });
      await requestField.fill('bad value!');
      await requestField.press('Enter');
      await expect(page.getByText(copy.filters.requestIdInvalid)).toBeVisible();
      await expect(page).not.toHaveURL(/request=/);
      await requestField.fill(requestId);
      await requestField.press('Enter');
      await expect(page).toHaveURL(new RegExp(`request=${requestId}`));
      await expect(tableRows(page)).toHaveCount(1);
      const row = tableRows(page).first();
      await expect(row).toContainText(copy.actions['auth.login_failed'] ?? '');
      await expect(row).toContainText(copy.origins.api ?? '');
      await expect(row).toContainText(copy.reasons.bad_password ?? '');

      await row.getByRole('button', { name: /^Details of the event at / }).click();
      const detail = page.getByRole('dialog', { name: copy.detail.title });
      await expect(detail).toBeVisible();
      for (const term of [
        copy.detail.requestId,
        copy.detail.origin,
        copy.detail.method,
        copy.detail.result,
        copy.detail.ipHash,
        copy.detail.userAgent,
        copy.detail.changes,
      ]) {
        await expect(detail.getByText(term, { exact: true })).toBeVisible();
      }
      await expect(detail).toContainText(requestId);
      await expect(detail).toContainText(copy.methods.password ?? '');
      await expect(detail).toContainText(copy.reasons.bad_password ?? '');
      await expect(detail).toContainText(copy.detail.noChanges);
      await detail.getByRole('button', { name: copy.detail.close }).click();
      await expect(detail).toHaveCount(0);

      await page.getByRole('button', { name: copy.filters.clear }).click();
      await expect(page).not.toHaveURL(/request=/);

      await page
        .getByRole('combobox', { name: copy.filters.origin, exact: true })
        .selectOption({ label: copy.origins.api ?? '' });
      await expect(page).toHaveURL(/origin=api/);
      await expect
        .poll(async () =>
          (await cellsOf(page, ORIGIN_COLUMN).allInnerTexts()).every(
            (label) => label.trim() === copy.origins.api,
          ),
        )
        .toBe(true);
      await page
        .getByRole('combobox', { name: copy.filters.method, exact: true })
        .selectOption({ label: copy.methods.password ?? '' });
      await expect(page).toHaveURL(/method=password/);
      await page.getByRole('switch', { name: copy.filters.failuresOnly }).click();
      await expect(page).toHaveURL(/failures=1/);
      await expect
        .poll(async () =>
          (await cellsOf(page, RESULT_COLUMN).allInnerTexts()).every(
            (label) => label.trim() !== copy.result.success && label.trim() !== '',
          ),
        )
        .toBe(true);
      await page.getByRole('button', { name: copy.filters.clear }).click();
      await expect(page).not.toHaveURL(/failures=/);
    });

    test('the Sign-ins view counts failures per account and links to that account’s filtered events', async () => {
      const unknown = await request.post(apiUrl(API_PATHS.AUTH.LOGIN), {
        data: withHumanCheck({
          email: `nobody-page-${RUN_ID}@${new URL(e2eEnv.webUrl).hostname}`,
          password: 'a-long-unused-password-for-e2e',
        }),
      });
      expect(unknown.status()).toBe(HTTP.UNAUTHORIZED);

      await openPageFromMenu();
      await page.getByRole('button', { name: copy.views.signIns }).click();
      await expect(page).toHaveURL(/view=sign-ins/);
      await expect(page.getByRole('button', { name: copy.views.signIns })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      const summary = page.getByRole('table', { name: copy.signIns.tableLabel });
      await expect(summary).toBeVisible();
      for (const column of [
        copy.signIns.columns.actor,
        copy.signIns.columns.successes,
        copy.signIns.columns.failures,
        copy.signIns.columns.reasons,
      ]) {
        await expect(
          summary.getByRole('columnheader', { name: column, exact: true }),
        ).toBeVisible();
      }

      const unknownRow = summary
        .locator('tbody tr')
        .filter({ hasText: new RegExp(`^${copy.actor.unknownEmail} \\(`) });
      await expect(unknownRow.first()).toBeVisible();
      await expect(unknownRow.first().getByRole('link')).toHaveCount(0);

      const ownerLink = summary.getByRole('link', { name: /^Open the events of / }).first();
      await expect(ownerLink).toBeVisible();
      await ownerLink.click();
      await expect(page).toHaveURL(/account=/);
      await expect(page).not.toHaveURL(/view=sign-ins/);
      await expect(tableRows(page).first()).toBeVisible();
      await expect
        .poll(async () => (await cellsOf(page, ACTOR_COLUMN).allInnerTexts()).length)
        .toBeGreaterThan(0);
    });

    test('without two-factor the Clean audit logs dialog asks for it and deletes nothing', async () => {
      await openPageFromMenu();
      await shownTotal(page);
      const rowsBefore = await tableRows(page).count();
      const dialog = await openPurgeDialog();
      await expect(dialog.getByText(copy.purge.twoFactorOff)).toBeVisible();
      await expect(dialog.getByRole('link', { name: copy.purge.openSecurity })).toHaveAttribute(
        'href',
        APP_ROUTES.SECURITY_SETTINGS,
      );
      await dialog.getByRole('button', { name: copy.purge.close }).click();
      await expect(dialog).toHaveCount(0);
      await expect(tableRows(page)).toHaveCount(rowsBefore);
    });

    test('the dialog shows the default range and its count; a wrong code shows the error and keeps the table', async () => {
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
      isTotpOn = true;

      await page.reload();
      await openPageFromMenu();
      const rowsBefore = await tableRows(page).count();
      const oldestAt = (await readLog()).meta.oldestAt;
      expect(oldestAt).not.toBeNull();

      const dialog = await openPurgeDialog();
      const from = dialog.getByLabel(copy.purge.from, { exact: true });
      const to = dialog.getByLabel(copy.purge.to, { exact: true });
      await expect(from).toHaveValue(localMinuteOf(Date.parse(oldestAt ?? '')));
      const toValue = await to.inputValue();
      expect(
        Math.abs(Date.parse(toValue) - Date.parse(localMinuteOf(Date.now()))),
      ).toBeLessThanOrEqual(MS_PER_MINUTE);
      const expected = (await readLog(rangeQuery(await from.inputValue(), toValue))).meta.total;
      await expect(dialog.getByText(copy.purge.count(expected), { exact: true })).toBeVisible();
      const submit = dialog.getByRole('button', { name: copy.purge.submit(expected) });
      await expect(submit).toBeVisible();

      await page.route(`**${API_ENDPOINTS.AUDIT_LOGS.PURGE}`, async (route) => {
        await route.fulfill({
          status: HTTP.FORBIDDEN,
          json: { errorCode: API_ERROR_CODES.INVALID_2FA_CODE },
        });
      });
      await dialog.getByLabel(security.fields.totpCode, { exact: false }).fill('000000');
      await dialog.getByLabel(security.fields.currentPassword).fill(e2eEnv.ownerPassword);
      await submit.click();
      await expect(dialog.getByText(security.errors.invalidCode)).toBeVisible();
      await expect(dialog).toBeVisible();
      await page.unroute(`**${API_ENDPOINTS.AUDIT_LOGS.PURGE}`);

      await dialog.getByRole('button', { name: copy.purge.cancel }).click();
      await expect(dialog).toHaveCount(0);
      await expect(tableRows(page)).toHaveCount(rowsBefore);
    });

    test('a valid code deletes the range the spec created, shows the count and leaves a purged row', async () => {
      // Two reader sign-ins, then a wait past the minute: the dialog works in whole minutes.
      const startedAt = Date.now();
      for (let attempt = 0; attempt < SEEDED_READER_LOGINS; attempt += 1) {
        const login = await request.post(apiUrl(API_PATHS.AUTH.LOGIN), {
          data: withHumanCheck({ email: e2eEnv.readerEmail, password: e2eEnv.readerPassword }),
        });
        expect(login.status()).toBe(HTTP.OK);
      }
      const fromMs = minuteStartOf(startedAt);
      const toMs = minuteStartOf(Date.now()) + MS_PER_MINUTE;
      const waitMs = toMs + RANGE_SETTLE_MS - Date.now();
      if (waitMs > 0) await page.waitForTimeout(waitMs);
      const from = localMinuteOf(fromMs);
      const to = localMinuteOf(toMs);
      const inRange = (await readLog(rangeQuery(from, to))).meta.total;
      expect(inRange).toBeGreaterThanOrEqual(SEEDED_READER_LOGINS);

      await page.reload();
      await openPageFromMenu();
      const dialog = await openPurgeDialog();
      await dialog.getByLabel(copy.purge.from, { exact: true }).fill(from);
      await dialog.getByLabel(copy.purge.to, { exact: true }).fill(to);
      await expect(dialog.getByText(copy.purge.count(inRange), { exact: true })).toBeVisible();
      await dialog.getByLabel(security.fields.totpCode, { exact: false }).fill(await nextCode());
      await dialog.getByLabel(security.fields.currentPassword).fill(e2eEnv.ownerPassword);
      await dialog.getByRole('button', { name: copy.purge.submit(inRange) }).click();

      await expect(toast(page, copy.purge.done(inRange))).toBeVisible();
      await expect(dialog).toHaveCount(0);
      expect((await readLog(rangeQuery(from, to))).meta.total).toBe(0);
      const purged = await readLog(`?action=${PURGED_ACTION}`);
      expect(purged.data[0]?.metadata).toMatchObject({ deletedCount: inRange });

      await page
        .getByLabel(copy.filters.action)
        .selectOption({ label: actionLabel(PURGED_ACTION) });
      await expect(cellsOf(page, ACTION_COLUMN).first()).toHaveText(
        copy.actions[PURGED_ACTION] ?? '',
      );
      await page
        .getByRole('button', { name: /^Details of the event at / })
        .first()
        .click();
      const detail = page.getByRole('dialog', { name: copy.detail.title });
      await expect(detail.locator('pre')).toContainText('deletedCount');
      await expect(detail.locator('pre')).toContainText(String(inRange));
    });

    test('an admin has no menu item and the page shows the not-allowed state', async () => {
      await showOwnerAsRole(page, SEEDED_ADMIN_ROLE);
      await page.goto('/');
      await expect(
        mainMenu(page).getByRole('link', { name: nav.accounts, exact: true }),
      ).toBeVisible();
      await expect(auditLogsLink(page)).toHaveCount(0);

      await page.goto(APP_ROUTES.AUDIT_LOGS);
      await expect(page.getByText(copy.forbidden)).toBeVisible();
      await expect(page.getByRole('button', { name: copy.purge.button })).toHaveCount(0);
      await expect(page.getByRole('table')).toHaveCount(0);
      await page.unroute(`**${API_ENDPOINTS.AUTH.ME}`);
    });
  },
);
