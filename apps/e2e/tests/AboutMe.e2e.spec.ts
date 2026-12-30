import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import AxeBuilder from '@axe-core/playwright';
import { expect, test, type APIRequestContext, type Locator, type Page } from '@playwright/test';

import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import { HTTP } from '../src/E2e.constants';
import { e2eEnv } from '../src/E2e.env';
import {
  publishCollectionDocument,
  publishSingleDocument,
  type RestoreDocument,
} from '../src/PublishedDocument.fixture';
import { bearer, ownerApiToken } from '../src/Session.fixture';
import { writeSeedContentFiles } from '../src/SmokeDatabase.client';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });

const ABOUT_ME_SLUG = 'page-about-me';
const PROJECTS_SLUG = 'page-projects';
const PROJECT_SLUG = 'page-project';
const PERSONAL_SLUG = 'page-project-personal';
const SINGLE_SLUGS = [ABOUT_ME_SLUG, PROJECTS_SLUG, PERSONAL_SLUG];
const ABOUT_ME_PATH = '/about-me';
const PROJECTS_PATH = '/about-me/projects';
const PERSONAL_PATH = '/about-me/personal';
const SITEMAP_PATH = '/sitemap.xml';
const SHARE_IMAGE_FILE = 'opengraph-image';
const SHARE_IMAGE_SIZE = { width: 1200, height: 630 };
const PNG_WIDTH_OFFSET = 16;
const PNG_HEIGHT_OFFSET = 20;
const ACCESSIBILITY_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];
const PHONE_WIDTH = 390;
const DESKTOP_WIDTH = 1280;
const ANIMATION_LIBRARY_REQUEST = /gsap|lenis/i;
/** The slider of `/about-me` loads gsap for its own movement and jumps at once under reduced motion; the page effects do not. */
const SLIDER_PAGE_PATH = ABOUT_ME_PATH;
const MOTION_SETTLE_TIMEOUT_MS = 5000;
const MALFORMED_PROJECT_ID = 'not-an-id';
/** Set to 1 to leave the seeded content on the stack for a manual walk; remove it by running without it on an emptied stack. */
const KEEP_CONTENT_ENV = 'ABOUT_ME_KEEP_CONTENT';
const BACK_TEST_TIMEOUT_MS = 15000;
const LG_MIN_WIDTH = 1024;
const SETTLE_WAIT_MS = 1200;
const REDUCED_MOTION_JUMP_MS = 300;
const DRAG_STEPS = 20;
const DRAG_STEP_SHARE = 0.02;
const DRAG_STEP_PAUSE_MS = 16;
const UNKNOWN_PROJECT_ID = '00000000-0000-4000-8000-0000000000aa';

/**
 * apps/web `/about-me`, `/about-me/projects` and `/about-me/projects/<documentId>` (about-me flow).
 * Content the stack already publishes (a dev database with the about-me content) is used as it is and
 * never touched; only what is missing is published from the sample content the smoke stack seeds
 * (scripts/smoke/SeedContent.mjs, from the web mocks) and removed afterwards.
 */
