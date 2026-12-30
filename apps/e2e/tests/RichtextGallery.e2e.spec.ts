import {
  expect,
  test,
  type APIRequestContext,
  type ConsoleMessage,
  type Locator,
  type Page,
  type Response,
} from '@playwright/test';

import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import {
  ADMIN_COPY,
  contentEditPath,
  RICHTEXT_GALLERY_MAX_IMAGES,
  SITE_CONTROL_TEXT,
} from '../src/Apps.contract';
import { expectNoViolation, watchCsp } from '../src/CspWatch.fixture';
import { HTTP, PAGE_CV_B_SLUG, RUN_ID } from '../src/E2e.constants';
import { e2eEnv } from '../src/E2e.env';
import { pngOf } from '../src/Png.fixture';
import {
  createCvPage,
  galleryHtml,
  readDraft,
  removeCvPage,
  removeImage,
  uploadImage,
  watchAccessToken,
  type DraftRef,
  type UploadedImage,
} from '../src/RichtextDocument.fixture';
import { bearer, signInAsOwner, signInOnWebAsOwner } from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });

const richtext = ADMIN_COPY.content.richtext;
const viewCopy = ADMIN_COPY.content.richtextGallery;
const media = ADMIN_COPY.media;
const dialogCopy = media.picker.gallery;

const FIELD_LABEL = 'Summary';
const PAIR_SIZE = 2;
const STRIP_SIZE = 5;
const FOURTH = 4;
const PNG_SEED_RANGE = 200;
const SEED = (Number.parseInt(RUN_ID, 36) % PNG_SEED_RANGE) + 1;
const IMAGE_LOAD_MS = 20_000;
const NARROW_VIEWPORT = { width: 375, height: 800 };
/** GreenSock's own warning text is in the gallery chunk only; a bare `gsap` also matches chunk manifests and comments. */
const GALLERY_CODE_MARKER = 'gsap.registerPlugin';
const ADMIN_GALLERY_CHUNK = 'vendor-gallery';
const NEXT_DEVTOOLS_CHUNK = 'next-devtools';
const REACT_DEV_SCRIPT_WARNING = 'Encountered a script tag while rendering React component';
const RESUME_NAME = `E2E gallery web ${RUN_ID}`;
const RESUME_POSITION = 'Gallery tester';

const nameOf = (index: number) => `e2e-rt-gal-${RUN_ID}-${index}.png`;
type GalleryTexts = typeof viewCopy;
const showImage = (n: number, count: number, texts: GalleryTexts = viewCopy) =>
  texts.showImage.replace('{n}', String(n)).replace('{count}', String(count));

/** Dev stack only: the Next devtools overlay injects style elements, and React's dev build warns about the layout's theme boot script. The production build shows neither. */
const isDevStackNoise = (message: ConsoleMessage): boolean =>
  message.location().url.includes(NEXT_DEVTOOLS_CHUNK) ||
  message.text().includes(REACT_DEV_SCRIPT_WARNING);

const isLoaded = (image: Locator) =>
  image.evaluate((element) => (element as HTMLImageElement).naturalWidth > 0);

async function uploadImages(
  api: APIRequestContext,
  token: string,
  count: number,
  firstSeed: number,
): Promise<UploadedImage[]> {
  const uploaded: UploadedImage[] = [];
  for (let index = 0; index < count; index += 1) {
    uploaded.push(
      await uploadImage(api, token, nameOf(firstSeed + index), pngOf(firstSeed + index)),
    );
  }
  return uploaded;
}

/** The slider root inside a gallery carries the same name; the gallery itself is the `fieldset`. */
const galleriesOn = (scope: Page | Locator, texts: GalleryTexts = viewCopy): Locator =>
  scope.getByRole('group', { name: texts.gallery }).and(scope.locator('fieldset'));

/** `has` / `hasNot` locators are matched inside each gallery, so they start at the page, never at the field. */
const pageOf = (scope: Page | Locator): Page => ('page' in scope ? scope.page() : scope);

