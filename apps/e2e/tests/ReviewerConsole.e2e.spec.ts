import { expect, test, type Page, type Request } from '@playwright/test';

import { API_PATHS } from '../src/Api.endpoints';
import { ADMIN_COPY, APP_ROUTES, contentListPath } from '../src/Apps.contract';
import { skipWithoutContentTypes } from '../src/ContentTypes.fixture';
import {
  E2E_VISITOR_ROLE,
  MEDIA_STORAGE_HOST_PATTERN,
  PAGE_CV_A_SLUG,
  RUN_ID,
} from '../src/E2e.constants';
import {
  clickAfterHumanCheck,
  endReview,
  reviewerMenuTrigger,
  setReviewerAccess,
  setReviewerRoleRows,
  signInAsOwner,
  startReviewerSession,
} from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });
skipWithoutContentTypes(PAGE_CV_A_SLUG);

const reviewerCopy = ADMIN_COPY.reviewer;
const NOTE = `Reviewer console visit ${RUN_ID}`;
const READ_SUBJECTS = ['*', 'media', 'roles', 'accounts', 'backups'];
const READ_ROWS = READ_SUBJECTS.map((subject) => ({ subject, action: 'read' }));
const SAFE_METHODS = ['GET', 'HEAD', 'OPTIONS'];
/** Session routes (pass, refresh) are the only writes a reviewer shell may send. */
const SESSION_PATHS = [API_PATHS.AUTH_PREFIX, API_PATHS.REVIEWER.PREFIX];
const DESKTOP_VIEWPORT = { width: 1280, height: 800 };
const SHORT_VIEWPORTS = [
  { width: 1024, height: 500 },
  { width: 667, height: 300 },
  { width: 360, height: 640 },
];
const UNKNOWN_ROLE_ID = '00000000-0000-4000-8000-000000000000';
const SCREENS = [
  {
    route: contentListPath(PAGE_CV_A_SLUG),
    shows: ADMIN_COPY.content.collection.descriptionReadOnly,
  },
  { route: APP_ROUTES.MEDIA, shows: ADMIN_COPY.media.previewHiddenForReviewers },
  { route: APP_ROUTES.ACCOUNTS, shows: ADMIN_COPY.access.accounts.title },
  { route: APP_ROUTES.ROLES, shows: ADMIN_COPY.access.roles.title },
  { route: APP_ROUTES.BACKUPS, shows: ADMIN_COPY.backups.title },
];
const OWNER_ONLY_ROUTES = [
  APP_ROUTES.REVIEWER_SESSIONS,
  APP_ROUTES.SCHEMA_BUILDER,
  `${APP_ROUTES.ROLES}/${UNKNOWN_ROLE_ID}`,
];

const isForbiddenRequest = (request: Request): boolean => {
  const url = new URL(request.url());
  if (MEDIA_STORAGE_HOST_PATTERN.test(url.hostname)) return true;
  if (url.pathname.endsWith(API_PATHS.PRESENCE_SEGMENT)) return true;
  if (url.searchParams.get('status') === 'draft') return true;
  const isWrite = !SAFE_METHODS.includes(request.method());
  const isQuery = url.pathname.endsWith(API_PATHS.GRAPHQL);
  const isSession = SESSION_PATHS.some((path) => url.pathname.includes(path));
  return isWrite && !isQuery && !isSession;
};

test.describe.configure({ mode: 'serial' });

