import { expect, test, type Page } from '@playwright/test';

import { ADMIN_COPY, API_ENDPOINTS, APP_ROUTES } from '../src/Apps.contract';
import { HTTP } from '../src/E2e.constants';
import { signInAsOwner } from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });

const copy = ADMIN_COPY.backups;
const LIST_URL = `**${API_ENDPOINTS.BACKUPS.LIST}`;
const SERVER_ERROR = 500;
const LOADING_DELAY_MS = 1500;
const ERROR_WAIT_MS = 20_000;
const OVERFLOW_TOLERANCE_PX = 1;
const VIEWPORTS = [
  { width: 375, height: 800 },
  { width: 1280, height: 800 },
];
const LISTED = {
  data: [
    {
      key: 'backups/abyss-2026-10-27T03-00-00Z.dump.age',
      kind: 'daily',
      fileName: 'abyss-2026-10-27T03-00-00Z.dump.age',
      createdAt: '2026-10-27T03:00:00.000Z',
      sizeBytes: 1024,
    },
  ],
  meta: { count: 1, totalBytes: 1024, latestAt: '2026-10-27T03:00:00.000Z', isStale: false },
};
const EMPTY = { data: [], meta: { count: 0, totalBytes: 0, latestAt: null, isStale: false } };

const isListFetch = (route: {
  request: () => { method: () => string; resourceType: () => string };
}) =>
  route.request().method() === 'GET' && ['fetch', 'xhr'].includes(route.request().resourceType());

const cardState = (page: Page) =>
  page.evaluate(() => {
    const cards = [...document.querySelectorAll('main [data-slot="card"]')];
    return {
      count: cards.length,
      nested: cards.some((el) => Boolean(el.parentElement?.closest('[data-slot="card"]'))),
      overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
    };
  });

async function expectOneCard(page: Page) {
  const state = await cardState(page);
  expect(state.nested).toBe(false);
  expect(state.count).toBeGreaterThanOrEqual(1);
  expect(state.overflow).toBeLessThanOrEqual(OVERFLOW_TOLERANCE_PX);
}

for (const viewport of VIEWPORTS) {
  test.describe(
    `backups card states at ${viewport.width}px`,
    { tag: ['@cms-admin', '@cms-api', '@backups'] },
    () => {
      test.use({ viewport });

      test('opening the page sends one list request and shows the list in one card; Refresh by keyboard loads again', async ({
        page,
      }) => {
        let listRequests = 0;
        await page.route(LIST_URL, (route) => {
          if (isListFetch(route)) {
            listRequests += 1;
            return route.fulfill({ status: HTTP.OK, json: LISTED });
          }
          return route.fallback();
        });
        await signInAsOwner(page);
        await page.goto(APP_ROUTES.BACKUPS);
        await expect(page.getByRole('table', { name: copy.tableLabel })).toBeVisible();
        expect(listRequests).toBe(1);
        await expectOneCard(page);

        const refresh = page.getByRole('button', { name: copy.check.refresh });
        await refresh.focus();
        await expect(refresh).toBeFocused();
        await page.keyboard.press('Enter');
        await expect.poll(() => listRequests).toBe(2);
        await expectOneCard(page);
      });

      test('loading shows the skeleton; the empty state stays in one card', async ({ page }) => {
        await signInAsOwner(page);

        await page.route(LIST_URL, async (route) => {
          if (!isListFetch(route)) return route.fallback();
          await new Promise((resolve) => setTimeout(resolve, LOADING_DELAY_MS));
          return route.fulfill({ status: HTTP.OK, json: EMPTY });
        });
        await page.goto(APP_ROUTES.BACKUPS);
        await expect(page.getByText(copy.loading)).toBeAttached();
        await expect(page.getByText(copy.empty, { exact: true })).toBeVisible();
        await expectOneCard(page);
        await page.unroute(LIST_URL);
      });

      test('error state stays in one card', async ({ page }) => {
        await signInAsOwner(page);
        await page.route(LIST_URL, (route) =>
          isListFetch(route)
            ? route.fulfill({ status: SERVER_ERROR, json: { errorCode: 'INTERNAL' } })
            : route.fallback(),
        );
        await page.goto(APP_ROUTES.BACKUPS);
        await expect(page.getByText(copy.loadFailed)).toBeVisible({ timeout: ERROR_WAIT_MS });
        await expectOneCard(page);
        await page.unroute(LIST_URL);
      });

      test('not-configured state stays in one card', async ({ page }) => {
        await signInAsOwner(page);
        await page.goto(APP_ROUTES.BACKUPS);
        await expect(page.getByText(copy.notConfigured.title)).toBeVisible();
        await expectOneCard(page);
      });
    },
  );
}
