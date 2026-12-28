import { expect, test, type Locator, type Page } from '@playwright/test';

import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import { ADMIN_COPY, contentNewPath } from '../src/Apps.contract';
import { skipWithoutContentTypes } from '../src/ContentTypes.fixture';
import { PAGE_CV_A_SLUG } from '../src/E2e.constants';
import { INSERT_MEDIA_ITEMS, insertMediaButton } from '../src/RichtextDocument.fixture';
import { signInAsOwner, signInAsOwnerWithRole } from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });
skipWithoutContentTypes(PAGE_CV_A_SLUG);

const richtext = ADMIN_COPY.content.richtext;
const EDITOR_ROLE = 'editor';
const CONTENT_ACTIONS = ['read', 'create', 'update'];
const MEDIA_SUBJECT = 'media';

const contentRows = CONTENT_ACTIONS.map((action) => ({ subject: PAGE_CV_A_SLUG, action }));
const mediaRows = (actions: readonly string[]) =>
  actions.map((action) => ({ subject: MEDIA_SUBJECT, action }));

const { upload, library, external } = INSERT_MEDIA_ITEMS;

async function openMenu(page: Page): Promise<Locator> {
  const toolbar = page.getByRole('toolbar', { name: richtext.toolbar }).first();
  await expect(toolbar).toBeVisible();
  await insertMediaButton(toolbar).click();
  return page.getByRole('menu');
}

const itemNames = (menu: Locator) =>
  menu.getByRole('menuitem').evaluateAll((items) => items.map((item) => item.textContent?.trim()));

test.describe(
  'richtext Insert media menu follows the media rights',
  { tag: ['@cms-admin', '@cms-api', '@content-editing', '@media'] },
  () => {
    test('owner: upload, library and external, in that order', async ({ page }) => {
      await signInAsOwner(page);
      await page.goto(contentNewPath(PAGE_CV_A_SLUG));
      const menu = await openMenu(page);
      expect(await itemNames(menu)).toEqual([upload, library, external]);
    });

    test('media:read only: library and external, and the library is read', async ({ page }) => {
      await signInAsOwnerWithRole(page, EDITOR_ROLE, [...contentRows, ...mediaRows(['read'])]);
      await page.goto(contentNewPath(PAGE_CV_A_SLUG));
      const menu = await openMenu(page);
      expect(await itemNames(menu)).toEqual([library, external]);
    });

    test('media:create only: upload and external, and no media request', async ({ page }) => {
      const mediaRequests: string[] = [];
      page.on('request', (request) => {
        if (request.url().startsWith(apiUrl(API_PATHS.MEDIA))) mediaRequests.push(request.url());
      });
      await signInAsOwnerWithRole(page, EDITOR_ROLE, [...contentRows, ...mediaRows(['create'])]);
      await page.goto(contentNewPath(PAGE_CV_A_SLUG));
      const menu = await openMenu(page);
      expect(await itemNames(menu)).toEqual([upload, external]);
      expect(mediaRequests).toEqual([]);
    });

    test('no media rights: the menu is there with the external item only, and no media request', async ({
      page,
    }) => {
      const mediaRequests: string[] = [];
      page.on('request', (request) => {
        if (request.url().startsWith(apiUrl(API_PATHS.MEDIA))) mediaRequests.push(request.url());
      });
      await signInAsOwnerWithRole(page, EDITOR_ROLE, contentRows);
      await page.goto(contentNewPath(PAGE_CV_A_SLUG));
      const menu = await openMenu(page);
      expect(await itemNames(menu)).toEqual([external]);
      expect(mediaRequests).toEqual([]);
    });

    const galleryCopy = ADMIN_COPY.media.picker.gallery;
    const galleryButton = (page: Page) =>
      page
        .getByRole('toolbar', { name: richtext.toolbar })
        .first()
        .getByRole('button', { name: richtext.gallery.button, exact: true });
    const openNew = async (page: Page) => {
      await page.goto(contentNewPath(PAGE_CV_A_SLUG));
      await expect(page.getByRole('toolbar', { name: richtext.toolbar }).first()).toBeVisible();
    };
    const galleryUpload = (page: Page) =>
      page
        .getByRole('dialog', { name: galleryCopy.title })
        .getByRole('button', { name: galleryCopy.uploadMore });

    test('owner: the gallery dialog offers the upload (RT-5)', async ({ page }) => {
      await signInAsOwner(page);
      await openNew(page);
      await galleryButton(page).click();
      await expect(galleryUpload(page)).toBeVisible();
    });

    test('media:read only: the gallery dialog opens without the upload (RT-5)', async ({
      page,
    }) => {
      await signInAsOwnerWithRole(page, EDITOR_ROLE, [...contentRows, ...mediaRows(['read'])]);
      await openNew(page);
      await galleryButton(page).click();
      await expect(page.getByRole('dialog', { name: galleryCopy.title })).toBeVisible();
      await expect(galleryUpload(page)).toHaveCount(0);
    });

    test('media:create only: no gallery button (RT-5)', async ({ page }) => {
      await signInAsOwnerWithRole(page, EDITOR_ROLE, [...contentRows, ...mediaRows(['create'])]);
      await openNew(page);
      await expect(galleryButton(page)).toHaveCount(0);
    });

    test('no media rights: no gallery button (RT-5)', async ({ page }) => {
      await signInAsOwnerWithRole(page, EDITOR_ROLE, contentRows);
      await openNew(page);
      await expect(galleryButton(page)).toHaveCount(0);
    });

    test('the menu opens by keyboard, arrows move and Esc returns the focus to the button', async ({
      page,
    }) => {
      await signInAsOwner(page);
      await page.goto(contentNewPath(PAGE_CV_A_SLUG));
      const toolbar = page.getByRole('toolbar', { name: richtext.toolbar }).first();
      const trigger = insertMediaButton(toolbar);
      await trigger.focus();
      await page.keyboard.press('Enter');
      const menu = page.getByRole('menu');
      await expect(menu).toBeVisible();
      await page.keyboard.press('ArrowDown');
      await expect(menu.getByRole('menuitem').first()).toBeFocused();
      await page.keyboard.press('ArrowDown');
      await expect(menu.getByRole('menuitem').nth(1)).toBeFocused();
      await page.keyboard.press('Escape');
      await expect(menu).toBeHidden();
      await expect(trigger).toBeFocused();
    });
  },
);
