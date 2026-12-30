import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { expect, test, type APIRequestContext } from '@playwright/test';

import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import { HTTP } from '../src/E2e.constants';
import { e2eEnv } from '../src/E2e.env';
import {
  emptySingleType,
  publishCollectionDocument,
  publishSingleDocument,
  type RestoreDocument,
} from '../src/PublishedDocument.fixture';
import { bearer, ownerApiToken } from '../src/Session.fixture';
import { writeSeedContentFiles } from '../src/SmokeDatabase.client';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });

const ROBOTS_PATH = '/robots.txt';
const SITEMAP_PATH = '/sitemap.xml';
const FAVICON_PATH = '/favicon.ico';
const APP_ICON_PNG_PATHS = ['/icon.png', '/apple-touch-icon.png'];
const CRAWLER_CACHE_CONTROL = 'public, max-age=3600';
const NONCE_CSP_MARKER = "'nonce-";
const ALWAYS_PUBLIC_PATHS = ['/', '/status'];
// The sitemap lists an About me page only while it answers 200 (AM-11); the order is the source order.
const ABOUT_ME_PATH = '/about-me';
const PROJECTS_PATH = '/about-me/projects';
const PERSONAL_PATH = '/about-me/personal';
const ABOUT_ME_PATHS = [ABOUT_ME_PATH, PROJECTS_PATH, PERSONAL_PATH];
const ABOUT_ME_SLUG = 'page-about-me';
const PROJECTS_SLUG = 'page-projects';
const PERSONAL_SLUG = 'page-project-personal';
const PROJECT_SLUG = 'page-project';
const SINGLE_SLUGS = [ABOUT_ME_SLUG, PROJECTS_SLUG, PERSONAL_SLUG];
const SITEMAP_PROJECT_NAME = 'Sitemap E2E Project';
const SITEMAP_PROJECT_SORT_ORDER = 998;
const ICON_CONTENT_TYPE = /^image\/(x-icon|vnd\.microsoft\.icon)/;
const SITEMAP_LOC = /<loc>([^<]+)<\/loc>/g;

const webOrigin = new URL(e2eEnv.webUrl).origin;

const locsOf = (sitemapXml: string): string[] =>
  [...sitemapXml.matchAll(SITEMAP_LOC)].map((match) => match[1] ?? '');

async function sitemapPaths(request: APIRequestContext): Promise<string[]> {
  const response = await request.get(`${webOrigin}${SITEMAP_PATH}`);
  expect(response.status()).toBe(HTTP.OK);
  return locsOf(await response.text()).map((url) => new URL(url).pathname);
}

async function statusOf(request: APIRequestContext, pagePath: string): Promise<number> {
  return (await request.get(`${webOrigin}${pagePath}`)).status();
}

/**
 * public-site PS-4 (criterion 28): the crawler files of the web app and the admin host's robots.txt.
 * The robots rules follow the stack: production on the smoke stack, `Disallow: /` on the dev stack.
 * Read-only GETs, no state changes.
 */
