import { expect, test, type Locator, type Page } from '@playwright/test';

import { ADMIN_COPY, contentListPath, contentNewPath } from '../src/Apps.contract';
import { skipWithoutContentTypes } from '../src/ContentTypes.fixture';
import { HTTP, PAGE_CV_A_SLUG, PROFILE_SLUG, RUN_ID } from '../src/E2e.constants';
import { e2eEnv } from '../src/E2e.env';
import { contentSaveButton } from '../src/Locators.fixture';
import { signInAs } from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });
skipWithoutContentTypes(PAGE_CV_A_SLUG, PROFILE_SLUG);

/** The opt-in dev-stack seed (`pnpm dev:stack:seed`) holds one image whose stored name starts with `seed-image`; on a stack without it the picker test uploads its own. */
const SEED_PICK_NAME = /^Select seed-image.*\.png$/;
const SEED_FILE_PATTERN = /seed-image.*\.png/;
const SURFACE_RADIUS_PX = '16px';
/** `--card-border` of the boardui theme (neutral-200). */
const HAIRLINE = 'rgb(235, 235, 235)';
/** `--focus-ring-width` of the boardui theme. */
const FOCUS_RING = '0px 0px 0px 2px';
const MAX_CLEANUP_ROUNDS = 50;
const media = ADMIN_COPY.media;
const bulk = ADMIN_COPY.content.bulk;
/** A 1x1 PNG. */
const PNG_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

const cardOf = (locator: Locator) =>
  locator.evaluate((el) => {
    const card = el.closest<HTMLElement>('[data-slot="card"]') ?? el;
    const cs = getComputedStyle(card);
    return {
      radius: cs.borderTopLeftRadius,
      borderColor: cs.borderTopColor,
      shadow: cs.boxShadow,
      nested: Boolean(card.parentElement?.closest('[data-slot="card"]')),
    };
  });

