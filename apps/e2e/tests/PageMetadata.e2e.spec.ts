import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import { ADMIN_COPY, contentListPath } from '../src/Apps.contract';
import { HTTP } from '../src/E2e.constants';
import { e2eEnv } from '../src/E2e.env';
import { contentSaveButton, fieldByLabel } from '../src/Locators.fixture';
import { publishSingleDocument, type RestoreDocument } from '../src/PublishedDocument.fixture';
import { bearer, ownerApiToken, signInAsOwner } from '../src/Session.fixture';
import { writeSeedContentFiles } from '../src/SmokeDatabase.client';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });

const PAGE_SLUG = 'page-about-me';
const PAGE_PATH = '/about-me';
const HEAD_SETTLE_TIMEOUT_MS = 30_000;
const HEAD_POLL_INTERVALS_MS = [500, 1000, 2000];
/** A text no default or refusal message can hold, so an echo of it is found at once. */
const ECHO_MARKER = 'zz-echo-marker-7f3a';
/** The path the API names for any refusal inside the `metadata` value (CM-18). */
const METADATA_PATH = 'values.metadata';
const GROUP_LABEL = 'Page metadata';
const FORM_TITLE = 'Form page title';
const copy = ADMIN_COPY.content;
const metadataCopy = copy.pageMetadata;
const OFF_PRODUCTION_ROBOTS = 'noindex, nofollow';

const STORED_METADATA = {
  title: 'Stored page title',
  description: 'Stored page description.',
  canonical: '/about-me/stored-canonical',
  noindex: true,
  openGraph: { title: 'Stored share title', description: 'Stored share description.' },
};

interface SingleRecord {
  version: number;
  values: Record<string, unknown>;
  components: Record<string, unknown>;
}

interface HeadTags {
  title: string;
  description: string | null;
  canonical: string | null;
  robots: string | null;
  ogTitle: string | null;
}

/** The refusals the API answers 400 for, each with the key path its answer must name. */
const REFUSED_VALUES: { name: string; metadata: object; path: string }[] = [
  { name: 'an unknown key', metadata: { [`unknown${ECHO_MARKER}`]: 1 }, path: METADATA_PATH },
  {
    name: 'a `//host` canonical',
    metadata: { canonical: `//${ECHO_MARKER}.test` },
    path: METADATA_PATH,
  },
  {
    name: 'an `http:` image address',
    metadata: { image: { url: `http://${ECHO_MARKER}.test/a.png` } },
    path: METADATA_PATH,
  },
  {
    name: 'a line break in the title',
    metadata: { title: `a\n${ECHO_MARKER}` },
    path: METADATA_PATH,
  },
];

/**
 * apps/web `/about-me` head tags and the `metadata` field of the `page-about-me` type (CM-18, WEB-16):
 * a stored value shows in its tags, a refused value is never stored and the page keeps the code default.
 * The spec owns the content it changes and puts the type back as it was (ADR 0037).
 */