test.describe('about me pages', { tag: ['@web', '@cms-api', '@public-site'] }, () => {
  test.describe.configure({ mode: 'serial', retries: 0 });

  const restores: RestoreDocument[] = [];
  let firstProjectId = '';
  const seededProjectIds: string[] = [];
  let workDir = '';

  const readBody = (file: string): object => JSON.parse(readFileSync(file, 'utf8')) as object;

  const isPublishedSingle = async (
    request: APIRequestContext,
    token: string,
    slug: string,
  ): Promise<boolean> => {
    const response = await request.get(
      `${apiUrl(API_PATHS.singleDocument(slug))}?status=published`,
      { headers: bearer(token) },
    );
    expect(response.status()).toBe(HTTP.OK);
    return ((await response.json()) as { data: unknown }).data !== null;
  };

  test.beforeAll(async ({ request }) => {
    workDir = mkdtempSync(path.join(tmpdir(), 'about-me-e2e-'));
    writeSeedContentFiles(workDir);
    const ownerToken = await ownerApiToken(request);
    for (const slug of SINGLE_SLUGS) {
      if (await isPublishedSingle(request, ownerToken, slug)) continue;
      restores.push(
        await publishSingleDocument(
          request,
          ownerToken,
          slug,
          readBody(path.join(workDir, 'single', `${slug}.json`)),
        ),
      );
    }
    const listPage = await request.get(`${e2eEnv.webUrl}${PROJECTS_PATH}`);
    const projectLink = new RegExp(`${PROJECTS_PATH}/([0-9a-f-]{36})`).exec(
      listPage.status() === HTTP.OK ? await listPage.text() : '',
    );
    if (projectLink?.[1]) {
      firstProjectId = projectLink[1];
      return;
    }
    const projectDir = path.join(workDir, 'collection', PROJECT_SLUG);
    for (const file of readdirSync(projectDir).sort()) {
      const project = await publishCollectionDocument(
        request,
        ownerToken,
        PROJECT_SLUG,
        readBody(path.join(projectDir, file)),
      );
      restores.push(project.restore);
      seededProjectIds.push(project.documentId);
      if (!firstProjectId) firstProjectId = project.documentId;
    }
  });

  test.afterAll(async ({ request }) => {
    if (process.env[KEEP_CONTENT_ENV] === '1') return;
    for (const restore of restores.reverse()) await restore(request);
    if (workDir) rmSync(workDir, { recursive: true, force: true });
  });

  test('the three pages answer 200 with the seeded content', async ({ page }) => {
    for (const pagePath of [ABOUT_ME_PATH, PROJECTS_PATH, `${PROJECTS_PATH}/${firstProjectId}`]) {
      const response = await page.goto(`${e2eEnv.webUrl}${pagePath}`);
      expect(response?.status(), pagePath).toBe(HTTP.OK);
      await expect(page.locator('main h1')).toHaveCount(1);
    }
  });

  test('a malformed and an unknown project id answer 404', async ({ request }) => {
    for (const id of [MALFORMED_PROJECT_ID, UNKNOWN_PROJECT_ID]) {
      const response = await request.get(`${e2eEnv.webUrl}${PROJECTS_PATH}/${id}`);
      expect(response.status(), id).toBe(HTTP.NOT_FOUND);
    }
  });

  test('the next button of the more projects slider moves the position text', async ({ page }) => {
    await page.goto(`${e2eEnv.webUrl}${ABOUT_ME_PATH}`);
    const position = page.locator('[aria-live="polite"]').filter({ hasText: /\d+-\d+ \/ \d+/ });
    await expect(position).toHaveText(/^1-3 \/ \d+$/);
    await page.getByRole('button', { name: 'Next projects' }).click();
    await expect(position).toHaveText(/^2-4 \/ \d+$/);
  });

  for (const width of [375, 768, 1280]) {
    for (const colorScheme of ['light', 'dark'] as const) {
      test(`no page is wider than the window at ${width} px, ${colorScheme} theme, and none links to a CV`, async ({
        page,
      }) => {
        await page.setViewportSize({ width, height: 800 });
        await page.emulateMedia({ colorScheme });
        for (const pagePath of [
          ABOUT_ME_PATH,
          PROJECTS_PATH,
          `${PROJECTS_PATH}/${firstProjectId}`,
        ]) {
          await page.goto(`${e2eEnv.webUrl}${pagePath}`);
          const overflow = await page.evaluate(
            () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
          );
          expect(overflow, pagePath).toBeLessThanOrEqual(0);
          await expect(page.locator('main a[href*="/cv"]')).toHaveCount(0);
        }
      });
    }
  }

  test('the slider buttons are at least 44 px and a click on a card opens the project', async ({
    page,
  }) => {
    await page.goto(`${e2eEnv.webUrl}${ABOUT_ME_PATH}`);
    for (const name of ['Previous projects', 'Next projects']) {
      const box = await page.getByRole('button', { name }).boundingBox();
      expect(box?.width ?? 0, name).toBeGreaterThanOrEqual(44);
      expect(box?.height ?? 0, name).toBeGreaterThanOrEqual(44);
    }
    const slider = page.getByRole('region', { name: 'More projects' });
    await slider.locator('.ab-slider__slide a').first().click();
    await expect(page).toHaveURL(new RegExp(`${PROJECTS_PATH}/[0-9a-f-]{36}$`));
  });

  test('a drag across a card opens nothing and the arrow keys move the slider', async ({
    page,
  }) => {
    await page.goto(`${e2eEnv.webUrl}${ABOUT_ME_PATH}`);
    const slider = page.getByRole('region', { name: 'More projects' });
    const position = page.locator('[aria-live="polite"]').filter({ hasText: /\d+-\d+ \/ \d+/ });
    await slider.scrollIntoViewIfNeeded();
    const box = await slider.boundingBox();
    if (!box) throw new Error('slider has no box');
    const y = box.y + box.height / 2;
    await page.mouse.move(box.x + box.width * 0.7, y);
    await page.mouse.down();
    for (let step = 1; step <= DRAG_STEPS; step += 1) {
      await page.mouse.move(box.x + box.width * (0.7 - DRAG_STEP_SHARE * step), y);
      await page.waitForTimeout(DRAG_STEP_PAUSE_MS);
    }
    await page.mouse.up();
    await expect(page).toHaveURL(`${e2eEnv.webUrl}${ABOUT_ME_PATH}`);
    await expect(position).not.toHaveText(/^1-3 \/ \d+$/);
    await slider.focus();
    const before = await position.innerText();
    await page.keyboard.press('ArrowRight');
    await expect(position).not.toHaveText(before);
  });

  test('back from a project returns to the slider where it was left', async ({ page }) => {
    await page.goto(`${e2eEnv.webUrl}${ABOUT_ME_PATH}`);
    const slider = page.getByRole('region', { name: 'More projects' });
    await slider.scrollIntoViewIfNeeded();
    const scrollBefore = await page.evaluate(() => window.scrollY);
    await slider.locator('.ab-slider__slide a').first().click();
    await expect(page).toHaveURL(new RegExp(`${PROJECTS_PATH}/[0-9a-f-]{36}$`));
    await page.goBack();
    await expect(page).toHaveURL(`${e2eEnv.webUrl}${ABOUT_ME_PATH}`);
    const scrollAfter = await page.evaluate(() => window.scrollY);
    expect(Math.abs(scrollAfter - scrollBefore)).toBeLessThan(120);
  });

  test('the hero button to the projects is at least 44 px high (AM-18)', async ({ page }) => {
    await page.goto(`${e2eEnv.webUrl}${ABOUT_ME_PATH}`);
    const box = await page.locator('main a[href="#projects"]').first().boundingBox();
    expect(box?.height ?? 0).toBeGreaterThanOrEqual(44);
  });

  for (const colorScheme of ['light', 'dark'] as const) {
    test(`the hero button to the projects has a visible fill in the ${colorScheme} theme`, async ({
      page,
    }) => {
      await page.emulateMedia({ colorScheme });
      await page.goto(`${e2eEnv.webUrl}${ABOUT_ME_PATH}`);
      const fill = await page
        .locator('main a[href="#projects"]')
        .first()
        .evaluate((element) => {
          const style = getComputedStyle(element);
          return { color: style.backgroundColor, image: style.backgroundImage };
        });
      expect(fill.color === 'rgba(0, 0, 0, 0)' && fill.image === 'none').toBe(false);
    });
  }

  const positionOf = (page: Page): Locator =>
    page.locator('[aria-live="polite"]').filter({ hasText: /\d+(-\d+)? \/ \d+/ });

  for (const [width, shown] of [
    [1280, '1-3'],
    [768, '1-2'],
    [390, '1'],
  ] as const) {
    test(`the slider shows ${shown} cards at ${width} px and next reaches the last position`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`${e2eEnv.webUrl}${ABOUT_ME_PATH}`);
      const position = positionOf(page);
      await expect(position).toHaveText(new RegExp(`^${shown} / 10$`));
      const previous = page.getByRole('button', { name: 'Previous projects' });
      const next = page.getByRole('button', { name: 'Next projects' });
      await expect(previous).toBeDisabled();
      for (let press = 0; press < 12 && (await next.isEnabled()); press += 1) {
        await next.click();
        await page.waitForTimeout(SETTLE_WAIT_MS);
      }
      await expect(next).toBeDisabled();
      await expect(previous).toBeEnabled();
      await expect(position).toHaveText(/\/ 10$/);
      expect(await position.innerText()).toMatch(/(^|-)10 \/ 10$/);
    });
  }

  test('two quick presses of next move two cards, and reduced motion jumps at once', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${e2eEnv.webUrl}${ABOUT_ME_PATH}`);
    const next = page.getByRole('button', { name: 'Next projects' });
    await next.click();
    await next.click();
    await expect(positionOf(page)).toHaveText('3-5 / 10', { timeout: SETTLE_WAIT_MS * 3 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.evaluate(() => window.sessionStorage.clear());
    await page.goto(`${e2eEnv.webUrl}${ABOUT_ME_PATH}`);
    await page.getByRole('button', { name: 'Next projects' }).click();
    await expect(positionOf(page)).toHaveText('2-4 / 10', { timeout: REDUCED_MOTION_JUMP_MS });
  });

  test('a swipe by touch moves the slider and opens nothing at 390 px', async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 800 },
      hasTouch: true,
    });
    const page = await context.newPage();
    await page.goto(`${e2eEnv.webUrl}${ABOUT_ME_PATH}`);
    const slider = page.getByRole('region', { name: 'More projects' });
    await slider.scrollIntoViewIfNeeded();
    const box = await slider.boundingBox();
    if (!box) throw new Error('slider has no box');
    const y = Math.round(box.y + box.height / 2);
    const cdp = await context.newCDPSession(page);
    const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', x: number): Promise<unknown> =>
      cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x, y }],
      });
    await touch('touchStart', Math.round(box.x + box.width * 0.8));
    for (let step = 1; step <= DRAG_STEPS; step += 1) {
      await touch('touchMove', Math.round(box.x + box.width * (0.8 - DRAG_STEP_SHARE * 2 * step)));
      await page.waitForTimeout(DRAG_STEP_PAUSE_MS);
    }
    await touch('touchEnd', 0);
    await expect(positionOf(page)).not.toHaveText(/^1 \/ 10$/);
    await expect(page).toHaveURL(`${e2eEnv.webUrl}${ABOUT_ME_PATH}`);
    await context.close();
  });

  test('Enter on a card opens the project in the same tab, a modified click in a new one', async ({
    page,
    context,
  }) => {
    await page.goto(`${e2eEnv.webUrl}${ABOUT_ME_PATH}`);
    const card = page
      .getByRole('region', { name: 'More projects' })
      .locator('.ab-slider__slide a')
      .first();
    const popup = context.waitForEvent('page');
    await card.click({ modifiers: ['ControlOrMeta'] });
    await (await popup).close();
    await expect(page).toHaveURL(`${e2eEnv.webUrl}${ABOUT_ME_PATH}`);
    await card.focus();
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(new RegExp(`${PROJECTS_PATH}/[0-9a-f-]{36}$`));
  });

  for (const [width, direction] of [
    [1280, 'row'],
    [860, 'column'],
    [375, 'column'],
  ] as const) {
    test(`the personal project steps lie in a ${direction} at ${width} px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`${e2eEnv.webUrl}${ABOUT_ME_PATH}`);
      const band = page.locator('section[aria-labelledby="personal-project-title"]');
      const steps = band.locator('ol > li:not([aria-hidden])');
      await expect(steps).toHaveCount(3);
      // The steps draw in with a staggered rise: measure once they have settled.
      await expect(async () => {
        const first = await steps.nth(0).boundingBox();
        const second = await steps.nth(1).boundingBox();
        if (!first || !second) throw new Error('step has no box');
        if (direction === 'row') expect(Math.abs(first.y - second.y)).toBeLessThan(4);
        else expect(second.y).toBeGreaterThan(first.y + first.height - 1);
      }).toPass();
      const arrow = await band
        .locator('ol > li[aria-hidden] svg')
        .first()
        .evaluate((svg) => getComputedStyle(svg).rotate);
      expect(arrow).toBe(width >= LG_MIN_WIDTH ? '90deg' : '180deg');
      expect(await band.locator('a[href^="https://"]').getAttribute('rel')).toBe(
        'noopener noreferrer',
      );
    });
  }

  test('the project list page: back link, h1, lead, one link per row', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto(`${e2eEnv.webUrl}${PROJECTS_PATH}`);
    await expect(page.getByRole('link', { name: /Back to About me/ })).toHaveAttribute(
      'href',
      ABOUT_ME_PATH,
    );
    await expect(page.locator('main h1')).toHaveText('All projects');
    const rows = page.locator('main ul > li');
    await expect(rows).toHaveCount(13);
    for (let row = 0; row < 13; row += 1) {
      await expect(rows.nth(row).locator('a')).toHaveCount(1);
    }
    await expect(page.locator('main [role="region"][aria-roledescription="carousel"]')).toHaveCount(
      0,
    );
    await expect(page.locator('main input, main select')).toHaveCount(0);
    const cover = await rows.first().locator('> div').first().boundingBox();
    const text = await rows.first().locator('> div').nth(1).boundingBox();
    if (!cover || !text) throw new Error('row has no box');
    expect(cover.x).toBeLessThan(text.x);
    expect(Math.abs(cover.y - text.y)).toBeLessThan(40);
  });

  test('the project page order, the live link and the next link of the last project', async ({
    page,
  }) => {
    await page.goto(`${e2eEnv.webUrl}${PROJECTS_PATH}/${firstProjectId}`);
    const headings = await page.locator('main h1, main h2').allInnerTexts();
    expect(headings.slice(0, 5)).toEqual([
      'Harbor Console',
      'Challenge',
      'Approach',
      'Outcome',
      'Work',
    ]);
    const live = page.getByRole('link', { name: /Open the live site/ });
    await expect(live).toHaveAttribute('rel', 'noopener noreferrer');
    expect(await live.getAttribute('target')).toBeNull();
    const links = await page
      .locator('main nav a')
      .evaluateAll((anchors) => anchors.map((anchor) => anchor.getAttribute('href')));
    expect(links).toHaveLength(1);
    await page.goto(`${e2eEnv.webUrl}${PROJECTS_PATH}`);
    const hrefs = await page
      .locator('main ul > li h2 a')
      .evaluateAll((anchors) => anchors.map((anchor) => anchor.getAttribute('href')));
    const last = hrefs.at(-1) ?? '';
    await page.goto(`${e2eEnv.webUrl}${last}`);
    await expect(page.locator('main nav a')).toHaveAttribute('href', hrefs[0] ?? '');
  });

  for (const width of [320, 390, 1280]) {
    test(`Tab reaches every link and button in order with a visible focus below the header at ${width} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      await page.goto(`${e2eEnv.webUrl}${ABOUT_ME_PATH}`);
      expect(
        await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
        'sideways scroll',
      ).toBeLessThanOrEqual(0);
      const expectedCount = await page
        .locator('main a[href], main button:not([disabled]), header a[href], header button')
        .count();
      const seen: string[] = [];
      for (let press = 0; press < expectedCount + 30; press += 1) {
        await page.keyboard.press('Tab');
        const state = await page.evaluate((headerSelector) => {
          const active = document.activeElement;
          if (!active || active === document.body) return null;
          const box = active.getBoundingClientRect();
          const header = document.querySelector(headerSelector)?.getBoundingClientRect();
          const style = getComputedStyle(active);
          return {
            label: (active.getAttribute('aria-label') ?? active.textContent ?? '')
              .trim()
              .slice(0, 30),
            tag: `${active.tagName} ${active.getAttribute('class') ?? ''} ${active.getAttribute('aria-roledescription') ?? ''} ${style.outline} ${style.boxShadow}`.slice(
              0,
              400,
            ),
            inHeader:
              active.closest('header, nextjs-portal') !== null ||
              active.tagName === 'NEXTJS-PORTAL',
            isSkipLink: active.getAttribute('href') === '#page-main',
            top: box.top,
            bottom: box.bottom,
            headerBottom: header?.bottom ?? 0,
            ring:
              (style.outlineStyle !== 'none' && parseFloat(style.outlineWidth) > 0) ||
              style.boxShadow
                .replace(/rgba\(0, 0, 0, 0\) 0px 0px 0px 0px/g, '')
                .replace(/[ ,]|none/g, '') !== '',
          };
        }, 'header');
        if (!state) continue;
        seen.push(state.label);
        if (state.inHeader) continue;
        /** The skip link is fixed over the header on purpose while it has the focus (AM-18). */
        const underHeader = !state.isSkipLink && state.top < state.headerBottom && state.bottom > 0;
        expect(underHeader, `${state.label} is under the header`).toBe(false);
        expect(state.ring, `${state.label} ${state.tag} shows no focus ring`).toBe(true);
      }
      expect(seen.join(' | ')).toContain('See my projects');
      expect(seen.join(' | ')).toContain('Next projects');
      expect(seen.indexOf('See my projects')).toBeLessThan(seen.indexOf('Next projects'));
    });
  }

  test('a project with only a name shows the name and leaves every other part out', async ({
    page,
    request,
  }) => {
    test.skip(seededProjectIds.length === 0, 'the projects were not created by this spec');
    const ownerToken = await ownerApiToken(request);
    const bare = await publishCollectionDocument(request, ownerToken, PROJECT_SLUG, {
      values: { name: 'Bare Name Only', sortOrder: 99 },
      components: {},
    });
    try {
      await page.goto(`${e2eEnv.webUrl}${PROJECTS_PATH}/${bare.documentId}`);
      await expect(page.locator('main h1')).toHaveText('Bare Name Only');
      await expect(page.locator('main h2')).toHaveCount(0);
      await expect(page.locator('main aside')).toHaveCount(0);
      await expect(page.locator('main dl')).toHaveCount(0);
      await expect(page.getByRole('link', { name: /Open the live site/ })).toHaveCount(0);
    } finally {
      await bare.restore(request);
    }
  });

  test('back keeps the slider position', async ({ page }) => {
    test.setTimeout(BACK_TEST_TIMEOUT_MS);
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(`${e2eEnv.webUrl}${ABOUT_ME_PATH}`);
    const next = page.getByRole('button', { name: 'Next projects' });
    await next.click();
    await next.click();
    await expect(positionOf(page)).toHaveText('3-5 / 10', { timeout: SETTLE_WAIT_MS * 3 });
    const card = page.getByRole('region', { name: 'More projects' }).locator('.ab-slider__slide a');
    await card.nth(3).click();
    await expect(page).toHaveURL(new RegExp(`${PROJECTS_PATH}/[0-9a-f-]{36}$`));
    await page.goBack();
    await expect(positionOf(page)).toHaveText('3-5 / 10');
  });

  // The next test unpublishes projects, so the tests that need the slider stay above it.
  const SHOWN_WITH_FEW_PROJECTS = [
    { published: 5, slider: 1, selectedLinks: 2 },
    { published: 3, slider: 1, selectedLinks: 2 },
    { published: 2, slider: 0, selectedLinks: 2 },
    { published: 1, slider: 0, selectedLinks: 1 },
  ] as const;

  test('the selected work and the slider follow the number of published projects', async ({
    page,
    request,
  }) => {
    test.skip(seededProjectIds.length === 0, 'the projects were not created by this spec');
    const ownerToken = await ownerApiToken(request);
    const hrefIds = seededProjectIds;
    const unpublish = async (id: string): Promise<void> => {
      const response = await request.post(
        apiUrl(API_PATHS.collectionDocumentUnpublish(PROJECT_SLUG, id)),
        { headers: bearer(ownerToken) },
      );
      expect(response.status(), `${id} ${await response.text()}`).toBeLessThan(HTTP.BAD_REQUEST);
    };
    await unpublish(hrefIds[12] ?? '');
    let unpublishedFrom = 12;
    await page.setViewportSize({ width: 1280, height: 800 });
    for (const expected of SHOWN_WITH_FEW_PROJECTS) {
      for (let index = expected.published; index < unpublishedFrom; index += 1)
        await unpublish(hrefIds[index] ?? '');
      unpublishedFrom = expected.published;
      await page.goto(`${e2eEnv.webUrl}${ABOUT_ME_PATH}`);
      const selected = page.getByRole('region', { name: 'Projects', exact: true }).locator('h3 a');
      await expect(selected, `${expected.published} published`).toHaveCount(expected.selectedLinks);
      await expect(
        page.getByRole('region', { name: 'More projects' }),
        `${expected.published} published`,
      ).toHaveCount(expected.slider);
      await expect(page.getByRole('button', { name: 'Next projects' })).toHaveCount(0);
    }
    await page.goto(`${e2eEnv.webUrl}${PROJECTS_PATH}/${hrefIds[0] ?? ''}`);
    await expect(page.locator('main nav')).toHaveCount(0);
  });

  /** The four pages of the feature, the project page by its first id. */
  const pagePaths = (): string[] => [
    ABOUT_ME_PATH,
    PROJECTS_PATH,
    `${PROJECTS_PATH}/${firstProjectId}`,
    PERSONAL_PATH,
  ];

  /** Elements of `main` that the reveal effect still holds at no opacity. */
  const hiddenTextCount = (page: Page): Promise<number> =>
    page.evaluate(
      () =>
        [...document.querySelectorAll<HTMLElement>('main *')].filter(
          (element) => element.style.opacity === '0',
        ).length,
    );

  /**
   * The Next dev tools button exists only on the dev stack and takes a Tab stop of its own; the consent notice
   * is left as it is, because the skip link is the first Tab stop even while the notice shows (AM-18).
   */
  const clearBeforeFirstTab = async (page: Page): Promise<void> => {
    await page.evaluate(() => {
      for (const portal of document.querySelectorAll('nextjs-portal')) portal.remove();
    });
  };

  for (const width of [PHONE_WIDTH, DESKTOP_WIDTH]) {
    test(`Skip to content is the first Tab stop and moves the focus to main at ${width} px`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: 800 });
      for (const pagePath of pagePaths()) {
        await page.goto(`${e2eEnv.webUrl}${pagePath}`);
        await clearBeforeFirstTab(page);
        await page.keyboard.press('Tab');
        const skip = page.getByRole('link', { name: 'Skip to content' });
        await expect(skip, pagePath).toBeFocused();
        await expect(skip, pagePath).toBeInViewport();
        await page.keyboard.press('Enter');
        await expect(page.locator('main'), pagePath).toBeFocused();
        await expect(page.locator('main'), pagePath).toHaveCount(1);
      }
    });
  }

  test('opening a page from a link moves the focus to main', async ({ page }) => {
    await page.goto(`${e2eEnv.webUrl}${ABOUT_ME_PATH}`);
    await page
      .getByRole('region', { name: 'Projects', exact: true })
      .locator('h3 a')
      .first()
      .click();
    await expect(page).toHaveURL(new RegExp(`${PROJECTS_PATH}/[0-9a-f-]{36}`));
    await expect(page.locator('main')).toBeFocused();
  });

  test('every page holds its own head tags, and the share picture is a 1200 by 630 image', async ({
    page,
    request,
  }) => {
    for (const pagePath of pagePaths()) {
      await page.goto(`${e2eEnv.webUrl}${pagePath}`);
      const metaContent = (selector: string): Promise<string | null> =>
        page.locator(`head ${selector}`).first().getAttribute('content');
      expect((await page.title()).trim(), pagePath).not.toBe('');
      expect(await metaContent('meta[name="description"]'), pagePath).toBeTruthy();
      const canonical = await page.locator('head link[rel="canonical"]').getAttribute('href');
      expect(new URL(canonical ?? '').pathname, pagePath).toBe(pagePath);
      expect(await metaContent('meta[property="og:title"]'), pagePath).toBeTruthy();
      expect(await metaContent('meta[property="og:description"]'), pagePath).toBeTruthy();
      expect(await metaContent('meta[name="twitter:card"]'), pagePath).toBe('summary_large_image');
      const shareImage = await metaContent('meta[property="og:image"]');
      expect(new URL(shareImage ?? '').protocol, pagePath).toMatch(/^https?:$/);
      expect(await metaContent('meta[name="twitter:image"]'), pagePath).toBeTruthy();
      const response = await request.get(`${e2eEnv.webUrl}${new URL(shareImage ?? '').pathname}`);
      expect(response.status(), `${pagePath} share picture`).toBe(HTTP.OK);
      expect(response.headers()['content-type'], pagePath).toContain('image/png');
      const png = await response.body();
      expect(png.readUInt32BE(PNG_WIDTH_OFFSET), pagePath).toBe(SHARE_IMAGE_SIZE.width);
      expect(png.readUInt32BE(PNG_HEIGHT_OFFSET), pagePath).toBe(SHARE_IMAGE_SIZE.height);
    }
  });

  test('the share picture of an unknown project id answers 404', async ({ request }) => {
    const response = await request.get(
      `${e2eEnv.webUrl}${PROJECTS_PATH}/${UNKNOWN_PROJECT_ID}/${SHARE_IMAGE_FILE}`,
    );
    expect(response.status()).toBe(HTTP.NOT_FOUND);
  });

  test('the structured data names a ProfilePage and breadcrumbs and holds nothing private', async ({
    page,
  }) => {
    const privatePattern = /@[a-z0-9-]+\.[a-z]{2,}|mailto:|tel:|\+?\d[\d\s().-]{8,}\d/i;
    for (const pagePath of pagePaths()) {
      await page.goto(`${e2eEnv.webUrl}${pagePath}`);
      const blocks = await page.locator('script[type="application/ld+json"]').allTextContents();
      expect(blocks.length, pagePath).toBeGreaterThan(0);
      const types = blocks.map((block) => (JSON.parse(block) as { '@type': string })['@type']);
      expect(types, pagePath).toContain(
        pagePath === ABOUT_ME_PATH ? 'ProfilePage' : 'BreadcrumbList',
      );
      for (const block of blocks) {
        /** Addresses carry ids with long digit runs, so only the texts around them are matched. */
        const textsOnly = block.replace(/https?:\/\/[^"]+/g, '');
        expect(textsOnly, pagePath).not.toMatch(privatePattern);
        expect(block.toLowerCase(), pagePath).not.toMatch(
          /telephone|"email"|address"|worksfor|birth/,
        );
      }
      if (pagePath === ABOUT_ME_PATH) {
        const profile = JSON.parse(blocks[0] ?? '{}') as { mainEntity?: { '@type'?: string } };
        expect(profile.mainEntity?.['@type']).toBe('Person');
      }
    }
  });

  test('the sitemap lists an About me page only while it answers 200, and a published project page too', async ({
    request,
  }) => {
    const response = await request.get(`${e2eEnv.webUrl}${SITEMAP_PATH}`);
    expect(response.status()).toBe(HTTP.OK);
    const locations = [...(await response.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map(
      (match) => new URL(match[1] ?? '').pathname,
    );
    for (const pagePath of pagePaths()) {
      const answered = (await request.get(`${e2eEnv.webUrl}${pagePath}`)).status();
      expect(locations.includes(pagePath), pagePath).toBe(answered === HTTP.OK);
    }
    for (const pathname of locations.filter((location) => location.startsWith(ABOUT_ME_PATH))) {
      expect((await request.get(`${e2eEnv.webUrl}${pathname}`)).status(), pathname).toBe(HTTP.OK);
    }
  });

  test('the server HTML holds the texts with no hiding style, and script off shows every text', async ({
    browser,
    request,
  }) => {
    const context = await browser.newContext({ javaScriptEnabled: false });
    const page = await context.newPage();
    try {
      for (const pagePath of pagePaths()) {
        const html = await (await request.get(`${e2eEnv.webUrl}${pagePath}`)).text();
        expect(html, pagePath).not.toMatch(/style="[^"]*opacity:\s*0[;"]/);
        await page.goto(`${e2eEnv.webUrl}${pagePath}`);
        expect(await hiddenTextCount(page), pagePath).toBe(0);
        await expect(page.locator('main h1')).toBeVisible();
      }
    } finally {
      await context.close();
    }
  });

  test('under reduced motion no text is hidden and no page effect loads gsap or lenis', async ({
    page,
  }) => {
    const requested: string[] = [];
    let opened = '';
    page.on('request', (outgoing) => {
      const isSliderChunk = opened === SLIDER_PAGE_PATH && /gsap/i.test(outgoing.url());
      if (ANIMATION_LIBRARY_REQUEST.test(outgoing.url()) && !isSliderChunk)
        requested.push(`${opened} ${outgoing.url()}`);
    });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const pagePath of pagePaths()) {
      opened = pagePath;
      await page.goto(`${e2eEnv.webUrl}${pagePath}`);
      await page.keyboard.press('End');
      expect(await hiddenTextCount(page), pagePath).toBe(0);
      await expect(page.locator('html.lenis'), pagePath).toHaveCount(0);
    }
    expect(requested).toEqual([]);
  });

  test('no text stays hidden after a fast scroll to the end, and none after a return by Back', async ({
    page,
  }) => {
    await page.setViewportSize({ width: PHONE_WIDTH, height: 800 });
    for (const pagePath of pagePaths()) {
      await page.goto(`${e2eEnv.webUrl}${pagePath}`);
      await page.keyboard.press('End');
      await expect
        .poll(() => hiddenTextCount(page), { timeout: MOTION_SETTLE_TIMEOUT_MS, message: pagePath })
        .toBe(0);
    }
    await page.goto(`${e2eEnv.webUrl}${ABOUT_ME_PATH}`);
    await page.keyboard.press('End');
    await page.goto(`${e2eEnv.webUrl}${PROJECTS_PATH}`);
    await page.goBack();
    await expect(page.locator('main h1')).toBeVisible();
    await page.keyboard.press('End');
    await expect
      .poll(() => hiddenTextCount(page).catch(() => -1), { timeout: MOTION_SETTLE_TIMEOUT_MS })
      .toBe(0);
  });

  test('the smooth scroll runs on the About me pages and is gone after leaving, also by Back', async ({
    page,
  }) => {
    await page.setViewportSize({ width: DESKTOP_WIDTH, height: 800 });
    await page.goto(`${e2eEnv.webUrl}${ABOUT_ME_PATH}`);
    await expect(page.locator('html.lenis')).toHaveCount(1);
    await page.goto(`${e2eEnv.webUrl}/`);
    await expect(page.locator('html.lenis')).toHaveCount(0);
    await page.goBack();
    await expect(page.locator('html.lenis')).toHaveCount(1);
  });

  test('a menu entry jumps to its section and the section is visible with the focus on it', async ({
    page,
  }) => {
    await page.setViewportSize({ width: DESKTOP_WIDTH, height: 800 });
    await page.goto(`${e2eEnv.webUrl}${PERSONAL_PATH}`);
    const entries = page.getByRole('navigation', { name: 'On this page' }).getByRole('link');
    const count = await entries.count();
    test.skip(count < 2, 'the personal page has fewer than two menu entries');
    const target = entries.nth(count - 1);
    const anchor = (await target.getAttribute('href'))?.replace(/^.*#/, '') ?? '';
    await target.click();
    const section = page.locator(`[id="${anchor}"]`);
    await expect(section).toBeInViewport({ timeout: MOTION_SETTLE_TIMEOUT_MS });
    await expect(section).toBeFocused();
    await expect(page).toHaveURL(new RegExp(`#${anchor}$`));
    await expect.poll(() => hiddenTextCount(page), { timeout: MOTION_SETTLE_TIMEOUT_MS }).toBe(0);
  });

  test('no request of the four pages asks for CV data', async ({ page }) => {
    const urls: string[] = [];
    page.on('request', (outgoing) => {
      urls.push(`${outgoing.url()} ${outgoing.postData() ?? ''}`);
    });
    for (const pagePath of pagePaths()) await page.goto(`${e2eEnv.webUrl}${pagePath}`);
    expect(urls.filter((entry) => /\/cv\b|\bcv[-_]|page-cv/i.test(entry))).toEqual([]);
  });

  /** Last in the serial run: a violation here stops no case after it. */
  for (const colorScheme of ['light', 'dark'] as const) {
    test(`the four pages pass the automated accessibility check in the ${colorScheme} theme`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: DESKTOP_WIDTH, height: 800 });
      await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' });
      const violations: string[] = [];
      for (const pagePath of pagePaths()) {
        await page.goto(`${e2eEnv.webUrl}${pagePath}`);
        await expect(page.locator('main h1')).toHaveCount(1);
        const result = await new AxeBuilder({ page }).withTags(ACCESSIBILITY_TAGS).analyze();
        violations.push(
          ...result.violations.map(
            ({ id, nodes }) =>
              `${pagePath} ${id}: ${nodes.map((node) => node.target.join(' ')).join(' | ')}`,
          ),
        );
      }
      expect(violations).toEqual([]);
    });
  }
});
