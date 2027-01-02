import { expect, test, type Locator, type Page } from '@playwright/test';

import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import { ADMIN_COPY, contentEditPath, contentNewPath } from '../src/Apps.contract';
import { contentTypeName, skipWithoutContentTypes } from '../src/ContentTypes.fixture';
import { HTTP, PAGE_CV_B_NAME, PAGE_CV_B_SLUG, RUN_ID } from '../src/E2e.constants';
import { contentSaveButton } from '../src/Locators.fixture';
import { publishCollectionDocument, type RestoreDocument } from '../src/PublishedDocument.fixture';
import { bearer, ownerApiToken, signInAsOwner } from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });
skipWithoutContentTypes(PAGE_CV_B_SLUG, 'page-not-found');

const copy = ADMIN_COPY.content;
const actions = copy.actions;
const states = copy.publishState;

const DESKTOP = { width: 1280, height: 720 };
const MOBILE = { width: 375, height: 800 };
const PIXEL_TOLERANCE = 1;
const MIN_NAME_WIDTH = 24;
const ITEM_COUNT = 30;
const LONG_NAME = `A very long content type display name that cannot fit the header on one line ${RUN_ID} and keeps going`;
const SINGLE_SLUG = 'page-not-found';
const CONTENT_TYPES_PATH = '/content-types';
const MORE_ACTIONS_ATTEMPTS = 6;

const topBar = (page: Page): Locator => page.getByRole('banner').first();
const heading = (page: Page): Locator => page.getByRole('main').getByRole('heading', { level: 1 });
/** The sticky panel header: the box that holds the heading and the actions. */
const panelHeader = (page: Page): Locator => heading(page).locator('xpath=../..');
const button = (scope: Page | Locator, name: string): Locator =>
  scope.getByRole('button', { name, exact: true });
const moreActions = (page: Page): Locator => button(page, actions.moreActions);
const menuItems = (page: Page): Locator =>
  page.getByRole('menu', { name: actions.moreActions }).getByRole('menuitem');

const longDocument = () => ({
  values: { name: `Header ${RUN_ID}`, position: 'qc' },
  components: {
    experiences: Array.from({ length: ITEM_COUNT }, (_, index) => ({
      values: { company: `Company ${index} ${RUN_ID}` },
      components: {},
    })),
  },
});

async function openLongDocument(page: Page, documentId: string): Promise<void> {
  await page.goto(contentEditPath(PAGE_CV_B_SLUG, documentId));
  await expect(heading(page)).toBeVisible();
  await expect(button(page, actions.publish)).toBeVisible();
}

/** Scrolls whatever scrolls the page (the window below md, the shell's content column above) to its end. */
async function scrollToEnd(page: Page): Promise<void> {
  const scrollAndCheck = () =>
    page.evaluate(() => {
      let scroller: Element = document.documentElement;
      for (let node = document.querySelector('main'); node; node = node.parentElement) {
        const { overflowY } = getComputedStyle(node);
        if (
          (overflowY === 'auto' || overflowY === 'scroll') &&
          node.scrollHeight > node.clientHeight
        ) {
          scroller = node;
          break;
        }
      }
      scroller.scrollTop = scroller.scrollHeight;
      window.scrollTo(0, document.documentElement.scrollHeight);
      const remaining = scroller.scrollHeight - scroller.clientHeight - scroller.scrollTop;
      return scroller.scrollTop > 0 && remaining <= 1;
    });
  await expect.poll(scrollAndCheck).toBe(true);
}

async function expectHeaderPinned(page: Page): Promise<void> {
  const viewport = page.viewportSize();
  expect(viewport).not.toBeNull();
  const bar = await topBar(page).boundingBox();
  const header = await panelHeader(page).boundingBox();
  expect(bar).not.toBeNull();
  expect(header).not.toBeNull();
  expect(Math.abs((header?.y ?? 0) - ((bar?.y ?? 0) + (bar?.height ?? 0)))).toBeLessThanOrEqual(
    PIXEL_TOLERANCE,
  );
  expect(header?.y ?? -1).toBeGreaterThanOrEqual(0);
  expect((header?.y ?? 0) + (header?.height ?? 0)).toBeLessThanOrEqual(
    (viewport?.height ?? 0) + PIXEL_TOLERANCE,
  );
}