test.describe('crawler files', { tag: ['@public-site', '@web', '@cms-admin'] }, () => {
  test('robots.txt answers 200 as text with the stack rules and the sitemap URL', async ({
    request,
  }) => {
    const response = await request.get(`${webOrigin}${ROBOTS_PATH}`);

    expect(response.status()).toBe(HTTP.OK);
    expect(response.headers()['content-type']).toContain('text/plain');
    expect(response.headers()['cache-control']).toBe(CRAWLER_CACHE_CONTROL);
    expect(response.headers()['content-security-policy'] ?? '').not.toContain(NONCE_CSP_MARKER);
    const body = await response.text();
    expect(body).toMatch(/^User-Agent: \*$/im);
    expect(body).toContain(`Sitemap: ${webOrigin}${SITEMAP_PATH}`);
    // The smoke stack runs `staging` by default and `production` with SMOKE_WEB_PRODUCTION=1.
    if (/^Allow:/m.test(body)) {
      expect(body).toMatch(/^Allow: \/$/m);
      expect(body).toMatch(/^Disallow: \/api\/$/m);
    } else {
      expect(body).toMatch(/^Disallow: \/$/m);
    }
  });

  test('sitemap.xml lists / and /status first as absolute URLs and every listed URL answers 200', async ({
    request,
  }) => {
    const response = await request.get(`${webOrigin}${SITEMAP_PATH}`);

    expect(response.status()).toBe(HTTP.OK);
    expect(response.headers()['content-type']).toContain('application/xml');
    expect(response.headers()['cache-control']).toBe(CRAWLER_CACHE_CONTROL);
    expect(response.headers()['content-security-policy'] ?? '').not.toContain(NONCE_CSP_MARKER);
    const body = await response.text();
    expect(body).not.toContain('lastmod');
    const urls = locsOf(body);
    expect(urls.slice(0, ALWAYS_PUBLIC_PATHS.length)).toEqual(
      ALWAYS_PUBLIC_PATHS.map((pagePath) => `${webOrigin}${pagePath}`),
    );
    expect(new Set(urls).size).toBe(urls.length);
    for (const url of urls) {
      expect(url.startsWith(`${webOrigin}/`), url).toBe(true);
      expect((await request.get(url)).status(), url).toBe(HTTP.OK);
    }
  });

  test('favicon.ico answers 200 as an icon without the nonce CSP', async ({ request }) => {
    const response = await request.get(`${webOrigin}${FAVICON_PATH}`);

    expect(response.status()).toBe(HTTP.OK);
    expect(response.headers()['content-type']).toMatch(ICON_CONTENT_TYPE);
    expect(response.headers()['content-security-policy'] ?? '').not.toContain(NONCE_CSP_MARKER);
  });

  test('the app icon PNGs answer 200 as images on both hosts, without the nonce CSP on web', async ({
    request,
  }) => {
    for (const path of [FAVICON_PATH, ...APP_ICON_PNG_PATHS]) {
      const webResponse = await request.get(`${webOrigin}${path}`);
      const adminResponse = await request.get(`${e2eEnv.adminUrl}${path}`);

      expect(webResponse.status()).toBe(HTTP.OK);
      expect(webResponse.headers()['content-type']).toMatch(/^image\//);
      expect(webResponse.headers()['content-security-policy'] ?? '').not.toContain(
        NONCE_CSP_MARKER,
      );
      expect(adminResponse.status()).toBe(HTTP.OK);
      expect(adminResponse.headers()['content-type']).toMatch(/^image\//);
      expect(await adminResponse.body()).toEqual(await webResponse.body());
    }
  });

  test('a page and an unknown path next to the crawler files keep the nonce CSP', async ({
    request,
  }) => {
    const page = await request.get(`${webOrigin}/`);
    const unknown = await request.get(`${webOrigin}${ROBOTS_PATH}x`);

    expect(page.headers()['content-security-policy']).toContain(NONCE_CSP_MARKER);
    expect(unknown.status()).toBe(HTTP.NOT_FOUND);
    expect(unknown.headers()['content-security-policy']).toContain(NONCE_CSP_MARKER);
  });

  test('the admin host robots.txt disallows every crawler', async ({ request }) => {
    const response = await request.get(`${e2eEnv.adminUrl}${ROBOTS_PATH}`);

    expect(response.status()).toBe(HTTP.OK);
    expect(response.headers()['content-type']).toContain('text/plain');
    const lines = (await response.text())
      .split('\n')
      .map((line) => line.trim())
      .filter((line) => line !== '');
    expect(lines).toEqual(['User-agent: *', 'Disallow: /']);
  });
});

/**
 * about-me AM-11 (criterion 28): the sitemap and the pages never disagree. Each case changes the
 * content of one page, reads the sitemap and the page, and puts the content back. Content the stack
 * already publishes is never touched except by the case that empties it, which restores it.
 */
test.describe('sitemap follows publication', { tag: ['@public-site', '@web', '@cms-api'] }, () => {
  test.describe.configure({ mode: 'serial', retries: 0 });

  const restores: RestoreDocument[] = [];
  let ownerToken = '';
  let projectId = '';
  let projectPath = '';
  let workDir = '';

  const isPublishedSingle = async (request: APIRequestContext, slug: string): Promise<boolean> => {
    const response = await request.get(
      `${apiUrl(API_PATHS.singleDocument(slug))}?status=published`,
      { headers: bearer(ownerToken) },
    );
    expect(response.status()).toBe(HTTP.OK);
    return ((await response.json()) as { data: unknown }).data !== null;
  };

  const unpublishProject = async (request: APIRequestContext): Promise<void> => {
    const response = await request.post(
      apiUrl(API_PATHS.collectionDocumentUnpublish(PROJECT_SLUG, projectId)),
      { headers: bearer(ownerToken) },
    );
    expect(response.status(), await response.text()).toBeLessThan(HTTP.BAD_REQUEST);
  };

  test.beforeAll(async ({ request }) => {
    workDir = mkdtempSync(path.join(tmpdir(), 'sitemap-e2e-'));
    writeSeedContentFiles(workDir);
    ownerToken = await ownerApiToken(request);
    for (const slug of SINGLE_SLUGS) {
      if (await isPublishedSingle(request, slug)) continue;
      const seed = JSON.parse(
        readFileSync(path.join(workDir, 'single', `${slug}.json`), 'utf8'),
      ) as object;
      restores.push(await publishSingleDocument(request, ownerToken, slug, seed));
    }
    const project = await publishCollectionDocument(request, ownerToken, PROJECT_SLUG, {
      values: { name: SITEMAP_PROJECT_NAME, sortOrder: SITEMAP_PROJECT_SORT_ORDER },
      components: {},
    });
    restores.push(project.restore);
    projectId = project.documentId;
    projectPath = `${PROJECTS_PATH}/${projectId}`;
  });

  test.afterAll(async ({ request }) => {
    for (const restore of restores.reverse()) await restore(request);
    if (workDir) rmSync(workDir, { recursive: true, force: true });
  });

  test('published About me pages and a published project are listed after / and /status, and answer 200', async ({
    request,
  }) => {
    const paths = await sitemapPaths(request);

    expect(paths.slice(0, ALWAYS_PUBLIC_PATHS.length)).toEqual(ALWAYS_PUBLIC_PATHS);
    expect(paths).toEqual(expect.arrayContaining([...ABOUT_ME_PATHS, projectPath]));
    expect(paths.indexOf(ABOUT_ME_PATH)).toBeLessThan(paths.indexOf(PROJECTS_PATH));
    expect(paths.indexOf(PROJECTS_PATH)).toBeLessThan(paths.indexOf(PERSONAL_PATH));
    expect(paths.indexOf(PERSONAL_PATH)).toBeLessThan(paths.indexOf(projectPath));
    for (const listed of [...ABOUT_ME_PATHS, projectPath]) {
      expect(await statusOf(request, listed), listed).toBe(HTTP.OK);
    }
  });

  for (const { slug, pagePath } of [
    { slug: ABOUT_ME_SLUG, pagePath: ABOUT_ME_PATH },
    { slug: PROJECTS_SLUG, pagePath: PROJECTS_PATH },
    { slug: PERSONAL_SLUG, pagePath: PERSONAL_PATH },
  ]) {
    test(`${pagePath} leaves the sitemap while ${slug} is not published and comes back when it is`, async ({
      request,
    }) => {
      const restore = await emptySingleType(request, ownerToken, slug);
      try {
        const paths = await sitemapPaths(request);
        expect(await statusOf(request, pagePath)).toBe(HTTP.NOT_FOUND);
        expect(paths).not.toContain(pagePath);
        expect(paths.slice(0, ALWAYS_PUBLIC_PATHS.length)).toEqual(ALWAYS_PUBLIC_PATHS);
        // Every other published page stays listed.
        expect(paths).toEqual(
          expect.arrayContaining([...ABOUT_ME_PATHS.filter((other) => other !== pagePath)]),
        );
        expect(paths).toContain(projectPath);
      } finally {
        await restore(request);
      }
      expect(await sitemapPaths(request)).toContain(pagePath);
      expect(await statusOf(request, pagePath)).toBe(HTTP.OK);
    });
  }

  test('a published project stays listed while the list page is not published', async ({
    request,
  }) => {
    const restore = await emptySingleType(request, ownerToken, PROJECTS_SLUG);
    try {
      const paths = await sitemapPaths(request);
      expect(paths).not.toContain(PROJECTS_PATH);
      expect(paths).toContain(projectPath);
      expect(await statusOf(request, projectPath)).toBe(HTTP.OK);
    } finally {
      await restore(request);
    }
  });

  test('a project page leaves the sitemap when it is unpublished, and the page answers 404', async ({
    request,
  }) => {
    await unpublishProject(request);

    expect(await statusOf(request, projectPath)).toBe(HTTP.NOT_FOUND);
    const paths = await sitemapPaths(request);
    expect(paths).not.toContain(projectPath);
    // The list page may itself answer 404 when no project is left, so each page is listed exactly when it answers 200.
    for (const pagePath of ABOUT_ME_PATHS) {
      expect(paths.includes(pagePath), pagePath).toBe(
        (await statusOf(request, pagePath)) === HTTP.OK,
      );
    }
  });
});
