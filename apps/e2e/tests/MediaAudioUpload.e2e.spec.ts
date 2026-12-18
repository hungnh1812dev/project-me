import { randomBytes } from 'node:crypto';

import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import { ADMIN_COPY } from '../src/Apps.contract';
import { HTTP, RUN_ID } from '../src/E2e.constants';
import { e2eEnv } from '../src/E2e.env';
import { bearer, ownerApiToken, signInAs } from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });

const copy = ADMIN_COPY.media;
const dialogCopy = copy.uploadDialog;

const MP3_FRAME_HEADER = Buffer.from([0xff, 0xfb, 0x90, 0x64]);
const MP3_BODY_BYTES = 64;
const PDF_MIME = 'application/pdf';
const MP3_MIME = 'audio/mpeg';
const SETTLE_TIMEOUT_MS = 15_000;
const PDF_BYTES = Buffer.from(
  '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n',
);

const STEM = `e2e-audio-${RUN_ID}`;
const AUDIO_NAME_PATTERN = new RegExp(`^${STEM}_[0-9a-f]{8}\\.mp3$`);

interface MediaItem {
  id: string;
  fileName: string;
}

/** A frame header and random bytes, so every run stores a new file. */
const uniqueMp3 = (): Buffer => Buffer.concat([MP3_FRAME_HEADER, randomBytes(MP3_BODY_BYTES)]);

const M4A_TAIL_BYTES = 16;
const FTYP_BOX_BYTES = 0x18;

/** An `ftyp` box of the given brand: `M4A ` is stored as audio/x-m4a, `M4B ` as audio/mp4. */
const uniqueM4a = (brand: string): Buffer =>
  Buffer.concat([
    Buffer.from([0x00, 0x00, 0x00, FTYP_BOX_BYTES]),
    Buffer.from(`ftyp${brand}`),
    Buffer.alloc(4),
    Buffer.from(`${brand}isom`),
  ]);