test.describe(
  'page metadata of the about me page type',
  { tag: ['@web', '@cms-api', '@public-site'] },
  () => {
    test.describe.configure({ mode: 'serial', retries: 0 });

    let token = '';
    let originalDraft: SingleRecord | null = null;
    let originalPublished: SingleRecord | null = null;
    let seedRestore: RestoreDocument | null = null;
    let workDir = '';
    let defaultHead: HeadTags;

    const singleUrl = (suffix = ''): string =>
      `${apiUrl(API_PATHS.singleDocument(PAGE_SLUG))}${suffix}`;

    const readRecord = async (
      request: APIRequestContext,
      status: 'draft' | 'published',
    ): Promise<SingleRecord | null> => {
      const response = await request.get(`${singleUrl()}?status=${status}`, {
        headers: bearer(token),
      });
      expect(response.status()).toBe(HTTP.OK);
      return ((await response.json()) as { data: SingleRecord | null }).data;
    };

    const saveDraft = (request: APIRequestContext, version: number, tree: object) =>
      request.put(singleUrl(), { headers: bearer(token), data: { version, ...tree } });

    /** Saves `values` (plus `metadata` when given) as the draft and publishes it. */
    const storeAndPublish = async (
      request: APIRequestContext,
      record: SingleRecord,
      metadata: object | null,
    ): Promise<void> => {
      const current = await readRecord(request, 'draft');
      const saved = await saveDraft(request, current?.version ?? record.version, {
        values: { ...record.values, metadata },
        components: record.components,
      });
      expect(saved.status()).toBe(HTTP.OK);
      const { version } = (await saved.json()) as { version: number };
      const published = await request.post(apiUrl(API_PATHS.singleDocumentPublish(PAGE_SLUG)), {
        headers: bearer(token),
        data: { expectedVersion: version },
      });
      expect(published.status()).toBe(HTTP.OK);
    };

    const readHead = async (page: Page): Promise<HeadTags> => {
      await page.goto(`${e2eEnv.webUrl}${PAGE_PATH}`);
      const content = (selector: string) =>
        page.locator(`head ${selector}`).first().getAttribute('content');
      return {
        title: (await page.title()).trim(),
        description: await content('meta[name="description"]'),
        canonical: await page.locator('head link[rel="canonical"]').first().getAttribute('href'),
        robots: await content('meta[name="robots"]'),
        ogTitle: await content('meta[property="og:title"]'),
      };
    };

    const headSettles = async (
      page: Page,
      expected: (head: HeadTags) => boolean,
    ): Promise<HeadTags> => {
      let last = await readHead(page);
      await expect
        .poll(async () => expected((last = await readHead(page))), {
          timeout: HEAD_SETTLE_TIMEOUT_MS,
          intervals: HEAD_POLL_INTERVALS_MS,
        })
        .toBe(true);
      return last;
    };

    test.beforeAll(async ({ request, browser }) => {
      token = await ownerApiToken(request);
      originalDraft = await readRecord(request, 'draft');
      originalPublished = await readRecord(request, 'published');
      if (originalPublished === null) {
        workDir = mkdtempSync(path.join(tmpdir(), 'page-metadata-e2e-'));
        writeSeedContentFiles(workDir);
        const seed = JSON.parse(
          readFileSync(path.join(workDir, 'single', `${PAGE_SLUG}.json`), 'utf8'),
        ) as object;
        seedRestore = await publishSingleDocument(request, token, PAGE_SLUG, seed);
      } else {
        // Start from nothing stored, so the default head is the code default.
        await storeAndPublish(request, originalPublished, null);
      }
      const page = await browser.newPage();
      defaultHead = await readHead(page);
      await page.close();
    });

    test.afterAll(async ({ request }) => {
      if (seedRestore) await seedRestore(request);
      else if (originalPublished) {
        await storeAndPublish(
          request,
          originalPublished,
          originalPublished.values['metadata'] ?? null,
        );
        const draftDiffers =
          originalDraft !== null &&
          JSON.stringify(originalDraft.values) !== JSON.stringify(originalPublished.values);
        if (originalDraft && draftDiffers) {
          const current = await readRecord(request, 'draft');
          await saveDraft(request, current?.version ?? originalDraft.version, {
            values: originalDraft.values,
            components: originalDraft.components,
          });
        }
      }
      if (workDir) rmSync(workDir, { recursive: true, force: true });
    });

    test('with nothing stored the page answers 200 with the code default head', () => {
      expect(defaultHead.title).not.toBe('');
      expect(defaultHead.description).toBeTruthy();
      expect(new URL(defaultHead.canonical ?? '').pathname).toBe(PAGE_PATH);
      expect(defaultHead.robots).toBe(OFF_PRODUCTION_ROBOTS);
      expect(defaultHead.title).not.toBe(STORED_METADATA.title);
    });

    test('a stored value shows in its tags and robots stay off production', async ({
      page,
      request,
    }) => {
      await storeAndPublish(request, (await readRecord(request, 'draft'))!, STORED_METADATA);
      const head = await headSettles(page, (tags) => tags.title === STORED_METADATA.title);
      expect(head.description).toBe(STORED_METADATA.description);
      expect(head.ogTitle).toBe(STORED_METADATA.openGraph.title);
      const canonical = new URL(head.canonical ?? '');
      expect(canonical.pathname).toBe(STORED_METADATA.canonical);
      expect(canonical.origin).toBe(new URL(defaultHead.canonical ?? '').origin);
      expect(head.robots).toBe(OFF_PRODUCTION_ROBOTS);
    });

    test('clearing the value brings the code default back', async ({ page, request }) => {
      await storeAndPublish(request, (await readRecord(request, 'draft'))!, null);
      const head = await headSettles(page, (tags) => tags.title === defaultHead.title);
      expect(head).toEqual(defaultHead);
    });

    for (const refused of REFUSED_VALUES) {
      test(`${refused.name} is refused with 400, the field path and no echo, and nothing is stored`, async ({
        request,
      }) => {
        const before = await readRecord(request, 'draft');
        const response = await saveDraft(request, before!.version, {
          values: { ...before!.values, metadata: refused.metadata },
          components: before!.components,
        });
        expect(response.status()).toBe(HTTP.BAD_REQUEST);
        const body = await response.text();
        expect(body).toContain(refused.path);
        expect(body).not.toContain(ECHO_MARKER);
        const after = await readRecord(request, 'draft');
        expect(after?.values['metadata']).toEqual(before?.values['metadata']);
      });
    }

    test('after the refusals the page still renders 200 with the code default', async ({
      page,
    }) => {
      const head = await readHead(page);
      expect(head).toEqual(defaultHead);
      const response = await page.goto(`${e2eEnv.webUrl}${PAGE_PATH}`);
      expect(response?.status()).toBe(HTTP.OK);
      await expect(page.locator('main h1')).toHaveCount(1);
    });

    test('the cms-admin group saves a value, shows it on reopen, flags a client error and clears', async ({
      page,
      request,
    }) => {
      const openGroup = async (): Promise<void> => {
        await page.goto(contentListPath(PAGE_SLUG));
        await expect(contentSaveButton(page)).toBeVisible();
        const toggle = page.getByRole('button', { name: GROUP_LABEL, exact: true });
        if ((await toggle.getAttribute('aria-expanded')) !== 'true') await toggle.click();
      };
      await signInAsOwner(page);
      await openGroup();

      await fieldByLabel(page, metadataCopy.canonical).fill('https://x/');
      await fieldByLabel(page, metadataCopy.canonical).blur();
      await expect(page.getByText(metadataCopy.problems.notSitePath)).toBeVisible();
      await fieldByLabel(page, metadataCopy.canonical).fill('');

      await fieldByLabel(page, metadataCopy.title).fill(FORM_TITLE);
      await contentSaveButton(page).click();
      await expect(page.getByText(copy.saved).first()).toBeVisible();
      expect((await readRecord(request, 'draft'))?.values['metadata']).toEqual({
        title: FORM_TITLE,
      });

      await openGroup();
      await expect(fieldByLabel(page, metadataCopy.title)).toHaveValue(FORM_TITLE);

      await fieldByLabel(page, metadataCopy.title).fill('');
      await contentSaveButton(page).click();
      await expect(page.getByText(copy.saved).first()).toBeVisible();
      expect((await readRecord(request, 'draft'))?.values['metadata'] ?? null).toBeNull();

      await openGroup();
      await expect(fieldByLabel(page, metadataCopy.title)).toHaveValue('');
    });
  },
);
