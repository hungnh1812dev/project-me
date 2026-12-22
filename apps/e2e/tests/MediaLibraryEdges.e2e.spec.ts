import { expect, test, type BrowserContext, type Locator, type Page } from '@playwright/test';

import {
  createRoleWithRows,
  deleteRoleAndRetireAccounts,
  inviteAccount,
} from '../src/Accounts.fixture';
import { ADMIN_COPY, MEDIA_DEFAULT_PAGE_SIZE } from '../src/Apps.contract';
import { HTTP, RUN_ID } from '../src/E2e.constants';
import { e2eEnv } from '../src/E2e.env';
import { toast } from '../src/Locators.fixture';
import { pngOf } from '../src/Png.fixture';
import { ownerApiToken, signInAs } from '../src/Session.fixture';
import { insertLibraryFiles } from '../src/SmokeDatabase.client';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: true });

const copy = ADMIN_COPY.media;

const PREFIX = `e2e-edge-${RUN_ID}`;
const FILE_COUNT = MEDIA_DEFAULT_PAGE_SIZE;
const UPLOAD_SETTLE_MS = 20_000;
const PDF_BYTES = Buffer.from(
  '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n',
);

const nameOf = (index: number) => `${PREFIX}-${String(index).padStart(2, '0')}.png`;
const PREVIEW_HEIGHT_PX = 200;
const PAGE_SIZES = [10, 20, 50, 100];
const PHONE_WIDTH = 375;
const PHONE_HEIGHT = 800;
const DESKTOP_WIDTH = 1280;
const DESKTOP_HEIGHT = 720;
const PDF_NAME = `${PREFIX}-doc.pdf`;

const cards = (page: Page) =>
  page.getByRole('list', { name: copy.grid.label }).getByRole('listitem');
const cardOf = (page: Page, name: string): Locator => cards(page).filter({ hasText: name });
/** The upload dialog stays open after a batch; close it when it is still there. */
const closeDialog = async (page: Page) => {
  const dialog = page.getByRole('dialog');
  if (await dialog.isVisible()) {
    await dialog
      .getByRole('button', { name: copy.uploadDialog.close, exact: true })
      .first()
      .click();
  }
  await expect(dialog).toBeHidden();
};
const searchBox = (page: Page) => page.getByLabel(copy.filters.search);

test.describe.serial(
  'owner: file library edge states with the real API',
  { tag: ['@cms-admin', '@cms-api', '@media'] },
  () => {
    let page: Page;
    const problems: string[] = [];

    test.beforeAll(async ({ browser }) => {
      insertLibraryFiles(Array.from({ length: FILE_COUNT }, (_, index) => nameOf(index)));
      insertLibraryFiles([PDF_NAME], 'application/pdf');
      page = await (await browser.newContext()).newPage();
      await signInAs(page, e2eEnv.ownerEmail, e2eEnv.ownerPassword);
      // The logged-out boot probes /auth/refresh and gets a 401; only count what follows sign-in.
      page.on('console', (message) => {
        if (message.type() === 'error') problems.push(message.text());
      });
      page.on('response', (response) => {
        if (response.status() === HTTP.UNAUTHORIZED) problems.push(`401 ${response.url()}`);
      });
      page.on('pageerror', (error) => problems.push(error.message));
      await page.goto('/media');
    });

    test('a PDF card shows an icon, no video badge, and no original link', async () => {
      await searchBox(page).fill(PDF_NAME);
      const card = cardOf(page, PDF_NAME);
      await expect(card).toHaveCount(1);
      await expect(card.getByText(copy.videoBadge)).toHaveCount(0);
      await expect(card.locator('img')).toHaveCount(0);
      await expect(card.locator('svg').first()).toBeVisible();
    });

    test('an image card links to the original with a safe rel', async () => {
      await searchBox(page).fill(nameOf(0));
      const link = cardOf(page, nameOf(0)).getByRole('link', {
        name: copy.grid.viewOriginal(nameOf(0)),
      });
      await expect(link).toHaveAttribute('rel', 'noopener noreferrer');
      await expect(link).toHaveAttribute('target', '_blank');
    });

    test('deleting the only card of the last page moves to the previous page', async () => {
      await searchBox(page).fill(PREFIX);
      await page.getByRole('button', { name: ADMIN_COPY.common.pagination.next }).click();
      await expect(cards(page)).toHaveCount(1);
      const name =
        (await cards(page).first().innerText()).match(/e2e-edge-\S+?\.(png|pdf)/)?.[0] ?? '';
      await cards(page)
        .first()
        .getByRole('button', { name: copy.deleteLabel(name) })
        .click();
      await page
        .getByRole('dialog')
        .getByRole('button', { name: copy.deleteDialog.submit, exact: true })
        .click();
      await expect(toast(page, copy.deleteDialog.deleted(name))).toBeVisible();
      await expect(cards(page)).toHaveCount(MEDIA_DEFAULT_PAGE_SIZE);
    });

    test('the keyboard reaches an overlay action, opens its dialog and returns focus on Escape', async () => {
      await searchBox(page).fill(nameOf(1));
      const card = cardOf(page, nameOf(1));
      const trigger = card.getByRole('button', { name: copy.deleteLabel(nameOf(1)) });
      await trigger.focus();
      await expect(trigger).toBeFocused();
      await page.keyboard.press('Enter');
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      await page.keyboard.press('Tab');
      await expect(dialog.locator(':focus')).toHaveCount(1);
      await page.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      await expect(trigger).toBeFocused();
    });

    test('the grid shows 10 cards per page, previews of 200 px, a type filter in order and the rows-per-page picker', async () => {
      await page.goto(`/media?search=${PREFIX}`);
      await expect(cards(page)).toHaveCount(MEDIA_DEFAULT_PAGE_SIZE);
      const preview = cardOf(page, nameOf(1)).locator('img').first();
      const box = await preview.evaluate(
        (element) => element.parentElement?.getBoundingClientRect().height,
      );
      expect(box).toBe(PREVIEW_HEIGHT_PX);
      const types = page.getByLabel(copy.filters.mimeType);
      const options = await types.locator('option').allInnerTexts();
      expect(options).toEqual(Object.values(copy.filters.mimeOptions));
      const sizes = page.getByLabel(ADMIN_COPY.common.pagination.rowsPerPage);
      const sizeOptions = await sizes.locator('option').allInnerTexts();
      expect(sizeOptions).toEqual(PAGE_SIZES.map(String));
    });

    test('the grid has one column at 375 px', async () => {
      await page.setViewportSize({ width: PHONE_WIDTH, height: PHONE_HEIGHT });
      await page.goto(`/media?search=${PREFIX}`);
      await expect(cards(page).first()).toBeVisible();
      const lefts = await cards(page).evaluateAll((items) =>
        items.map((item) => Math.round(item.getBoundingClientRect().left)),
      );
      expect(new Set(lefts).size).toBe(1);
      await page.setViewportSize({ width: DESKTOP_WIDTH, height: DESKTOP_HEIGHT });
    });

    test('replacing with the same family keeps the card and changes the hash; another family is refused', async () => {
      await searchBox(page).fill(nameOf(2));
      const card = cardOf(page, nameOf(2));
      const before = await card.innerText();
      await card.getByRole('button', { name: copy.grid.replaceLabel(nameOf(2)) }).click();
      const dialog = page.getByRole('dialog');
      const input = dialog.getByTestId('upload-dialog-input');
      await input.setInputFiles({ name: PDF_NAME, mimeType: 'application/pdf', buffer: PDF_BYTES });
      await expect(dialog).toContainText(copy.uploadDialog.rejected['type-not-allowed']);
      await input.setInputFiles({
        name: nameOf(2),
        mimeType: 'image/png',
        buffer: pngOf(FILE_COUNT + 50),
      });
      await dialog.getByRole('button', { name: /^Upload/ }).click();
      const stem = nameOf(2).replace(/\.png$/, '');
      await expect(
        toast(
          page,
          new RegExp(`^${stem}_[0-9a-f]{8}\\.png ${copy.replaced('').trim().replace('.', '\\.')}$`),
        ),
      ).toBeVisible({
        timeout: UPLOAD_SETTLE_MS,
      });
      await closeDialog(page);
      await searchBox(page).fill(stem);
      await expect(cardOf(page, stem)).toHaveCount(1);
      await expect.poll(async () => cardOf(page, stem).innerText()).not.toBe(before);
    });

    test('the console stayed clean', () => {
      expect(problems).toEqual([]);
    });
  },
);