test.describe.serial(
  'owner: audio upload in the File Library',
  { tag: ['@cms-admin', '@cms-api', '@media'] },
  () => {
    let api: APIRequestContext;
    let token: string;
    let page: Page;
    let consoleProblems: string[];

    const findByStem = async (stem: string): Promise<MediaItem[]> => {
      const response = await api.get(apiUrl(API_PATHS.MEDIA), {
        headers: bearer(token),
        params: { search: stem },
      });
      expect(response.status()).toBe(HTTP.OK);
      return ((await response.json()) as { data: MediaItem[] }).data;
    };

    const dialog = () => page.getByRole('dialog');
    const cardOf = (fileName: string) => page.getByRole('listitem').filter({ hasText: fileName });

    test.beforeAll(async ({ browser, playwright }) => {
      api = await playwright.request.newContext();
      token = await ownerApiToken(api);
      const context = await browser.newContext();
      page = await context.newPage();
      consoleProblems = [];
      page.on('console', (message) => {
        if (message.type() === 'error') consoleProblems.push(message.text());
      });
      page.on('pageerror', (error) => consoleProblems.push(error.message));
      await signInAs(page, e2eEnv.ownerEmail, e2eEnv.ownerPassword);
    });

    test.afterAll(async () => {
      for (const item of await findByStem(STEM)) {
        await api.delete(apiUrl(API_PATHS.media(item.id)), { headers: bearer(token) });
      }
      await page.context().close();
      await api.dispose();
    });

    test('uploads an MP3 and the row finishes', async () => {
      await page.goto('/media');
      await page.getByRole('button', { name: copy.upload, exact: true }).click();
      await expect(dialog().getByRole('heading', { name: dialogCopy.title })).toBeVisible();
      await dialog()
        .getByTestId('upload-dialog-input')
        .setInputFiles({ name: `${STEM}.mp3`, mimeType: MP3_MIME, buffer: uniqueMp3() });
      await dialog()
        .getByRole('button', { name: /^Upload( \d+ files?)?$/ })
        .click();
      await expect(dialog().getByText(dialogCopy.status.done)).toBeVisible({
        timeout: SETTLE_TIMEOUT_MS,
      });
    });

    test('stores the file under a hashed name ending in .mp3', async () => {
      const [item] = await findByStem(STEM);
      expect(item?.fileName).toMatch(AUDIO_NAME_PATTERN);
    });

    test('the card shows the Audio badge and the filter lists it', async () => {
      await page.goto('/media');
      const [item] = await findByStem(STEM);
      const fileName = item?.fileName ?? '';
      await page.getByRole('searchbox', { name: copy.filters.search }).fill(STEM);
      await expect(page.getByText(fileName, { exact: true })).toBeVisible();
      await expect(cardOf(fileName).locator('[data-slot="media-audio-badge"]')).toBeVisible();
      await page
        .getByRole('combobox', { name: copy.filters.mimeType })
        .selectOption({ label: copy.filters.mimeOptions['audio/*'] });
      await expect(page.getByText(fileName, { exact: true })).toBeVisible();
      await page
        .getByRole('combobox', { name: copy.filters.mimeType })
        .selectOption({ label: copy.filters.mimeOptions['image/*'] });
      await expect(page.getByText(fileName, { exact: true })).toHaveCount(0);
    });

    test('a PDF card shows the PDF badge', async () => {
      const pdfStem = `${STEM}-doc`;
      const response = await api.post(apiUrl(API_PATHS.MEDIA), {
        headers: bearer(token),
        multipart: {
          file: {
            name: `${pdfStem}.pdf`,
            mimeType: PDF_MIME,
            buffer: Buffer.concat([PDF_BYTES, Buffer.from(`%${RUN_ID}\n`)]),
          },
        },
      });
      expect(response.status()).toBe(HTTP.CREATED);
      const { fileName } = (await response.json()) as MediaItem;
      await page.goto('/media');
      await page.getByRole('searchbox', { name: copy.filters.search }).fill(pdfStem);
      await expect(page.getByText(fileName, { exact: true })).toBeVisible();
      await expect(cardOf(fileName).locator('[data-slot="media-pdf-badge"]')).toBeVisible();
    });

    test('the type filter offers one M4A option that lists both M4A mime types', async () => {
      const m4aStem = `${STEM}-m4a`;
      const uploaded: string[] = [];
      for (const [brand, label] of [
        ['M4A ', 'x'],
        ['M4B ', 'mp4'],
      ] as const) {
        const response = await api.post(apiUrl(API_PATHS.MEDIA), {
          headers: bearer(token),
          multipart: {
            file: {
              name: `${m4aStem}-${label}.m4a`,
              mimeType: 'audio/mp4',
              buffer: Buffer.concat([uniqueM4a(brand), randomBytes(M4A_TAIL_BYTES)]),
            },
          },
        });
        expect(response.status()).toBe(HTTP.CREATED);
        uploaded.push(((await response.json()) as MediaItem).fileName);
      }
      const [mp3] = await findByStem(STEM).then((items) =>
        items.filter((item) => item.fileName.endsWith('.mp3') && !item.fileName.includes('-fake')),
      );

      await page.goto('/media');
      const typeFilter = page.getByRole('combobox', { name: copy.filters.mimeType });
      const m4aLabel = copy.filters.mimeOptions['audio/x-m4a'];
      await expect(typeFilter.locator('option', { hasText: /M4A/ })).toHaveCount(1);
      await expect(typeFilter.locator('option', { hasText: /M4A/ })).toHaveText(m4aLabel);
      await typeFilter.selectOption({ label: m4aLabel });
      await page.getByRole('searchbox', { name: copy.filters.search }).fill(STEM);
      for (const fileName of uploaded) {
        await expect(page.getByText(fileName, { exact: true })).toBeVisible();
      }
      if (mp3) await expect(page.getByText(mp3.fileName, { exact: true })).toHaveCount(0);

      await page.goto('/media?mimeType=audio/mp4');
      await expect(typeFilter).toHaveValue('');
    });

    test('a text file named .mp3 is refused in the dialog', async () => {
      consoleProblems.length = 0; // the sign-in probe answers 401 before the session exists
      await page.goto('/media');
      // Narrow the list to this run's rows: media left by other specs may have broken thumbnails.
      const search = page.getByRole('searchbox', { name: copy.filters.search });
      await search.fill(STEM);
      await expect(page.getByText(`${STEM}-doc`).first()).toBeVisible();
      consoleProblems.length = 0;
      await page.getByRole('button', { name: copy.upload, exact: true }).click();
      await dialog()
        .getByTestId('upload-dialog-input')
        .setInputFiles({
          name: `${STEM}-fake.mp3`,
          mimeType: 'text/plain',
          buffer: Buffer.from('not audio'),
        });
      await expect(dialog().getByText(copy.errors.unsupportedType)).toBeVisible();
      expect(consoleProblems).toEqual([]);
    });
  },
);