/** Thumbnail buttons must fill the 96 px strip at 4 / 3 (128 x 96); RTE-25, CRTC-qc#5. */
const THUMB_SIZE = { width: 128, height: 96 };
const expectThumbsFillStrip = async (gallery: Locator): Promise<void> => {
  const sizes = await gallery.locator('button.ab-slider-gallery__thumb').evaluateAll((nodes) =>
    nodes.map((node) => {
      const box = node.getBoundingClientRect();
      return { width: Math.round(box.width), height: Math.round(box.height) };
    }),
  );
  expect(sizes.length).toBeGreaterThan(0);
  for (const size of sizes) expect(size).toEqual(THUMB_SIZE);
};

/** A gallery by its layout: two columns (no buttons) or the main image with a strip of `count` thumbnails. */
const pairGallery = (scope: Page | Locator, texts: GalleryTexts = viewCopy): Locator =>
  galleriesOn(scope, texts).filter({ hasNot: pageOf(scope).getByRole('button') });
const stripGallery = (
  scope: Page | Locator,
  count: number,
  texts: GalleryTexts = viewCopy,
): Locator =>
  galleriesOn(scope, texts).filter({
    has: pageOf(scope).getByRole('button', { name: showImage(1, count, texts) }),
  });
const mainImage = (gallery: Locator): Locator => gallery.locator('.ab-slider-gallery__main img');
const thumbnailSources = (gallery: Locator): Promise<(string | null)[]> =>
  gallery
    .locator('button.ab-slider-gallery__thumb img')
    .evaluateAll((items) => items.map((item) => item.getAttribute('src')));

/** Handed from the editor walk to the web check, so the file signs in once. */
let ownerToken = '';