// One session: a reviewer session starts only once per address in a few minutes, so every step shares it.
test.describe('reviewer console', { tag: ['@cms-admin', '@cms-api', '@reviewer'] }, () => {
  let page: Page;
  const forbiddenRequests: string[] = [];

  test.beforeAll(async ({ browser, playwright }) => {
    const api = await playwright.request.newContext();
    await setReviewerAccess(api, false);
    await setReviewerRoleRows(api, READ_ROWS);
    await api.dispose();
    const context = await browser.newContext({ viewport: DESKTOP_VIEWPORT });
    page = await context.newPage();
  });

  test.afterAll(async ({ playwright }) => {
    const api = await playwright.request.newContext();
    await setReviewerAccess(api, false);
    await setReviewerRoleRows(api, []);
    await api.dispose();
    await page.context().close();
  });

  test('the entry is hidden while access is off and shown while it is on', async ({ request }) => {
    await page.goto('/login');
    await expect(
      page.getByRole('heading', { level: 1, name: ADMIN_COPY.login.title }),
    ).toBeVisible();
    await expect(page.getByRole('button', { name: reviewerCopy.entry.open })).toHaveCount(0);

    await setReviewerAccess(request, true);
    await page.reload();
    await expect(page.getByRole('button', { name: reviewerCopy.entry.open })).toBeVisible();
  });

  test('the entry stays inside the window and uncovered on a short screen', async () => {
    const entry = page.getByRole('button', { name: reviewerCopy.entry.open });
    for (const viewport of SHORT_VIEWPORTS) {
      await page.setViewportSize(viewport);
      await page.goto('/login');
      await expect(entry).toBeVisible();
      const box = await entry.boundingBox();
      expect(box).not.toBeNull();
      if (!box) return;
      expect(box.y).toBeGreaterThanOrEqual(0);
      expect(box.x).toBeGreaterThanOrEqual(0);
      expect(box.y + box.height).toBeLessThanOrEqual(viewport.height);
      expect(box.x + box.width).toBeLessThanOrEqual(viewport.width);
      const isTopmost = await entry.evaluate((element) => {
        const rect = element.getBoundingClientRect();
        const hit = document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2);
        return hit !== null && element.contains(hit);
      });
      expect(isTopmost).toBe(true);
    }
    await page.setViewportSize(DESKTOP_VIEWPORT);
  });

  test('the entry asks for a role before it starts a visit', async () => {
    const { entry } = reviewerCopy;
    await page.goto('/login');
    await page.getByRole('button', { name: entry.open }).click();
    const dialog = page.getByRole('dialog', { name: entry.title });
    await clickAfterHumanCheck(dialog.getByRole('button', { name: entry.submit }));
    await expect(dialog.getByText(entry.validation.visitorRoleRequired)).toBeVisible();
    await dialog.getByRole('button', { name: entry.cancel }).click();
    await expect(dialog).toHaveCount(0);
  });

  test('a visit with a note opens a read-only console that sends no write, presence, draft or storage request', async () => {
    await startReviewerSession(page, NOTE);
    page.on('request', (request) => {
      if (isForbiddenRequest(request))
        forbiddenRequests.push(`${request.method()} ${request.url()}`);
    });

    for (const screen of SCREENS) {
      await page.goto(screen.route);
      await expect(page.getByText(screen.shows, { exact: true }).first()).toBeVisible();
    }
    expect(forbiddenRequests).toEqual([]);
  });

  test('the roles list is read only and every owner-only route sends the reviewer home', async () => {
    await page.goto(APP_ROUTES.ROLES);
    await expect(
      page.getByRole('heading', { level: 1, name: ADMIN_COPY.access.roles.title }),
    ).toBeVisible();
    await expect(page.getByRole('link', { name: /^Open / })).toHaveCount(0);

    for (const route of OWNER_ONLY_ROUTES) {
      await page.goto(route);
      await expect(page).not.toHaveURL(new RegExp(`${route}$`));
      await expect(reviewerMenuTrigger(page)).toBeVisible();
    }
    expect(forbiddenRequests).toEqual([]);
  });

  test('a reload keeps the session, and End review returns to the sign-in page', async () => {
    await page.goto(APP_ROUTES.MEDIA);
    await page.reload();
    await expect(reviewerMenuTrigger(page)).toBeVisible();
    await endReview(page);
  });

  test('the owner log shows the ended visit with its role and note, and switching access off frees the seat', async ({
    request,
  }) => {
    await signInAsOwner(page);
    await page.goto(APP_ROUTES.REVIEWER_SESSIONS);
    const row = page.getByRole('row').filter({ hasText: NOTE });
    await expect(row).toBeVisible();
    await expect(row).toContainText(reviewerCopy.visitorRoles[E2E_VISITOR_ROLE]);
    await expect(row).not.toContainText(reviewerCopy.stillOpen);

    await setReviewerAccess(request, false);
    await page.reload();
    await expect(row).toContainText(reviewerCopy.seat.released);
    await expect(page.getByRole('switch', { name: reviewerCopy.switch.label })).not.toBeChecked();
  });
});
