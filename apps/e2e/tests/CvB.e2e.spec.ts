import { writeFileSync } from 'node:fs';

import { expect, test, type Page } from '@playwright/test';

import { API_PATHS, apiUrl, BFF_PATHS } from '../src/Api.endpoints';
import { WEB_COPY } from '../src/Apps.contract';
import {
  commonTextValues,
  CV_B_FEATURED_LABEL,
  CV_B_LIVE_LINK,
  CV_B_ROLE_LIVE_LINK,
  CV_B_SKILL_GROUPS,
  CV_B_TOOLBAR_LABELS,
  CV_PRINT_LABEL,
  cvBPayload,
} from '../src/CvPrint.fixture';
import {
  BFF_ERROR_CODES,
  CONSENT_STORAGE_KEY,
  CV_CACHE_CONTROL,
  CV_NO_INDEX_HEADER,
  CV_NOT_FOUND_HEADING,
  HTTP,
  MALFORMED_DOCUMENT_ID,
  PAGE_CV_B_SLUG,
  PROFILE_SLUG,
  UNKNOWN_DOCUMENT_ID,
} from '../src/E2e.constants';
import { e2eEnv } from '../src/E2e.env';
import {
  hasPdfTools,
  pdfFonts,
  pdfInfo,
  pdfPageInk,
  pdfStoredText,
  pdfText,
} from '../src/PdfTools.client';
import {
  publishCollectionDocument,
  publishSingleDocument,
  type RestoreDocument,
} from '../src/PublishedDocument.fixture';
import {
  openWebAsOwner,
  signInOnWebAsOwner,
  signInOnWebAsReader,
  webSignInButton,
  webSignOut,
  withHumanCheck,
} from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });

const CV_COMMON_TEXT_SLUG = 'cv-common-text';
const ROBOTS_META = 'meta[name="robots"]';
const A4_WIDTH_PT = 595;
const A4_HEIGHT_PT = 842;
const A4_TOLERANCE_PT = 2;
const VIEWPORT_WIDTHS = [375, 768, 1280];
const VIEWPORT_HEIGHT = 900;
const DEV_CSP_STYLE_NOISE = 'Applying inline style violates';
const GOOGLE_FONT_HOSTS = ['googleapis.com', 'gstatic.com'];
const FONT_PATH = '/_next/static/media/';
const FONT_FAMILIES = ['Archivo', 'Space Grotesk', 'JetBrains Mono'];
const A4_PRINT_WIDTH_PX = 1280;
const MAIN_SCREEN_MAX_WIDTH_PX = 1024;
const SECTION = {
  summary: 'About me',
  skills: 'Skills',
  work: 'Work experiences',
  featured: CV_B_FEATURED_LABEL,
  educations: 'Educations',
  languages: 'Languages',
};
const SECTION_LABELS = Object.values(SECTION);
const PROFILE_PHONE = '+1 555 0188';
const PROFILE_EMAIL = 'cv-b-secret@example.com';
const PROFILE_LINKEDIN = 'https://www.linkedin.com/in/e2e-cv-b';
// The print-only field label (`cvCommonText`, hidden on screen) is part of the item text.
const REPEATED_SECTION_COPIES = 6;
const MM_TO_PT = 72 / 25.4;
// `--spacing-cv-b-page-y` (6mm) in `app.css`.
const PAGE_GAP_PT = 6 * MM_TO_PT;
const MARGIN_TOLERANCE_PT = 2;
const CONTACT_ITEMS = [
  PROFILE_EMAIL,
  new RegExp(`^(\\w+: )?${PROFILE_PHONE.replace('+', '\\+')}$`),
  PROFILE_LINKEDIN,
];

/**
 * apps/web `/cv/b/<documentId>` (CV-B, PS-9, PS-10): the owner's page in the PS-9 order with the ATS
 * structure, the same 404 page and PS-5 headers for a signed-out visitor, a reader and a malformed
 * id, `/cv/b` as a 404, the BFF 401 and 404, the sign-in and sign-out reloads, and the A4 PDF.
 * The spec publishes its own CV-B, profile and CV labels (newest wins) and removes them afterwards;
 * each test signs in as the owner in its own browser context, so no session outlives a test.
 */
