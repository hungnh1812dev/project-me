import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import { ADMIN_COPY, contentListPath } from '../src/Apps.contract';
import { HTTP } from '../src/E2e.constants';
import { e2eEnv } from '../src/E2e.env';
import { contentSaveButton, fieldByLabel } from '../src/Locators.fixture';
import {
  publishCollectionDocument,
  publishSingleDocument,
  type RestoreDocument,
} from '../src/PublishedDocument.fixture';
import { bearer, ownerApiToken, signInAsOwner } from '../src/Session.fixture';
import { writeSeedContentFiles } from '../src/SmokeDatabase.client';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });

const PAGE_SLUG = 'page-about-me';
const PAGE_PATH = '/about-me';
const HEAD_SETTLE_TIMEOUT_MS = 30_000;
const HEAD_POLL_INTERVALS_MS = [500, 1000, 2000];
const SITEMAP_POLL = { timeout: HEAD_SETTLE_TIMEOUT_MS, intervals: HEAD_POLL_INTERVALS_MS };
/** A text no default or refusal message can hold, so an echo of it is found at once. */
const ECHO_MARKER = 'zz-echo-marker-7f3a';
/** The path the API names for any refusal inside the `metadata` value (CM-18). */
const METADATA_PATH = 'values.metadata';
const FIELD_LABEL = 'Page metadata';
const FORM_TITLE = 'Form page title';
const copy = ADMIN_COPY.content;
const metadataCopy = copy.pageMetadata;
const OFF_PRODUCTION_ROBOTS = 'noindex, nofollow';
/** Production keeps links followable when the page is hidden (PS-20); a visible page has no robots tag. */
const HIDDEN_PRODUCTION_ROBOTS = 'noindex, follow';
/** Production caches the public data for 180 s, so only the cases below run on a production-mode stack. */
const PRODUCTION_SETTLE_TIMEOUT_MS = 480_000;
const PRODUCTION_TEST_TIMEOUT_MS = 1_200_000;
const PRODUCTION_CASE_PREFIX = 'production mode: ';
const DEFAULT_HEAD_CASE_PREFIX = 'with nothing stored';

/** A case that stores a value and reads it back needs a stack that does not cache (not production mode). */
function skipUnlessProductionCase(isProductionWeb: boolean): void {
  const title = test.info().title;
  const runs =
    title.startsWith(PRODUCTION_CASE_PREFIX) || title.startsWith(DEFAULT_HEAD_CASE_PREFIX);
  test.skip(isProductionWeb && !runs, 'production mode caches the public data for 180 s');
  test.skip(
    !isProductionWeb && title.startsWith(PRODUCTION_CASE_PREFIX),
    'needs a production-mode stack',
  );
}
const ROBOTS_TXT_PATH = '/robots.txt';

/** The web app answers `Allow:` in robots.txt only in production mode (CrawlerFiles spec). */
async function readIsProductionWeb(request: APIRequestContext): Promise<boolean> {
  const response = await request.get(`${e2eEnv.webUrl}${ROBOTS_TXT_PATH}`);
  expect(response.status()).toBe(HTTP.OK);
  return /^Allow:/m.test(await response.text());
}

/** The robots tag a page carries: off production every page is `noindex, nofollow`. */
function expectedRobots(isProductionWeb: boolean, hideSearchEngine: boolean): string | null {
  if (!isProductionWeb) return OFF_PRODUCTION_ROBOTS;
  return hideSearchEngine ? HIDDEN_PRODUCTION_ROBOTS : null;
}

/** The Next.js shaped value (CM-18): every key a head tag below reads. */
const STORED_METADATA = {
  title: 'Stored page title',
  description: 'Stored page description.',
  keywords: ['stored-one', 'stored-two'],
  alternates: { canonical: '/about-me/stored-canonical' },
  openGraph: { title: 'Stored share title', description: 'Stored share description.' },
  twitter: { card: 'summary', title: 'Stored twitter title' },
};
const STORED_KEYWORDS_CONTENT = 'stored-one,stored-two';
/** The keys of the old shape (CM-18): `image`, `canonical` and `noindex` are refused now. */
const OLD_SHAPE_KEYS = [
  { image: { url: '/old.png' } },
  { canonical: '/about-me/old' },
  { noindex: true },
];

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
  keywords: string | null;
  ogTitle: string | null;
  ogDescription: string | null;
  twitterTitle: string | null;
  ogUrl: string | null;
}