test.describe.serial(
  'owner: image galleries in the richtext editor',
  { tag: ['@cms-admin', '@web', '@cms-api', '@content-editing', '@media', '@public-site'] },
  () => {
    let page: Page;
    let api: APIRequestContext;
    let draft: DraftRef;
    let token: () => string;
    let files: UploadedImage[] = [];
    let editor: Locator;
    let toolbar: Locator;
    const consoleProblems: string[] = [];

    const dialog = () => page.getByRole('dialog');
    const galleryButton = () =>
      toolbar.getByRole('button', { name: richtext.gallery.button, exact: true });
    const choose = (index: number) =>
      dialog().getByRole('button', { name: media.picker.select(files[index]?.fileName ?? '') });
    const selectedPicks = () => dialog().locator('button[aria-pressed="true"]');
    const insertButton = () =>
      dialog().getByRole('button', { name: dialogCopy.insert, exact: true });

    const insertGallery = async (indexes: number[]) => {
      await galleryButton().click();
      await expect(dialog()).toBeVisible();
      for (const index of indexes) await choose(index).click();
      await insertButton().click();
      await expect(dialog()).toBeHidden();
    };

    /** An atom node is selected by a click on the frame around the slider. */
    const selectGallery = async (gallery: Locator) => {
      await gallery.locator('xpath=ancestor::*[@data-slot="richtext-gallery"]').click({
        position: { x: 3, y: 3 },
      });
    };

    const saveAndReload = async () => {
      const [response] = await Promise.all([
        page.waitForResponse(
          (r) => r.request().method() === 'PUT' && r.url().includes(draft.documentId),
        ),
        page.getByRole('button', { name: ADMIN_COPY.content.save, exact: true }).click(),
      ]);
      expect(response.ok()).toBe(true);
      await page.reload();
      await expect(editor).toBeVisible();
    };

    test.beforeAll(async ({ browser, playwright }) => {
      page = await (await browser.newContext()).newPage();
      page.on('console', (message) => {
        if (message.type() === 'error') consoleProblems.push(message.text());
      });
      page.on('pageerror', (error) => consoleProblems.push(error.message));
      token = watchAccessToken(page);
      await signInAsOwner(page);
      api = await playwright.request.newContext();
      draft = await createCvPage(api, token(), `Richtext gallery ${RUN_ID}`);
      files = await uploadImages(api, token(), STRIP_SIZE, SEED);
      await page.goto(contentEditPath(PAGE_CV_B_SLUG, draft.documentId));
      editor = page.getByRole('textbox', { name: FIELD_LABEL, exact: true });
      toolbar = page.getByRole('toolbar', { name: richtext.toolbar }).first();
      await expect(editor).toBeVisible();
    });

    test.afterAll(async () => {
      ownerToken = token();
      await removeCvPage(api, token(), draft.documentId);
      for (const file of files) await removeImage(api, token(), file.id);
      await api.dispose();
      await page.context().close();
    });

    test('the dialog inserts only from two images and keeps the order of the picks', async () => {
      await editor.click();
      await page.keyboard.type('Gallery intro');
      await galleryButton().click();
      await expect(dialog()).toBeVisible();
      await expect(insertButton()).toBeDisabled();
      await choose(0).click();
      await expect(dialog()).toContainText(dialogCopy.selectedCount(1));
      await expect(insertButton()).toBeDisabled();
      await choose(1).click();
      await expect(dialog()).toContainText(dialogCopy.selectedCount(PAIR_SIZE));
      await expect(insertButton()).toBeEnabled();
      await insertButton().click();
      await expect(dialog()).toBeHidden();
      const pair = pairGallery(editor);
      await expect(pair).toHaveCount(1);
      await expect(pair.locator('img')).toHaveCount(PAIR_SIZE);
      await expect(pair.locator('img').first()).toHaveAttribute('src', files[0]?.url ?? '');
      await expect(pair.locator('img').nth(1)).toHaveAttribute('src', files[1]?.url ?? '');
    });

    test('Cancel and Esc leave the document unchanged', async () => {
      await galleryButton().click();
      await choose(2).click();
      await choose(3).click();
      await dialog().getByRole('button', { name: dialogCopy.cancel, exact: true }).click();
      await expect(dialog()).toBeHidden();
      await expect(galleriesOn(editor)).toHaveCount(1);
      await galleryButton().click();
      await choose(2).click();
      await choose(3).click();
      await page.keyboard.press('Escape');
      await expect(dialog()).toBeHidden();
      await expect(galleriesOn(editor)).toHaveCount(1);
    });

    test('a gallery of 5 shows the main image over a strip, and thumbnail 4 selects image 4', async () => {
      await insertGallery([0, 1, 2, 3, 4]);
      const strip = stripGallery(editor, STRIP_SIZE);
      await expect(strip).toHaveCount(1);
      await expectThumbsFillStrip(strip);
      await expect(mainImage(strip)).toHaveAttribute('src', files[0]?.url ?? '');
      await expect(strip.getByRole('button', { name: viewCopy.previousImage })).toHaveCount(0);
      await expect(strip.getByRole('button', { name: viewCopy.nextImage })).toHaveCount(0);
      const fourth = strip.getByRole('button', { name: showImage(FOURTH, STRIP_SIZE) });
      await fourth.click();
      await expect(fourth).toHaveAttribute('aria-current', 'true');
      await expect(mainImage(strip)).toHaveAttribute('src', files[FOURTH - 1]?.url ?? '');
      await expect.poll(() => isLoaded(mainImage(strip)), { timeout: IMAGE_LOAD_MS }).toBe(true);
    });

    test('both galleries keep their layout at 375 px', async () => {
      const wide = page.viewportSize();
      await page.setViewportSize(NARROW_VIEWPORT);
      await expect(pairGallery(editor).locator('img')).toHaveCount(PAIR_SIZE);
      await expect(pairGallery(editor).locator('img').first()).toBeVisible();
      await expect(mainImage(stripGallery(editor, STRIP_SIZE))).toBeVisible();
      if (wide) await page.setViewportSize(wide);
    });

    test('Edit opens the dialog with the current images in order, and Save moves a re-picked image last', async () => {
      const strip = stripGallery(editor, STRIP_SIZE);
      await selectGallery(strip);
      await page.getByRole('button', { name: richtext.gallery.edit, exact: true }).click();
      await expect(dialog()).toContainText(dialogCopy.selectedCount(STRIP_SIZE));
      await expect(selectedPicks()).toHaveCount(STRIP_SIZE);
      await expect(choose(0).locator('[data-slot="media-position"]')).toHaveAttribute(
        'aria-label',
        media.picker.position(1),
      );
      await choose(0).click();
      await choose(0).click();
      await dialog().getByRole('button', { name: dialogCopy.save, exact: true }).click();
      await expect(dialog()).toBeHidden();
      const sources = await thumbnailSources(stripGallery(editor, STRIP_SIZE));
      expect(sources).toEqual([1, 2, 3, 4, 0].map((index) => files[index]?.url));
    });

    test('Remove gallery deletes the block and undo restores it', async () => {
      const pair = pairGallery(editor);
      await selectGallery(pair);
      await page.getByRole('button', { name: richtext.gallery.remove, exact: true }).click();
      await expect(galleriesOn(editor)).toHaveCount(1);
      await toolbar.getByRole('button', { name: richtext.undo, exact: true }).click();
      await expect(galleriesOn(editor)).toHaveCount(PAIR_SIZE);
      await expect(pairGallery(editor).locator('img')).toHaveCount(PAIR_SIZE);
    });

    test('saving and reloading keeps both galleries, stored with library images only', async () => {
      await saveAndReload();
      await expect(galleriesOn(editor)).toHaveCount(PAIR_SIZE);
      await expect(pairGallery(editor).locator('img')).toHaveCount(PAIR_SIZE);
      const { summary } = await readDraft(api, token(), draft.documentId);
      expect(summary.match(/<div data-gallery="">/g)).toHaveLength(PAIR_SIZE);
      expect(summary).not.toContain('<script');
      for (const file of files) expect(summary).toContain(`data-media-id="${file.id}"`);
    });

    test('deleting a file used in a gallery answers the in-use message', async () => {
      await page.goto('/media');
      await page.getByRole('button', { name: media.deleteLabel(files[0]?.fileName ?? '') }).click();
      await dialog().getByRole('button', { name: media.deleteDialog.submit, exact: true }).click();
      await expect(dialog()).toContainText(media.errors.inUse);
      await dialog().getByRole('button', { name: media.deleteDialog.cancel }).click();
      await expect(dialog()).toBeHidden();
    });

    test('the admin loads the gallery vendor chunk only with a richtext field', async () => {
      const fresh = await page.context().newPage();
      const requested: string[] = [];
      fresh.on('request', (request) => requested.push(request.url()));
      const requestedGalleryChunk = () =>
        requested.some((url) => url.includes(ADMIN_GALLERY_CHUNK));
      await fresh.goto(`${e2eEnv.adminUrl}/`, { waitUntil: 'networkidle' });
      expect(requested.length).toBeGreaterThan(0);
      expect(requestedGalleryChunk()).toBe(false);
      await fresh.goto(contentEditPath(PAGE_CV_B_SLUG, draft.documentId), {
        waitUntil: 'networkidle',
      });
      await expect(fresh.getByRole('textbox', { name: FIELD_LABEL, exact: true })).toBeVisible();
      await fresh.close();
    });

    test('the console stayed free of unexpected errors', () => {
      const unexpected = consoleProblems.filter(
        (text) => !text.includes('Failed to load resource'),
      );
      expect(unexpected).toEqual([]);
    });
  },
);