const LIMITED_ROLE_RANK = 24;
const LIMITED_ROLE = {
  slug: `e2e-media-read-${RUN_ID}`,
  name: `E2E media read ${RUN_ID}`,
  rank: LIMITED_ROLE_RANK,
};
const LIMITED_ROLE_ROWS = [{ subject: 'media', action: 'read' }];
const LIMITED_EMAIL = `e2e-media-limited-${RUN_ID}@domain.localhost`;
const LIMITED_NAME = `Media limited ${RUN_ID}`;
const LIMITED_PASSWORD = `${e2eEnv.ownerPassword.slice(0, 40)}-limited`;

test.describe.serial(
  'account with media:read only',
  { tag: ['@cms-admin', '@cms-api', '@media'] },
  () => {
    let ownerContext: BrowserContext;
    let owner: Page;
    let limited: Page | undefined;
    let ownerToken = '';
    let roleId = '';

    test.beforeAll(async ({ browser }) => {
      ownerContext = await browser.newContext();
      owner = await ownerContext.newPage();
      await signInAs(owner, e2eEnv.ownerEmail, e2eEnv.ownerPassword);
    });

    test.afterAll(async ({ request }) => {
      await limited?.context().close();
      await ownerContext.close();
      if (roleId !== '') await deleteRoleAndRetireAccounts(request, ownerToken, roleId);
    });

    test('setup: a role holding only media:read, and an account that holds it', async ({
      browser,
      request,
    }) => {
      ownerToken = await ownerApiToken(request);
      roleId = await createRoleWithRows(request, ownerToken, LIMITED_ROLE, LIMITED_ROLE_ROWS);
      limited = await inviteAccount(owner, browser, {
        email: LIMITED_EMAIL,
        name: LIMITED_NAME,
        role: LIMITED_ROLE.name,
        password: LIMITED_PASSWORD,
      });
    });

    test('sees the cards but no replace, alt text, delete or upload action', async () => {
      if (limited === undefined) throw new Error('setup did not invite the limited account');
      await signInAs(limited, LIMITED_EMAIL, LIMITED_PASSWORD);
      await limited.goto('/media');
      await expect(cards(limited).first()).toBeVisible();
      const card = cards(limited).first();
      await expect(card.getByRole('button')).toHaveCount(0);
      await expect(limited.getByRole('button', { name: copy.upload, exact: true })).toHaveCount(0);
    });
  },
);