/** The head tags of one public path; a tag the page does not carry reads `null` at once. */
async function readHeadAt(page: Page, pathname: string): Promise<HeadTags> {
  await page.goto(`${e2eEnv.webUrl}${pathname}`);
  // `getAttribute` alone waits for an absent tag until the test times out.
  const attribute = async (selector: string, name: string): Promise<string | null> => {
    const tag = page.locator(`head ${selector}`);
    return (await tag.count()) === 0 ? null : tag.first().getAttribute(name);
  };
  const content = (selector: string) => attribute(selector, 'content');
  return {
    title: (await page.title()).trim(),
    description: await content('meta[name="description"]'),
    canonical: await attribute('link[rel="canonical"]', 'href'),
    robots: await content('meta[name="robots"]'),
    keywords: await content('meta[name="keywords"]'),
    ogTitle: await content('meta[property="og:title"]'),
    ogDescription: await content('meta[property="og:description"]'),
    twitterTitle: await content('meta[name="twitter:title"]'),
    ogUrl: await content('meta[property="og:url"]'),
  };
}

/** The refusals the API answers 400 for, each with the key path its answer must name. */
const REFUSED_VALUES: { name: string; metadata: object; path: string }[] = [
  { name: 'an unknown key', metadata: { [`unknown${ECHO_MARKER}`]: 1 }, path: METADATA_PATH },
  ...OLD_SHAPE_KEYS.map((metadata) => ({
    name: `the old key \`${Object.keys(metadata)[0]}\``,
    metadata,
    path: METADATA_PATH,
  })),
  {
    name: 'a `//host` canonical',
    metadata: { alternates: { canonical: `//${ECHO_MARKER}.test` } },
    path: METADATA_PATH,
  },
  {
    name: 'an `http:` image address',
    metadata: { openGraph: { images: [{ url: `http://${ECHO_MARKER}.test/a.png` }] } },
    path: METADATA_PATH,
  },
  {
    name: 'a keywords list over its cap',
    metadata: { keywords: Array.from({ length: 21 }, (_, index) => `k${index}`) },
    path: METADATA_PATH,
  },
  {
    name: 'a twitter card outside the two allowed',
    metadata: { twitter: { card: 'player' } },
    path: METADATA_PATH,
  },
  {
    name: 'a line break in the title',
    metadata: { title: `a\n${ECHO_MARKER}` },
    path: METADATA_PATH,
  },
  {
    name: 'a `robots` key',
    metadata: { robots: { index: false, [`x${ECHO_MARKER}`]: true } },
    path: METADATA_PATH,
  },
  {
    name: 'a `metadataBase` key',
    metadata: { metadataBase: `https://${ECHO_MARKER}.test` },
    path: METADATA_PATH,
  },
  {
    name: 'a `verification` key',
    metadata: { verification: { google: ECHO_MARKER } },
    path: METADATA_PATH,
  },
  { name: 'an `other` key', metadata: { other: { [ECHO_MARKER]: 'x' } }, path: METADATA_PATH },
  {
    name: 'an `icons` key',
    metadata: { icons: { icon: `/${ECHO_MARKER}.png` } },
    path: METADATA_PATH,
  },
  {
    name: 'an `openGraph.url`',
    metadata: { openGraph: { url: `/${ECHO_MARKER}` } },
    path: METADATA_PATH,
  },
  {
    name: 'an `openGraph.type`',
    metadata: { openGraph: { type: ECHO_MARKER } },
    path: METADATA_PATH,
  },
  {
    name: 'an `alternates.languages`',
    metadata: { alternates: { languages: { en: `/${ECHO_MARKER}` } } },
    path: METADATA_PATH,
  },
  {
    name: 'a `twitter.site`',
    metadata: { twitter: { site: `@${ECHO_MARKER}` } },
    path: METADATA_PATH,
  },
  {
    name: 'an image `width`',
    metadata: { openGraph: { images: [{ url: '/a.png', width: 100, alt: ECHO_MARKER }] } },
    path: METADATA_PATH,
  },
  {
    name: 'a `javascript:` image address',
    metadata: { openGraph: { images: [{ url: `javascript:alert('${ECHO_MARKER}')` }] } },
    path: METADATA_PATH,
  },
  {
    name: 'a full-URL canonical',
    metadata: { alternates: { canonical: `https://${ECHO_MARKER}.test/x` } },
    path: METADATA_PATH,
  },
  {
    name: 'a title over 70 characters',
    metadata: { title: `${ECHO_MARKER}${'a'.repeat(70)}` },
    path: METADATA_PATH,
  },
  {
    name: 'a description over 160 characters',
    metadata: { description: `${ECHO_MARKER}${'a'.repeat(160)}` },
    path: METADATA_PATH,
  },
  {
    name: 'an `openGraph.title` over 70 characters',
    metadata: { openGraph: { title: `${ECHO_MARKER}${'a'.repeat(70)}` } },
    path: METADATA_PATH,
  },
  {
    name: 'a `twitter.description` over 160 characters',
    metadata: { twitter: { description: `${ECHO_MARKER}${'a'.repeat(160)}` } },
    path: METADATA_PATH,
  },
  {
    name: 'a keyword over 100 characters',
    metadata: { keywords: [`${ECHO_MARKER}${'a'.repeat(100)}`] },
    path: METADATA_PATH,
  },
  {
    name: 'an `images` list over 4 entries',
    metadata: {
      openGraph: {
        images: Array.from({ length: 5 }, (_, index) => ({ url: `/${ECHO_MARKER}-${index}.png` })),
      },
    },
    path: METADATA_PATH,
  },
  {
    name: 'an image `alt` over 160 characters',
    metadata: {
      openGraph: { images: [{ url: '/a.png', alt: `${ECHO_MARKER}${'a'.repeat(160)}` }] },
    },
    path: METADATA_PATH,
  },
  {
    name: 'a control character in the description',
    metadata: { description: `a\u0000${ECHO_MARKER}` },
    path: METADATA_PATH,
  },
  {
    name: 'a delete character in the title',
    metadata: { title: `a\u007f${ECHO_MARKER}` },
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
    let isProductionWeb = false;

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
      extraValues: Record<string, unknown> = {},
    ): Promise<void> => {
      const current = await readRecord(request, 'draft');
      const saved = await saveDraft(request, current?.version ?? record.version, {
        values: { ...record.values, metadata, ...extraValues },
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

    /** PS-20: on every stack a page with `hideSearchEngine` true is left out of the sitemap. */
    const sitemapListsPage = async (request: APIRequestContext): Promise<boolean> => {
      const response = await request.get(`${new URL(e2eEnv.webUrl).origin}/sitemap.xml`);
      expect(response.status()).toBe(HTTP.OK);
      return (await response.text()).includes(`${PAGE_PATH}</loc>`);
    };

    const readHead = (page: Page): Promise<HeadTags> => readHeadAt(page, PAGE_PATH);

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
      isProductionWeb = await readIsProductionWeb(request);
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

    test.beforeEach(() => {
      skipUnlessProductionCase(isProductionWeb);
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
      expect(defaultHead.robots).toBe(expectedRobots(isProductionWeb, false));
      expect(defaultHead.title).not.toBe(STORED_METADATA.title);
    });

    test('a stored value shows in its tags and robots stay off production', async ({
      page,
      request,
    }) => {
      await storeAndPublish(request, (await readRecord(request, 'draft'))!, STORED_METADATA);
      const head = await headSettles(page, (tags) => tags.title === STORED_METADATA.title);
      expect(head.description).toBe(STORED_METADATA.description);
      expect(head.keywords).toBe(STORED_KEYWORDS_CONTENT);
      expect(head.ogTitle).toBe(STORED_METADATA.openGraph.title);
      expect(head.ogDescription).toBe(STORED_METADATA.openGraph.description);
      expect(head.twitterTitle).toBe(STORED_METADATA.twitter.title);
      const canonical = new URL(head.canonical ?? '');
      expect(canonical.pathname).toBe(STORED_METADATA.alternates.canonical);
      expect(canonical.origin).toBe(new URL(defaultHead.canonical ?? '').origin);
      expect(head.robots).toBe(expectedRobots(isProductionWeb, false));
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
        // The request guard names the path as a list that goes deeper (`["values","metadata","description"]`), the value rules as a dotted string.
        const listStart = JSON.stringify(refused.path.split('.')).slice(0, -1);
        const namesPath = [refused.path, listStart].some((shape) => body.includes(shape));
        expect(namesPath).toBe(true);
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

    test('hideSearchEngine on keeps the page rendering and the robots off production', async ({
      page,
      request,
    }) => {
      await storeAndPublish(request, (await readRecord(request, 'draft'))!, null, {
        hideSearchEngine: true,
      });
      const head = await headSettles(page, (tags) => tags.title === defaultHead.title);
      expect(head.robots).toBe(expectedRobots(isProductionWeb, true));
      const response = await page.goto(`${e2eEnv.webUrl}${PAGE_PATH}`);
      expect(response?.status()).toBe(HTTP.OK);
      await expect.poll(() => sitemapListsPage(request), SITEMAP_POLL).toBe(false);
      await storeAndPublish(request, (await readRecord(request, 'draft'))!, null, {
        hideSearchEngine: false,
      });
      await expect.poll(() => sitemapListsPage(request), SITEMAP_POLL).toBe(true);
    });

    test('the cms-admin JSON editor saves a value, shows it on reopen, flags a client error and clears', async ({
      page,
      request,
    }) => {
      const metadataField = () => fieldByLabel(page, FIELD_LABEL);
      const openField = async (): Promise<void> => {
        await page.goto(contentListPath(PAGE_SLUG));
        await expect(contentSaveButton(page)).toBeVisible();
        await expect(metadataField()).toBeVisible();
      };
      await signInAsOwner(page);
      await openField();

      await metadataField().fill('{"alternates":{"canonical":"https://x/"}}');
      await metadataField().blur();
      await expect(
        page.getByText(metadataCopy.problems.notSitePath('alternates.canonical')),
      ).toBeVisible();

      await metadataField().fill('{"image":{"url":"/old.png"}}');
      await metadataField().blur();
      await expect(page.getByText(metadataCopy.problems.unknownKey('image'))).toBeVisible();

      await metadataField().fill(JSON.stringify({ title: FORM_TITLE }));
      await contentSaveButton(page).click();
      await expect(page.getByText(copy.saved).first()).toBeVisible();
      expect((await readRecord(request, 'draft'))?.values['metadata']).toEqual({
        title: FORM_TITLE,
      });

      await openField();
      expect(JSON.parse(await metadataField().inputValue())).toEqual({ title: FORM_TITLE });

      await metadataField().fill('');
      await contentSaveButton(page).click();
      await expect(page.getByText(copy.saved).first()).toBeVisible();
      expect((await readRecord(request, 'draft'))?.values['metadata'] ?? null).toBeNull();

      await openField();
      await expect(metadataField()).toHaveValue('');
    });

    // CM-18 / WEB-16 / Q-PMJ1: a stored `openGraph` without `images` leaves the page with no share image.
    test('a stored openGraph without images leaves the page with no og:image and no twitter:image', async ({
      page,
      request,
    }) => {
      await storeAndPublish(request, (await readRecord(request, 'draft'))!, {
        openGraph: { title: 'Stored share title only' },
      });
      await headSettles(page, (tags) => tags.ogTitle === 'Stored share title only');
      const imageTags = await page
        .locator('head meta[property="og:image"], head meta[name="twitter:image"]')
        .evaluateAll((nodes) => nodes.map((node) => node.getAttribute('content')));
      expect(imageTags).toEqual([]);
      await storeAndPublish(request, (await readRecord(request, 'draft'))!, null);
    });
  },
);

const HEADER_SLUG = 'header';
const STATUS_SLUG = 'page-status';
const STATUS_PATH = '/status';
const PROJECT_SLUG = 'page-project';
const PROJECT_NAME = 'Metadata Spec Project';
const PROJECT_SORT_ORDER = 98;
const TYPE_TEST_TIMEOUT_MS = 120_000;
const UNKNOWN_PATH = '/zz-page-metadata-no-such-page';
const CV_PATH = '/cv';
const SITE_LAYER = { title: 'Site layer title', description: 'Site layer description.' };
const STATUS_OWN_TITLE = 'Status own title';
const HOSTILE_TITLE = '</title><script id="zz">1</script>"><b>';
const HOSTILE_DESCRIPTION = '"><img src=x onerror=alert(1)>&amp;';

/** The six types that hold `metadata` (CM-18) with the public path each one is read for. */
const METADATA_TYPES: { slug: string; path: string; isCollection: boolean }[] = [
  { slug: HEADER_SLUG, path: '/', isCollection: false },
  { slug: STATUS_SLUG, path: STATUS_PATH, isCollection: false },
  { slug: PAGE_SLUG, path: PAGE_PATH, isCollection: false },
  { slug: 'page-projects', path: '/about-me/projects', isCollection: false },
  { slug: 'page-project-personal', path: '/about-me/personal', isCollection: false },
  { slug: PROJECT_SLUG, path: '/about-me/projects', isCollection: true },
];

/** Each allowed key of CM-18, stored alone and read back from its tags. */
const ALLOWED_KEYS: {
  key: string;
  metadata: (basePath: string) => object;
  expectTags: (head: HeadTags, basePath: string, defaultHead: HeadTags) => void;
}[] = [
  {
    key: 'title',
    metadata: () => ({ title: 'Typed title' }),
    expectTags: (head) => expect(head.title).toBe('Typed title'),
  },
  {
    key: 'description',
    metadata: () => ({ description: 'Typed description.' }),
    expectTags: (head) => expect(head.description).toBe('Typed description.'),
  },
  {
    key: 'keywords',
    metadata: () => ({ keywords: ['typed-one', 'typed-two'] }),
    expectTags: (head) => expect(head.keywords).toBe('typed-one,typed-two'),
  },
  {
    key: 'openGraph',
    metadata: () => ({
      openGraph: { title: 'Typed share title', description: 'Typed share text.' },
    }),
    expectTags: (head) => {
      expect(head.ogTitle).toBe('Typed share title');
      expect(head.ogDescription).toBe('Typed share text.');
    },
  },
  {
    key: 'twitter',
    metadata: () => ({ twitter: { card: 'summary', title: 'Typed twitter title' } }),
    expectTags: (head) => expect(head.twitterTitle).toBe('Typed twitter title'),
  },
  {
    key: 'alternates.canonical',
    metadata: (basePath) => ({ alternates: { canonical: `${basePath}/typed-canonical` } }),
    expectTags: (head, basePath, defaultHead) => {
      const canonical = new URL(head.canonical ?? '');
      expect(canonical.pathname).toBe(`${basePath}/typed-canonical`);
      expect(canonical.origin).toBe(new URL(defaultHead.canonical ?? '').origin);
      expect(head.ogUrl).toBe(head.canonical);
    },
  },
];

/**
 * The `metadata` field on all six types (CM-18, WEB-16, PS-20, AM-21): each allowed key shows in its
 * tags, removing it brings the code default back, `hideSearchEngine` leaves the sitemap and returns,
 * the `header.metadata` layer reaches `/status`, the CV and not-found pages take only the root title
 * and description, and hostile text shows escaped. Every value changed is put back in `afterAll`.
 */
test.describe(
  'page metadata of the six types',
  { tag: ['@web', '@cms-api', '@public-site'] },
  () => {
    test.describe.configure({ mode: 'serial', retries: 0 });
    test.setTimeout(TYPE_TEST_TIMEOUT_MS);

    interface Original {
      published: SingleRecord | null;
      draft: SingleRecord | null;
    }
    let token = '';
    let workDir = '';
    const originals = new Map<string, Original>();
    const seedRestores: RestoreDocument[] = [];
    let projectId = '';
    let defaultsProjectId = '';
    let isProductionWeb = false;
    let projectRestore: RestoreDocument | null = null;
    const defaults = new Map<string, HeadTags>();

    const singleUrlOf = (slug: string): string => apiUrl(API_PATHS.singleDocument(slug));
    const publicPath = (type: (typeof METADATA_TYPES)[number]): string =>
      type.isCollection ? `${type.path}/${projectId}` : type.path;
    /** A project is made again on each store, so its stored canonical sits beside its list, never on its id. */
    const basePathOf = (type: (typeof METADATA_TYPES)[number]): string =>
      type.isCollection ? type.path : type.path === '/' ? '' : type.path;

    const readSingle = async (
      request: APIRequestContext,
      slug: string,
      status: 'draft' | 'published',
    ): Promise<SingleRecord | null> => {
      const response = await request.get(`${singleUrlOf(slug)}?status=${status}`, {
        headers: bearer(token),
      });
      expect(response.status()).toBe(HTTP.OK);
      return ((await response.json()) as { data: SingleRecord | null }).data;
    };

    const storeSingle = async (
      request: APIRequestContext,
      slug: string,
      metadata: object | null,
      extraValues: Record<string, unknown>,
    ): Promise<void> => {
      const base = (await readSingle(request, slug, 'draft')) ?? originals.get(slug)?.published;
      expect(base, `${slug} has a document`).toBeTruthy();
      const saved = await request.put(singleUrlOf(slug), {
        headers: bearer(token),
        data: {
          version: base!.version,
          values: { ...base!.values, metadata, ...extraValues },
          components: base!.components,
        },
      });
      expect(saved.status()).toBe(HTTP.OK);
      const { version } = (await saved.json()) as { version: number };
      const published = await request.post(apiUrl(API_PATHS.singleDocumentPublish(slug)), {
        headers: bearer(token),
        data: { expectedVersion: version },
      });
      expect(published.status()).toBe(HTTP.OK);
    };

    /** A collection document has no in-place helper here: the project is created again with the value. */
    const storeProject = async (
      request: APIRequestContext,
      metadata: object | null,
      extraValues: Record<string, unknown>,
    ): Promise<void> => {
      if (projectRestore) await projectRestore(request);
      const created = await publishCollectionDocument(request, token, PROJECT_SLUG, {
        values: { name: PROJECT_NAME, sortOrder: PROJECT_SORT_ORDER, metadata, ...extraValues },
        components: {},
      });
      projectId = created.documentId;
      projectRestore = created.restore;
    };

    const store = (
      request: APIRequestContext,
      type: (typeof METADATA_TYPES)[number],
      metadata: object | null,
      extraValues: Record<string, unknown> = {},
    ): Promise<void> =>
      type.isCollection
        ? storeProject(request, metadata, extraValues)
        : storeSingle(request, type.slug, metadata, extraValues);

    const settles = async (
      page: Page,
      pathname: string,
      expected: (head: HeadTags) => boolean,
    ): Promise<HeadTags> => {
      let last = await readHeadAt(page, pathname);
      await expect
        .poll(async () => expected((last = await readHeadAt(page, pathname))), {
          timeout: HEAD_SETTLE_TIMEOUT_MS,
          intervals: HEAD_POLL_INTERVALS_MS,
        })
        .toBe(true);
      return last;
    };

    const sitemapLists = async (request: APIRequestContext, pathname: string): Promise<boolean> => {
      const response = await request.get(`${new URL(e2eEnv.webUrl).origin}/sitemap.xml`);
      expect(response.status()).toBe(HTTP.OK);
      const escaped = pathname.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const pattern =
        pathname === '/' ? '<loc>https?://[^/<]+/?</loc>' : `<loc>[^<]*${escaped}</loc>`;
      return new RegExp(pattern).test(await response.text());
    };

    test.beforeAll(async ({ request, browser }) => {
      isProductionWeb = await readIsProductionWeb(request);
      token = await ownerApiToken(request);
      workDir = mkdtempSync(path.join(tmpdir(), 'page-metadata-types-e2e-'));
      writeSeedContentFiles(workDir);
      for (const type of METADATA_TYPES.filter((candidate) => !candidate.isCollection)) {
        const published = await readSingle(request, type.slug, 'published');
        const draft = await readSingle(request, type.slug, 'draft');
        if (published === null) {
          const seed = JSON.parse(
            readFileSync(path.join(workDir, 'single', `${type.slug}.json`), 'utf8'),
          ) as object;
          seedRestores.push(await publishSingleDocument(request, token, type.slug, seed));
        } else {
          originals.set(type.slug, { published, draft });
        }
      }
      for (const type of METADATA_TYPES) {
        await store(request, type, null, type.isCollection ? {} : { hideSearchEngine: false });
      }
      const page = await browser.newPage();
      for (const type of METADATA_TYPES) {
        defaults.set(type.slug, await readHeadAt(page, publicPath(type)));
      }
      defaultsProjectId = projectId;
      await page.close();
    });

    test.beforeEach(() => {
      skipUnlessProductionCase(isProductionWeb);
    });

    test.afterAll(async ({ request }) => {
      if (projectRestore) await projectRestore(request);
      for (const restore of seedRestores.reverse()) await restore(request);
      for (const [slug, { published, draft }] of originals) {
        if (!published) continue;
        await storeSingle(
          request,
          slug,
          (published.values['metadata'] as object | null | undefined) ?? null,
          { hideSearchEngine: published.values['hideSearchEngine'] ?? false },
        );
        if (draft && JSON.stringify(draft.values) !== JSON.stringify(published.values)) {
          const current = await readSingle(request, slug, 'draft');
          await request.put(singleUrlOf(slug), {
            headers: bearer(token),
            data: {
              version: current?.version ?? draft.version,
              values: draft.values,
              components: draft.components,
            },
          });
        }
      }
      if (workDir) rmSync(workDir, { recursive: true, force: true });
    });

    for (const type of METADATA_TYPES) {
      test.describe(`type ${type.slug}`, () => {
        test('with nothing stored the page keeps its code default head on WEB_ORIGIN', () => {
          const head = defaults.get(type.slug)!;
          expect(head.title).not.toBe('');
          const canonical = new URL(head.canonical ?? '');
          expect(canonical.pathname).toBe(publicPath(type));
          expect(head.ogUrl).toBe(head.canonical);
          expect(head.robots).toBe(expectedRobots(isProductionWeb, false));
        });

        for (const allowed of ALLOWED_KEYS) {
          test(`a stored ${allowed.key} shows in its tags`, async ({ page, request }) => {
            const defaultHead = defaults.get(type.slug)!;
            await store(request, type, allowed.metadata(basePathOf(type)));
            const head = await settles(
              page,
              publicPath(type),
              (tags) => tags.title !== null && JSON.stringify(tags) !== JSON.stringify(defaultHead),
            );
            allowed.expectTags(head, basePathOf(type), defaultHead);
            expect(head.robots).toBe(expectedRobots(isProductionWeb, false));
          });
        }

        test('removing the value brings the code default back', async ({ page, request }) => {
          const defaultHead = defaults.get(type.slug)!;
          await store(request, type, ALLOWED_KEYS[0]!.metadata(basePathOf(type)));
          await settles(page, publicPath(type), (tags) => tags.title === 'Typed title');
          await store(request, type, null);
          const head = await settles(
            page,
            publicPath(type),
            (tags) => tags.title === defaultHead.title,
          );
          // the project is created again on each store, so its id in the address changes
          const sameDefault = JSON.parse(
            JSON.stringify(defaultHead).replaceAll(defaultsProjectId, projectId),
          ) as HeadTags;
          expect(head).toEqual(sameDefault);
        });

        test('hideSearchEngine true leaves the page out of the sitemap and false brings it back', async ({
          page,
          request,
        }) => {
          await store(request, type, null, { hideSearchEngine: true });
          await expect
            .poll(() => sitemapLists(request, publicPath(type)), SITEMAP_POLL)
            .toBe(false);
          const hidden = await settles(
            page,
            publicPath(type),
            (tags) => tags.robots === expectedRobots(isProductionWeb, true),
          );
          expect(hidden.robots).toBe(expectedRobots(isProductionWeb, true));
          const response = await page.goto(`${e2eEnv.webUrl}${publicPath(type)}`);
          expect(response?.status()).toBe(HTTP.OK);
          await store(request, type, null, { hideSearchEngine: false });
          await expect.poll(() => sitemapLists(request, publicPath(type)), SITEMAP_POLL).toBe(true);
          const visible = await settles(
            page,
            publicPath(type),
            (tags) => tags.robots === expectedRobots(isProductionWeb, false),
          );
          expect(visible.robots).toBe(expectedRobots(isProductionWeb, false));
        });
      });
    }

    test(`${PRODUCTION_CASE_PREFIX}hideSearchEngine gives noindex, follow and leaves the sitemap; false brings both back`, async ({
      page,
      request,
    }) => {
      test.setTimeout(PRODUCTION_TEST_TIMEOUT_MS);
      const type = METADATA_TYPES.find((candidate) => candidate.slug === STATUS_SLUG)!;
      const slow = { timeout: PRODUCTION_SETTLE_TIMEOUT_MS, intervals: [10_000] };
      const robotsOf = async () => (await readHeadAt(page, publicPath(type))).robots;
      await store(request, type, null, { hideSearchEngine: true });
      await expect.poll(robotsOf, slow).toBe(HIDDEN_PRODUCTION_ROBOTS);
      await expect.poll(() => sitemapLists(request, publicPath(type)), slow).toBe(false);
      const hidden = await readHeadAt(page, publicPath(type));
      expect(hidden.robots).not.toContain('nofollow');
      expect(new URL(hidden.canonical ?? '').origin).toBe(new URL(e2eEnv.webUrl).origin);
      await store(request, type, null, { hideSearchEngine: false });
      await expect.poll(robotsOf, slow).toBeNull();
      await expect.poll(() => sitemapLists(request, publicPath(type)), slow).toBe(true);
    });

    test.describe('the site layer and the pages without a field', () => {
      const statusType = METADATA_TYPES.find((type) => type.slug === STATUS_SLUG)!;
      const headerType = METADATA_TYPES.find((type) => type.slug === HEADER_SLUG)!;

      test('header.metadata reaches /status as a layer and its canonical stays on /', async ({
        page,
        request,
      }) => {
        await store(request, headerType, {
          ...SITE_LAYER,
          alternates: { canonical: '/site-canonical' },
        });
        const head = await settles(page, STATUS_PATH, (tags) => tags.title === SITE_LAYER.title);
        expect(head.description).toBe(SITE_LAYER.description);
        expect(new URL(head.canonical ?? '').pathname).toBe(STATUS_PATH);
        await store(request, statusType, { title: STATUS_OWN_TITLE });
        const own = await settles(page, STATUS_PATH, (tags) => tags.title === STATUS_OWN_TITLE);
        expect(own.description).toBe(SITE_LAYER.description);
        await store(request, statusType, null);
        await store(request, headerType, null);
      });

      test('the CV and not-found pages take only the root title and description', async ({
        page,
        request,
      }) => {
        await store(request, headerType, SITE_LAYER);
        for (const pathname of [CV_PATH, UNKNOWN_PATH]) {
          const head = await settles(page, pathname, (tags) => tags.title === SITE_LAYER.title);
          expect(head.description, pathname).toBe(SITE_LAYER.description);
          expect(head.canonical, pathname).toBeNull();
          expect(head.ogTitle, pathname).toBeNull();
        }
        const cv = await readHeadAt(page, CV_PATH);
        expect(cv.robots).toContain('noindex');
        await store(request, headerType, null);
      });

      test('hostile text shows only as escaped text in the head and the page answers 200', async ({
        page,
        request,
      }) => {
        await store(request, statusType, {
          title: HOSTILE_TITLE,
          description: HOSTILE_DESCRIPTION,
          openGraph: { title: HOSTILE_TITLE },
        });
        const head = await settles(page, STATUS_PATH, (tags) => tags.title === HOSTILE_TITLE);
        expect(head.description).toBe(HOSTILE_DESCRIPTION);
        expect(head.ogTitle).toBe(HOSTILE_TITLE);
        await expect(page.locator('#zz')).toHaveCount(0);
        const response = await request.get(`${e2eEnv.webUrl}${STATUS_PATH}`);
        expect(response.status()).toBe(HTTP.OK);
        const html = await response.text();
        expect(html).not.toContain('<script id="zz">');
        expect(html).not.toContain('<img src=x onerror');
        await store(request, statusType, null);
      });
    });
  },
);