test.describe.serial(
  'document edit header: sticky panel header',
  { tag: ['@cms-admin', '@content-editing', '@admin-shell'] },
  () => {
    let page: Page;
    let documentId = '';
    let restore: RestoreDocument | null = null;
    let token = '';

    test.beforeAll(async ({ browser, request }) => {
      token = await ownerApiToken(request);
      const created = await publishCollectionDocument(
        request,
        token,
        PAGE_CV_B_SLUG,
        longDocument(),
      );
      documentId = created.documentId;
      restore = created.restore;
      page = await (await browser.newContext()).newPage();
      await signInAsOwner(page);
    });

    test.afterAll(async ({ request }) => {
      await page.context().close();
      if (restore !== null) await restore(request);
    });

    for (const viewport of [
      { label: '1280', size: DESKTOP },
      { label: '375', size: MOBILE },
    ]) {
      test(`the header holds under the top bar at the end of a long document (${viewport.label} px)`, async () => {
        await page.setViewportSize(viewport.size);
        await openLongDocument(page, documentId);
        await scrollToEnd(page);
        await expectHeaderPinned(page);
        await expect(heading(page)).toBeInViewport();
        await expect(contentSaveButton(page)).toBeInViewport();
        await expect(button(page, actions.publish)).toBeInViewport();
        // One action group and one Save: none repeated after the fields.
        await expect(contentSaveButton(page)).toHaveCount(1);
        await expect(page.getByRole('group', { name: actions.group })).toHaveCount(1);
        await expect(panelHeader(page).getByRole('group', { name: actions.group })).toHaveCount(1);
      });
    }

    test('the heading is the display name with the badge after it', async () => {
      await page.setViewportSize(DESKTOP);
      await openLongDocument(page, documentId);
      await expect(heading(page)).toHaveText(PAGE_CV_B_NAME);
      const badge = panelHeader(page).getByText(states.published, { exact: true });
      await expect(badge).toBeVisible();
      const h1Box = await heading(page).boundingBox();
      const badgeBox = await badge.boundingBox();
      expect((badgeBox?.x ?? 0) >= (h1Box?.x ?? 0) + (h1Box?.width ?? 0) - PIXEL_TOLERANCE).toBe(
        true,
      );
    });

    for (const viewport of [
      { label: '1280', size: DESKTOP },
      { label: '375', size: MOBILE },
    ]) {
      test(`a long display name is cut on one line and Save stays visible (${viewport.label} px)`, async () => {
        await page.setViewportSize(viewport.size);
        await page.route(new RegExp(`${CONTENT_TYPES_PATH}/${PAGE_CV_B_SLUG}$`), async (route) => {
          const response = await route.fetch();
          const type = (await response.json()) as Record<string, unknown>;
          await route.fulfill({ response, json: { ...type, displayName: LONG_NAME } });
        });
        await openLongDocument(page, documentId);
        const h1 = heading(page);
        await expect(h1).toHaveText(LONG_NAME);
        const cut = await h1.evaluate((element) => ({
          overflows: element.scrollWidth > element.clientWidth,
          lineHeight: Number.parseFloat(getComputedStyle(element).lineHeight),
          height: element.getBoundingClientRect().height,
        }));
        expect(cut.overflows).toBe(true);
        expect(cut.height).toBeLessThanOrEqual(cut.lineHeight + PIXEL_TOLERANCE);
        await expect(contentSaveButton(page)).toBeInViewport();
        await expect(panelHeader(page).getByText(states.published, { exact: true })).toBeVisible();
        // Name and actions share one row, and the name keeps some room (CE-18).
        const nameBox = await h1.boundingBox();
        const saveBox = await contentSaveButton(page).boundingBox();
        expect(nameBox?.width).toBeGreaterThan(MIN_NAME_WIDTH);
        expect(saveBox?.y).toBeLessThan((nameBox?.y ?? 0) + (nameBox?.height ?? 0));
        await expect(moreActions(page)).toBeInViewport({ ratio: 1 });
        await page.unroute(new RegExp(`${CONTENT_TYPES_PATH}/${PAGE_CV_B_SLUG}$`));
      });
    }

    test('Save is primary, Publish is success, the menu lists Unpublish then Discard changes as destructive', async () => {
      await page.setViewportSize(DESKTOP);
      await openLongDocument(page, documentId);
      await expect(contentSaveButton(page)).toHaveAttribute('data-variant', 'primary');
      await expect(button(page, actions.publish)).toHaveAttribute('data-variant', 'success');
      await moreActions(page).click();
      const items = menuItems(page);
      await expect(items).toHaveCount(2);
      await expect(items.nth(0)).toHaveText(actions.unpublish);
      await expect(items.nth(1)).toHaveText(actions.discard);
      await expect(items.nth(0)).toHaveAttribute('data-variant', 'destructive');
      await expect(items.nth(1)).toHaveAttribute('data-variant', 'destructive');
      await page.keyboard.press('Escape');
      await expect(page.getByRole('menu', { name: actions.moreActions })).toBeHidden();
    });

    test('keyboard only: Tab to More actions, open, arrow to Unpublish, Enter, Esc returns focus', async () => {
      await page.setViewportSize(DESKTOP);
      await openLongDocument(page, documentId);
      await heading(page).focus();
      for (let attempt = 0; attempt < MORE_ACTIONS_ATTEMPTS; attempt += 1) {
        if (await moreActions(page).evaluate((element) => element === document.activeElement))
          break;
        await page.keyboard.press('Tab');
      }
      await expect(moreActions(page)).toBeFocused();
      await page.keyboard.press('Enter');
      const unpublish = page.getByRole('menuitem', { name: actions.unpublish, exact: true });
      await expect(unpublish).toBeVisible();
      for (let attempt = 0; attempt < MORE_ACTIONS_ATTEMPTS; attempt += 1) {
        if (await unpublish.evaluate((element) => element === document.activeElement)) break;
        await page.keyboard.press('ArrowDown');
      }
      await expect(unpublish).toBeFocused();
      await page.keyboard.press('Enter');
      const dialog = page.getByRole('alertdialog').or(page.getByRole('dialog'));
      await expect(dialog.getByText(actions.unpublishDialog.title)).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(moreActions(page)).toBeFocused();
      // Nothing was unpublished.
      await expect(panelHeader(page).getByText(states.published, { exact: true })).toBeVisible();
    });

    test('the create form shows Save alone in the same header', async () => {
      await page.setViewportSize(DESKTOP);
      await page.goto(contentNewPath(PAGE_CV_B_SLUG));
      await expect(heading(page)).toHaveText(PAGE_CV_B_NAME);
      await expect(contentSaveButton(page)).toBeVisible();
      await expect(button(page, actions.publish)).toHaveCount(0);
      await expect(moreActions(page)).toHaveCount(0);
      await expect(panelHeader(page).getByRole('group', { name: actions.group })).toHaveCount(1);
      await expect(panelHeader(page)).toBeInViewport();
    });

    test('a single type shows the same header', async () => {
      await page.setViewportSize(DESKTOP);
      const slug = SINGLE_SLUG;
      const response = await page.request.get(apiUrl(API_PATHS.singleDocument(slug)), {
        headers: bearer(token),
      });
      expect(response.status()).toBe(HTTP.OK);
      await page.goto(`/content/${slug}`);
      await expect(heading(page)).toHaveText(contentTypeName(slug));
      await expect(contentSaveButton(page)).toBeVisible();
      await expect(contentSaveButton(page)).toHaveAttribute('data-variant', 'primary');
      await expect(panelHeader(page).getByRole('group', { name: actions.group })).toHaveCount(1);
      await expect(panelHeader(page)).toBeInViewport();
    });
  },
);