const ensureSeedImage = async (page: Page) => {
  await page.goto('/media');
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
  if (await page.getByText(SEED_FILE_PATTERN).first().isVisible()) return;
  await page.getByRole('button', { name: media.upload }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.locator('input[type="file"]').setInputFiles({
    name: `seed-image-${RUN_ID}.png`,
    mimeType: 'image/png',
    buffer: Buffer.from(PNG_BASE64, 'base64'),
  });
  const uploaded = page.waitForResponse(
    (r) => r.request().method() === 'POST' && /\/api\/v1\/media(\?.*)?$/.test(r.url()),
  );
  await dialog.getByRole('button', { name: /^Upload( \d+ files?)?$/ }).click();
  expect((await uploaded).ok()).toBe(true);
  await page.keyboard.press('Escape');
};

test.describe.serial(
  'cms-admin content and media cards',
  { tag: ['@cms-admin', '@cms-api', '@content-editing', '@media'] },
  () => {
    let page: Page;
    const consoleProblems: string[] = [];

    test.beforeAll(async ({ browser }) => {
      const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
      page = await context.newPage();
      page.on('console', (message) => {
        if (message.type() === 'error') consoleProblems.push(message.text());
      });
      await signInAs(page, e2eEnv.ownerEmail, e2eEnv.ownerPassword);
    });

    test('picker: clickable media card raises on hover, shows halo plus edge on Tab, opens on Enter and Space', async () => {
      await ensureSeedImage(page);
      await page.goto(contentListPath(PROFILE_SLUG));
      const field = page.getByRole('group', { name: 'Avatar' });
      await field.getByRole('button', { name: media.input.choose }).click();
      const dialog = page.getByRole('dialog');
      const pick = dialog.getByRole('button', { name: SEED_PICK_NAME });
      await expect(pick).toBeVisible();
      const rest = await cardOf(pick);
      expect(rest.radius).toBe(SURFACE_RADIUS_PX);
      expect(rest.borderColor).toBe(HAIRLINE);
      await pick.hover();
      await expect.poll(async () => (await cardOf(pick)).shadow).not.toBe(rest.shadow);
      await page.mouse.move(0, 0);
      await dialog.getByRole('button', { name: media.picker.cancel }).focus();
      await page.keyboard.press('Shift+Tab');
      await pick.focus();
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      await expect(pick).toBeFocused();
      await expect
        .poll(() => pick.evaluate((el) => getComputedStyle(el).boxShadow))
        .toContain(FOCUS_RING);
      expect(await pick.evaluate((el) => getComputedStyle(el).outlineStyle)).toBe('solid');
      await page.keyboard.press('Enter');
      await expect(dialog).toBeHidden();
      await expect(field).toContainText(SEED_FILE_PATTERN);
      await field.getByRole('button', { name: media.input.choose }).click();
      await dialog.getByRole('button', { name: SEED_PICK_NAME }).focus();
      await page.keyboard.press('Space');
      await expect(dialog).toBeHidden();
    });

    test('upload dialog and component list use cards without nesting', async () => {
      await page.goto('/media');
      await page.getByRole('button', { name: media.upload }).first().click();
      const dialog = page.getByRole('dialog');
      await expect(dialog).toBeVisible();
      const nestedInDialog = await dialog.evaluate(
        (el) =>
          [...el.querySelectorAll('[data-slot="card"]')].filter((c) =>
            c.parentElement?.closest('[data-slot="card"]'),
          ).length,
      );
      expect(nestedInDialog).toBe(0);
      await dialog.locator('input[type="file"]').setInputFiles({
        name: `card-check-${RUN_ID}.png`,
        mimeType: 'image/png',
        buffer: Buffer.from(PNG_BASE64, 'base64'),
      });
      const queue = dialog.locator('[data-slot="card"]');
      await expect(queue).toHaveCount(1);
      const queueCard = await cardOf(queue);
      expect(queueCard.radius).toBe(SURFACE_RADIUS_PX);
      expect(queueCard.nested).toBe(false);
      await page.keyboard.press('Escape');

      await page.goto(contentNewPath(PAGE_CV_A_SLUG));
      await page.getByRole('button', { name: ADMIN_COPY.content.list.addSlot('Skills') }).click();
      const item = page.locator('main [data-slot="card"]').filter({ has: page.locator('input') });
      expect(await item.count()).toBeGreaterThan(0);
      const info = await cardOf(item.first());
      expect(info.radius).toBe(SURFACE_RADIUS_PX);
      expect(info.nested).toBe(false);
    });

    test('diff viewer block is a card in the merge modal', async () => {
      const b = await page.context().newPage();
      await page.goto(contentNewPath(PAGE_CV_A_SLUG));
      const position = (p: Page) => p.getByLabel('Position', { exact: true });
      await position(page).fill(`Base ${RUN_ID}`);
      await page.keyboard.press('Enter');
      await expect(page).toHaveURL(/\/content\/page-cv-a\/[0-9a-f-]{36}$/);
      const url = page.url();
      await b.goto(url);
      await expect(position(b)).toBeVisible();
      await position(b).fill(`B ${RUN_ID}`);
      const saveB = b.waitForResponse((r) => r.request().method() === 'PUT');
      await contentSaveButton(b).click();
      expect((await saveB).ok()).toBe(true);
      await position(page).fill(`A ${RUN_ID}`);
      const saveA = page.waitForResponse((r) => r.request().method() === 'PUT');
      await contentSaveButton(page).click();
      expect((await saveA).status()).toBe(HTTP.CONFLICT);
      const block = page.locator('[data-slot="diff-viewer-block"]').first();
      await expect(block).toBeVisible();
      const info = await cardOf(block);
      expect(info.radius).toBe(SURFACE_RADIUS_PX);
      expect(info.borderColor).toBe(HAIRLINE);
      expect(info.nested).toBe(false);
      await b.close();
    });

    test('cleanup: the conflict document is deleted so the collection stays empty', async () => {
      const emptyState = page.getByText('No documents yet');
      await page.goto(`/content/${PAGE_CV_A_SLUG}`);
      // The list is paged: delete one page at a time until the empty state shows.
      for (let round = 0; round < MAX_CLEANUP_ROUNDS; round += 1) {
        const selectAll = page.getByRole('checkbox', { name: /^Select all documents/ });
        await expect(selectAll.or(emptyState)).toBeVisible();
        if (await emptyState.isVisible()) break;
        await selectAll.check();
        const count = (await page.getByRole('row').count()) - 1;
        await page.getByRole('button', { name: bulk.delete(count) }).click();
        await page
          .getByRole('dialog')
          .getByRole('button', { name: bulk.deleteDialog.confirm(count) })
          .click();
        await expect(page.getByRole('dialog')).toBeHidden();
        await page.goto(`/content/${PAGE_CV_A_SLUG}`);
      }
      await expect(emptyState).toBeVisible();
    });

    test('no console error in the walk', () => {
      expect(
        consoleProblems.filter((entry) => !/\/auth\/|409|Conflict|401|Unauthorized/.test(entry)),
      ).toEqual([]);
    });
  },
);