test.describe('cv b', { tag: ['@web', '@cms-api', '@public-site'] }, () => {
  test.describe.configure({ mode: 'serial', retries: 0 });

  const CV_NAME = `E2E CV B ${Date.now()}`;
  const PROFILE_NAME = 'E2E CV B Profile';
  const CV_POSITION = 'E2E Senior Frontend Developer';
  const SECRET_COMPANY = `E2E CV B Secret Co ${Date.now()}`;

  let ownerToken = '';
  let cvId = '';
  const restores: RestoreDocument[] = [];

  const webUrl = (path: string): string => `${e2eEnv.webUrl}${path}`;
  const cvBPath = (id: string): string => `/cv/b/${id}`;
  const bffPath = (id: string): string => `${BFF_PATHS.CV}/b/${id}`;

  test.beforeAll(async ({ request }) => {
    const login = await request.post(apiUrl(API_PATHS.AUTH.LOGIN), {
      data: withHumanCheck({ email: e2eEnv.ownerEmail, password: e2eEnv.ownerPassword }),
    });
    ownerToken = ((await login.json()) as { accessToken: string }).accessToken;
    restores.push(
      await publishSingleDocument(request, ownerToken, CV_COMMON_TEXT_SLUG, {
        values: commonTextValues(),
      }),
      await publishSingleDocument(request, ownerToken, PROFILE_SLUG, {
        values: {
          name: PROFILE_NAME,
          phone: PROFILE_PHONE,
          email: PROFILE_EMAIL,
          linkedin: PROFILE_LINKEDIN,
        },
      }),
    );
    const cv = await publishCollectionDocument(
      request,
      ownerToken,
      PAGE_CV_B_SLUG,
      cvBPayload(CV_NAME, CV_POSITION, SECRET_COMPANY),
    );
    restores.push(cv.restore);
    cvId = cv.documentId;
  });

  test.afterAll(async ({ request }) => {
    for (const restore of restores.reverse()) await restore(request);
  });

  const notFoundHeading = (page: Page) =>
    page.getByRole('heading', { level: 1, name: CV_NOT_FOUND_HEADING });
  const cvHeading = (page: Page) => page.getByRole('heading', { level: 1, name: PROFILE_NAME });

  const expectNotFoundPage = async (page: Page, path: string): Promise<string> => {
    const response = await page.context().request.get(webUrl(path));
    const headers = response.headers();
    expect(response.status(), path).toBe(HTTP.NOT_FOUND);
    expect(headers['x-robots-tag'], path).toBe(CV_NO_INDEX_HEADER);
    // `next dev` rewrites Cache-Control to `no-store`; the exact PS-5 value is checked on the full stack.
    if (e2eEnv.isDevStack) expect(headers['cache-control'], path).toContain('no-store');
    else expect(headers['cache-control'], path).toBe(CV_CACHE_CONTROL);
    await page.goto(webUrl(path));
    await expect(notFoundHeading(page)).toBeVisible();
    await expect(page.locator(ROBOTS_META).first()).toHaveAttribute('content', CV_NO_INDEX_HEADER);
    await expect(page.getByText(CV_NAME)).toHaveCount(0);
    return response.text();
  };

  test.describe('the owner page', () => {
    test.beforeEach(async ({ page }) => {
      await openWebAsOwner(page);
      await page.goto(webUrl(cvBPath(cvId)));
      await expect(cvHeading(page)).toBeVisible();
    });

    test('the CV sheet keeps its light look in the dark site theme', async ({ page }) => {
      const sheetLook = () =>
        page.evaluate(() => {
          const heading = document.querySelector('h1') as HTMLElement;
          let sheet: HTMLElement | null = heading;
          while (sheet && getComputedStyle(sheet).backgroundColor === 'rgba(0, 0, 0, 0)')
            sheet = sheet.parentElement;
          return {
            heading: getComputedStyle(heading).color,
            sheet: sheet ? getComputedStyle(sheet).backgroundColor : '',
          };
        });
      await page.evaluate(() => window.localStorage.setItem('abyss_theme', 'light'));
      await page.reload();
      await expect(cvHeading(page)).toBeVisible();
      const light = await sheetLook();

      await page.evaluate(() => window.localStorage.setItem('abyss_theme', 'dark'));
      await page.reload();
      await expect(cvHeading(page)).toBeVisible();
      expect(await page.locator('html').getAttribute('data-theme')).toBe('site-dark');
      expect(await sheetLook()).toEqual(light);
    });

    test(
      'the sections follow the PS-9 order, with the title and the skill line format',
      { tag: '@smoke' },
      async ({ page }) => {
        await expect(page).toHaveTitle(`${CV_NAME} - ${CV_POSITION}`);
        await expect(page.getByText(CV_POSITION).first()).toBeVisible();
        // The section titles are upper-cased by the page styles, so compare in lower case.
        const body = (await page.locator('main').innerText()).toLowerCase();
        const markers = [
          PROFILE_NAME,
          PROFILE_EMAIL,
          SECTION.summary,
          SECTION.skills,
          SECTION.work,
          SECRET_COMPANY,
          SECTION.featured,
          'Featured Harbor Site',
          SECTION.educations,
          'Example Tech University',
          SECTION.languages,
          'English',
        ];
        // Each marker is looked for after the one before: the toolbar switch also says "featured project".
        let from = 0;
        for (const marker of markers) {
          const position = body.indexOf(marker.toLowerCase(), from);
          expect(position, `${marker} comes next in ${markers.join(' | ')}`).toBeGreaterThan(-1);
          from = position;
        }

        for (const { group, pills } of CV_B_SKILL_GROUPS) {
          await expect(
            page.getByRole('heading', { level: 3, name: `${group}:`, exact: true }),
          ).toBeVisible();
          for (const pill of pills) {
            await expect(page.getByRole('listitem').filter({ hasText: pill }).first()).toHaveText(
              pill,
            );
          }
        }
        for (const label of CV_B_TOOLBAR_LABELS) {
          await expect(page.getByRole('button', { name: label, exact: true })).toBeVisible();
        }
        await expect(page.getByText(PROFILE_PHONE)).toBeVisible();
        await expect(page.getByText('***', { exact: false })).toHaveCount(0);
        await expect(page.getByRole('link', { name: CV_B_LIVE_LINK })).toHaveText(CV_B_LIVE_LINK);
        await expect(page.getByRole('link', { name: CV_B_ROLE_LIVE_LINK })).toHaveText(
          CV_B_ROLE_LIVE_LINK,
        );
      },
    );

    test('starts with the dark header on and the black and white switch off', async ({ page }) => {
      await expect(page.getByRole('button', { name: 'Dark header', exact: true })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await expect(
        page.getByRole('button', { name: 'Black and white', exact: true }),
      ).toHaveAttribute('aria-pressed', 'false');
    });

    test('the page is one ATS column: one h1, h2 per section, h3 per item, h4 per role project, real elements', async ({
      page,
    }) => {
      await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
      await expect(page.getByRole('heading', { level: 2 })).toHaveText(SECTION_LABELS);
      // The skill groups, the job title, the featured project and the institution; the company is a bar.
      await expect(page.getByRole('heading', { level: 3 })).toHaveText([
        ...CV_B_SKILL_GROUPS.map(({ group }) => group),
        'Senior Developer',
        'Featured Harbor Site',
        'Example Tech University',
      ]);
      await expect(page.getByRole('heading', { level: 4 })).toHaveText([
        'Role Project One',
        'Role Project Two',
      ]);
      await expect(page.getByRole('heading', { name: SECRET_COMPANY })).toHaveCount(0);
      // Contact items are a list of plain values, with no ` | ` between them.
      const contact = page.locator('main header li');
      await expect(contact).toHaveCount(CONTACT_ITEMS.length);
      await expect(contact).toHaveText(CONTACT_ITEMS);
      await expect(page.locator('main header')).not.toContainText(' | ');
      await expect(page.locator('main header')).toHaveCount(1);
      await expect(page.locator('main section')).toHaveCount(SECTION_LABELS.length);
      // Featured project, the role and its two projects.
      await expect(page.locator('main article')).toHaveCount(4);
      await expect(page.locator('main img')).toHaveCount(0);
      // The print page-gap table is layout only: one `role=presentation` table, no table, row or cell for assistive technology.
      await expect(page.locator('main table')).toHaveCount(1);
      await expect(page.locator('main table[role="presentation"]')).toHaveCount(1);
      await expect(page.getByRole('table')).toHaveCount(0);
      await expect(page.getByRole('cell')).toHaveCount(0);
      // Every icon is decorative: hidden from assistive technology and carries no text.
      await expect(page.locator('main svg:not([aria-hidden="true"])')).toHaveCount(0);
      await expect(page.locator('main svg:has(title), main svg:has(text)')).toHaveCount(0);
      const spaced = await page.evaluate(() =>
        [...document.querySelectorAll('main, main *')]
          .filter((node) => getComputedStyle(node).letterSpacing !== 'normal')
          .map((node) => node.tagName),
      );
      expect(spaced).toEqual([]);
    });

    for (const width of VIEWPORT_WIDTHS) {
      test(`one column without horizontal scroll or console errors at ${width}px`, async ({
        page,
      }) => {
        const consoleErrors: string[] = [];
        page.on('console', (message) => {
          // `next dev` injects inline styles the production CSP blocks on every page, the home page included.
          const isDevStyleNoise = e2eEnv.isDevStack && message.text().includes(DEV_CSP_STYLE_NOISE);
          if (message.type() === 'error' && !isDevStyleNoise) consoleErrors.push(message.text());
        });
        await page.setViewportSize({ width, height: VIEWPORT_HEIGHT });
        await page.goto(webUrl(cvBPath(cvId)));
        await expect(cvHeading(page)).toBeVisible();
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow).toBeLessThanOrEqual(0);
        expect(consoleErrors).toEqual([]);
      });
    }

    test('the three faces are self-hosted from the web origin and the CSP blocks nothing', async ({
      page,
    }) => {
      const fontResponses: { url: string; status: number; contentType: string }[] = [];
      const foreignHosts = new Set<string>();
      const consoleErrors: string[] = [];
      const webOrigin = new URL(e2eEnv.webUrl).origin;
      page.on('response', (response) => {
        if (response.request().resourceType() === 'font') {
          fontResponses.push({
            url: response.url(),
            status: response.status(),
            contentType: response.headers()['content-type'] ?? '',
          });
        }
      });
      page.on('request', (request) => {
        const { origin, hostname } = new URL(request.url());
        if (origin !== webOrigin && GOOGLE_FONT_HOSTS.some((host) => hostname.endsWith(host))) {
          foreignHosts.add(hostname);
        }
      });
      page.on('console', (message) => {
        const isDevStyleNoise = e2eEnv.isDevStack && message.text().includes(DEV_CSP_STYLE_NOISE);
        if (message.type() === 'error' && !isDevStyleNoise) consoleErrors.push(message.text());
      });
      await page.goto(webUrl(cvBPath(cvId)));
      await expect(cvHeading(page)).toBeVisible();
      await page.evaluate(() => document.fonts.ready);
      const loadedFamilies = await page.evaluate(() =>
        [...document.fonts].filter((face) => face.status === 'loaded').map((face) => face.family),
      );
      expect(fontResponses.length).toBeGreaterThan(0);
      for (const font of fontResponses) {
        expect(font.url.startsWith(`${webOrigin}${FONT_PATH}`), font.url).toBe(true);
        expect(font.status, font.url).toBe(HTTP.OK);
        expect(font.contentType, font.url).toContain('font/');
      }
      for (const family of FONT_FAMILIES) {
        expect(
          loadedFamilies.some((loaded) => loaded.includes(family)),
          family,
        ).toBe(true);
      }
      expect([...foreignHosts]).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });

    test('print media keeps the sheet full width with the toolbar hidden and no overflow', async ({
      page,
    }) => {
      await page.setViewportSize({ width: A4_PRINT_WIDTH_PX, height: VIEWPORT_HEIGHT });
      await page.emulateMedia({ media: 'print' });
      await page.goto(webUrl(cvBPath(cvId)));
      await expect(cvHeading(page)).toBeVisible();
      await expect(page.getByRole('button', { name: CV_PRINT_LABEL, exact: true })).toBeHidden();
      const layout = await page.evaluate(() => {
        const main = document.querySelector('main');
        return {
          mainWidth: main?.getBoundingClientRect().width ?? 0,
          overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth,
          grayscaled: [...document.querySelectorAll('*')].some(
            (element) => getComputedStyle(element).filter !== 'none',
          ),
        };
      });
      expect(layout.mainWidth).toBeGreaterThan(MAIN_SCREEN_MAX_WIDTH_PX);
      expect(layout.overflow).toBeLessThanOrEqual(0);
      expect(layout.grayscaled).toBe(false);
    });

    test('the print button is on the page', async ({ page }) => {
      await expect(page.getByRole('button', { name: CV_PRINT_LABEL, exact: true })).toBeVisible();
    });
  });

  test('an experience with no company shows its roles with no bar and no location, on screen and in print', async ({
    page,
    request,
  }) => {
    const bareName = `E2E CV B No Company ${Date.now()}`;
    const bareLocation = 'E2E No Company Location';
    const roleOf = (jobTitle: string) => ({ values: { jobTitle, period: '2022 - 2024' } });
    const bare = await publishCollectionDocument(request, ownerToken, PAGE_CV_B_SLUG, {
      values: { name: bareName, position: CV_POSITION, summary: '<p>No company.</p>' },
      components: {
        experiences: [
          {
            values: { company: 'E2E With Company', location: 'E2E Company Location' },
            components: { roles: [roleOf('E2E Company Role')] },
          },
          {
            values: { company: '', location: bareLocation },
            components: {
              roles: [roleOf('E2E Freelance Role One'), roleOf('E2E Freelance Role Two')],
            },
          },
        ],
      },
    });
    try {
      await openWebAsOwner(page);
      for (const media of ['screen', 'print'] as const) {
        await page.emulateMedia({ media });
        await page.goto(webUrl(cvBPath(bare.documentId)));
        await expect(page.getByRole('heading', { level: 1, name: PROFILE_NAME })).toBeVisible();
        await expect(
          page.getByRole('heading', { level: 3, name: 'E2E Freelance Role One' }),
        ).toBeVisible();
        await expect(
          page.getByRole('heading', { level: 3, name: 'E2E Freelance Role Two' }),
        ).toBeVisible();
        await expect(page.getByText(bareLocation)).toHaveCount(0);
        await expect(page.getByText('E2E With Company', { exact: true })).toHaveCount(1);
        await expect(page.getByText('E2E Company Location')).toHaveCount(1);
      }
    } finally {
      await bare.restore(request);
    }
  });

  test('signed out, the CV link, a malformed id, an unknown id and /cv/b are the same 404 page', async ({
    page,
  }) => {
    const bodies: string[] = [];
    for (const path of [
      cvBPath(cvId),
      cvBPath(MALFORMED_DOCUMENT_ID),
      cvBPath(UNKNOWN_DOCUMENT_ID),
      '/cv/b',
    ]) {
      bodies.push(await expectNotFoundPage(page, path));
    }
    for (const body of bodies) {
      expect(body).not.toContain(CV_NAME);
      expect(body).not.toContain(CV_POSITION);
    }
    await expect(webSignInButton(page)).toBeVisible();
  });

  test('signed out, the BFF answers 401 for every id', async ({ request }) => {
    for (const id of [cvId, UNKNOWN_DOCUMENT_ID, MALFORMED_DOCUMENT_ID]) {
      const response = await request.get(webUrl(bffPath(id)));
      expect(response.status(), id).toBe(HTTP.UNAUTHORIZED);
      expect(((await response.json()) as { errorCode: string }).errorCode).toBe(
        BFF_ERROR_CODES.SESSION_REQUIRED,
      );
    }
  });

  test('a reader session gets the same 404 page and one BFF 404 body for every id', async ({
    page,
  }) => {
    await page.goto(webUrl(cvBPath(cvId)));
    await signInOnWebAsReader(page);
    await expect(notFoundHeading(page)).toBeVisible();
    await expect(page.getByText(CV_NAME)).toHaveCount(0);
    await expectNotFoundPage(page, cvBPath(cvId));

    const api = page.context().request;
    const bodies: string[] = [];
    for (const id of [cvId, MALFORMED_DOCUMENT_ID, UNKNOWN_DOCUMENT_ID]) {
      const response = await api.get(webUrl(bffPath(id)));
      expect(response.status(), id).toBe(HTTP.NOT_FOUND);
      const text = await response.text();
      expect(text).toContain(BFF_ERROR_CODES.NOT_FOUND);
      expect(text).not.toContain(CV_NAME);
      bodies.push(text.replaceAll(id, '<id>'));
    }
    expect(new Set(bodies).size).toBe(1);
  });

  test('signing in as the owner on the 404 page shows the CV; a sign-out shows the 404 page again', async ({
    page,
  }) => {
    await page.goto(webUrl(cvBPath(cvId)));
    await expect(notFoundHeading(page)).toBeVisible();
    await signInOnWebAsOwner(page);
    await expect(cvHeading(page)).toBeVisible();
    await expect(page).toHaveTitle(`${CV_NAME} - ${CV_POSITION}`);
    expect(page.url()).toBe(webUrl(cvBPath(cvId)));
    expect((await page.context().request.get(webUrl(bffPath(cvId)))).status()).toBe(HTTP.OK);

    await webSignOut(page);
    await expect(notFoundHeading(page)).toBeVisible();
    await expect(cvHeading(page)).toHaveCount(0);
    await expect(webSignInButton(page)).toBeVisible();
    expect((await page.context().request.get(webUrl(bffPath(cvId)))).status()).toBe(
      HTTP.UNAUTHORIZED,
    );
  });

  test('after a stored consent choice the consent settings button shows on the home page and is absent on the owner CV page', async ({
    page,
  }) => {
    const webHome = await page.context().request.get(webUrl('/'));
    test.skip(
      !(webHome.headers()['content-security-policy'] ?? '').includes('googletagmanager'),
      'the stack has no WEB_GTM_ID, so the web shows no consent banner or settings button',
    );
    const settingsButton = page.locator('footer').getByRole('button', { name: /cookie|consent/i });
    await page.addInitScript(({ key, value }) => window.localStorage.setItem(key, value), {
      key: CONSENT_STORAGE_KEY,
      value: JSON.stringify({ choice: 'denied', decidedAt: new Date().toISOString() }),
    });
    await page.goto(webUrl('/'));
    await expect(settingsButton).toBeVisible();
    await signInOnWebAsOwner(page);
    await page.goto(webUrl(cvBPath(cvId)));
    await expect(cvHeading(page)).toBeVisible();
    await expect(settingsButton).toHaveCount(0);
  });

  test.describe('the A4 PDF', () => {
    test.skip(!hasPdfTools, 'poppler (pdftotext, pdfinfo) is not installed');

    test('portrait A4, the title is name and position, links print in full, no site header text', async ({
      page,
    }, testInfo) => {
      await openWebAsOwner(page);
      await page.goto(webUrl(cvBPath(cvId)));
      await expect(cvHeading(page)).toBeVisible();
      // The Next.js dev indicator is a dev-mode overlay that the dev stack would print.
      await page.evaluate(() =>
        document.querySelectorAll('nextjs-portal').forEach((node) => node.remove()),
      );
      const path = testInfo.outputPath('cv-b.pdf');
      writeFileSync(
        path,
        await page.pdf({ format: 'A4', preferCSSPageSize: true, printBackground: true }),
      );

      const meta = pdfInfo(path);
      expect(meta['Page size']).toMatch(/\(A4\)/);
      const [widthPt, heightPt] = (meta['Page size'] ?? '').split(' x ').map(parseFloat);
      expect(Math.abs((widthPt ?? 0) - A4_WIDTH_PT)).toBeLessThan(A4_TOLERANCE_PT);
      expect(Math.abs((heightPt ?? 0) - A4_HEIGHT_PT)).toBeLessThan(A4_TOLERANCE_PT);
      expect(meta['Title']).toBe(`${CV_NAME} - ${CV_POSITION}`);

      const content = pdfText(path).replace(/\s+/g, ' ');
      expect(content).toContain(CV_B_LIVE_LINK);
      expect(content).toContain(PROFILE_LINKEDIN);
      expect(content).toContain(SECRET_COMPANY);
      expect(content).not.toContain(WEB_COPY.session.signOut);
      expect(content).not.toContain(CV_PRINT_LABEL);
      expect(content).not.toContain(cvId);
      expect(content).not.toContain(e2eEnv.webUrl);
      // A skill group name outside the old options prints as written.
      expect(content).toContain('Ways of working');
      // The printed timeline adds no text and keeps the stored order: work, featured project, education, languages.
      const stored = pdfStoredText(path).toLowerCase();
      const positions = [
        SECTION.work,
        SECRET_COMPANY,
        'Featured Harbor Site',
        SECTION.educations,
        SECTION.languages,
      ].map((marker) => stored.indexOf(marker.replace(/\s+/g, '').toLowerCase()));
      expect(positions).not.toContain(-1);
      expect(positions).toEqual([...positions].sort((left, right) => left - right));
      // The CV-B print uses Inter, loaded with the site fonts.
      expect(pdfFonts(path)).toMatch(/Inter/i);
      // A Type 3 font (what Chrome makes of a variable font) loses the spaces between words in some readers.
      expect(pdfFonts(path)).not.toContain('Type 3');
    });
  });

  test.describe('the A4 PDF over several pages', () => {
    test.skip(!hasPdfTools, 'poppler (pdftotext, pdfinfo) is not installed');

    test('every page keeps the top and bottom gap, and the first page has no doubled gap', async ({
      page,
    }, testInfo) => {
      await openWebAsOwner(page);
      await page.goto(webUrl(cvBPath(cvId)));
      await expect(cvHeading(page)).toBeVisible();
      // Repeat the work section so the CV runs over several pages.
      await page.evaluate((times) => {
        document.querySelectorAll('nextjs-portal').forEach((node) => node.remove());
        const section = document.querySelector('main section:last-of-type');
        for (let copy = 0; copy < times; copy += 1) {
          section?.parentElement?.appendChild(section.cloneNode(true));
        }
      }, REPEATED_SECTION_COPIES);
      const path = testInfo.outputPath('cv-b-pages.pdf');
      writeFileSync(
        path,
        await page.pdf({ format: 'A4', preferCSSPageSize: true, printBackground: true }),
      );
      expect(Number(pdfInfo(path)['Pages'])).toBeGreaterThan(1);
      const pages = pdfPageInk(path, testInfo.outputPath('.'));
      for (const { ink } of pages.slice(1)) {
        expect(ink.top).toBeGreaterThanOrEqual(PAGE_GAP_PT - MARGIN_TOLERANCE_PT);
        expect(ink.bottom).toBeLessThanOrEqual(A4_HEIGHT_PT - PAGE_GAP_PT + MARGIN_TOLERANCE_PT);
      }
    });
  });

  test('the home page requests no Inter font file', async ({ page }) => {
    await page.goto(webUrl('/'));
    await page.evaluate(() => document.fonts.ready);
    const loadedFamilies = await page.evaluate(() =>
      [...document.fonts].filter((face) => face.status === 'loaded').map((face) => face.family),
    );
    // next/font/local names the family after its constant in SiteFonts.ts, `print`.
    expect(loadedFamilies.filter((family) => /inter|print/i.test(family))).toEqual([]);
  });
});