test.describe.serial(
  'web CV: image galleries',
  { tag: ['@cms-admin', '@web', '@cms-api', '@content-editing', '@media', '@public-site'] },
  () => {
    let api: APIRequestContext;
    let pageId = '';
    let files: UploadedImage[] = [];

    test.beforeAll(async ({ playwright }) => {
      api = await playwright.request.newContext();
      expect(ownerToken).not.toBe('');
      files = await uploadImages(api, ownerToken, RICHTEXT_GALLERY_MAX_IMAGES, SEED + STRIP_SIZE);
      const created = await api.post(apiUrl(API_PATHS.collectionDocuments(PAGE_CV_B_SLUG)), {
        headers: bearer(ownerToken),
        data: {
          values: {
            name: RESUME_NAME,
            position: RESUME_POSITION,
            summary: [
              '<p>With galleries</p>',
              galleryHtml(files.slice(0, PAIR_SIZE)),
              galleryHtml(files.slice(0, STRIP_SIZE)),
              galleryHtml(files),
            ].join(''),
          },
        },
      });
      expect(created.status()).toBe(HTTP.CREATED);
      const draft = (await created.json()) as DraftRef;
      pageId = draft.documentId;
      const published = await api.post(
        apiUrl(`${API_PATHS.collectionDocument(PAGE_CV_B_SLUG, pageId)}/publish`),
        { headers: bearer(ownerToken), data: { expectedVersion: draft.version } },
      );
      expect(published.ok()).toBe(true);
    });

    test.afterAll(async () => {
      const removed = await api.delete(
        apiUrl(API_PATHS.collectionDocument(PAGE_CV_B_SLUG, pageId)),
        { headers: bearer(ownerToken) },
      );
      expect(removed.status()).toBe(HTTP.NO_CONTENT);
      for (const file of files) await removeImage(api, ownerToken, file.id);
      await api.dispose();
    });

    test('the CV shows the three layouts, the strip buttons only at overflow width, and no hydration or CSP error', async ({
      page,
    }) => {
      const problems: string[] = [];
      page.on('console', (message) => {
        if (message.type() === 'error' && !isDevStackNoise(message)) problems.push(message.text());
      });
      page.on('pageerror', (error) => problems.push(error.message));
      const readViolations = await watchCsp(page);
      await page.goto(`${e2eEnv.webUrl}/cv/b/${pageId}`);
      await signInOnWebAsOwner(page);
      await expect(page).toHaveTitle(`${RESUME_NAME} - ${RESUME_POSITION}`);
      await expect(page.getByText('With galleries')).toBeVisible();
      await expect(galleriesOn(page, SITE_CONTROL_TEXT)).toHaveCount(3);

      const pair = pairGallery(page, SITE_CONTROL_TEXT);
      await expect(pair.locator('img')).toHaveCount(PAIR_SIZE);
      await expect
        .poll(() => isLoaded(pair.locator('img').first()), { timeout: IMAGE_LOAD_MS })
        .toBe(true);

      const five = stripGallery(page, STRIP_SIZE, SITE_CONTROL_TEXT);
      await expectThumbsFillStrip(five);
      await expect(five.getByRole('button', { name: SITE_CONTROL_TEXT.nextImage })).toHaveCount(0);
      const fourth = five.getByRole('button', {
        name: showImage(FOURTH, STRIP_SIZE, SITE_CONTROL_TEXT),
      });
      await fourth.click();
      await expect(fourth).toHaveAttribute('aria-current', 'true');
      await expect(mainImage(five)).toHaveAttribute('src', files[FOURTH - 1]?.url ?? '');

      const many = stripGallery(page, RICHTEXT_GALLERY_MAX_IMAGES, SITE_CONTROL_TEXT);
      const previous = many.getByRole('button', { name: SITE_CONTROL_TEXT.previousImage });
      const next = many.getByRole('button', { name: SITE_CONTROL_TEXT.nextImage });
      await expect(previous).toBeDisabled();
      await expect(next).toBeEnabled();
      await next.click();
      await expect(
        many.getByRole('button', {
          name: showImage(PAIR_SIZE, RICHTEXT_GALLERY_MAX_IMAGES, SITE_CONTROL_TEXT),
        }),
      ).toHaveAttribute('aria-current', 'true');
      await expect(previous).toBeEnabled();

      await expectNoViolation(readViolations, 'the CV page with galleries');
      expect(problems.filter((text) => !text.includes('Failed to load resource'))).toEqual([]);
    });

    test('the gallery code loads only on a page that shows a gallery', async ({ page }) => {
      const loadedGalleryCode = async (path: string): Promise<boolean> => {
        const scripts: Response[] = [];
        page.on('response', (response) => {
          if (response.url().endsWith('.js')) scripts.push(response);
        });
        await page.goto(`${e2eEnv.webUrl}${path}`, { waitUntil: 'networkidle' });
        const bodies = await Promise.all(scripts.map((script) => script.text().catch(() => '')));
        page.removeAllListeners('response');
        return bodies.some((body) => body.includes(GALLERY_CODE_MARKER));
      };
      expect(await loadedGalleryCode('/')).toBe(false);
      expect(await loadedGalleryCode('/no-such-page')).toBe(false);
      await signInOnWebAsOwner(page);
      expect(await loadedGalleryCode(`/cv/b/${pageId}`)).toBe(true);
    });
  },
);
