import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { expect, test, type Page } from '@playwright/test';

import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import { HTTP } from '../src/E2e.constants';
import { e2eEnv } from '../src/E2e.env';
import { publishSingleDocument, type RestoreDocument } from '../src/PublishedDocument.fixture';
import { bearer, ownerApiToken } from '../src/Session.fixture';
import { writeSeedContentFiles } from '../src/SmokeDatabase.client';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });

const PERSONAL_SLUG = 'page-project-personal';
const ABOUT_ME_SLUG = 'page-about-me';
const PERSONAL_PATH = '/about-me/personal';
const ABOUT_ME_PATH = '/about-me';
const MENU_LABEL = 'On this page';
/** Set to 1 to leave the seeded page on the stack for a manual walk; the next spec file's snapshot restore removes it. */
const KEEP_CONTENT_ENV = 'PERSONAL_PROJECT_KEEP_CONTENT';
const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 800 };
const LANDING_TOLERANCE_PX = 2;
const SCROLL_STEP_PX = 40;
/** The phone page is long: the walk in small steps takes about 30 s on its own. */
const READING_WALK_TIMEOUT_MS = 90_000;
const FILLER_PARAGRAPHS = 6;
const SECTION_ANCHORS = [
  'overview',
  'how-it-works',
  'sequence',
  'layers',
  'roles',
  'short-one',
  'closing',
];
/** Nine sections, one of them with an invalid anchor and so no menu entry. */
const MENU_ENTRY_COUNT = 8;
/** Every menu entry is marked once on the way down, the short sections before the last included (AM-14). */
const MARKED_IN_READING_ORDER = [
  ...SECTION_ANCHORS.slice(0, 5),
  'bad-block',
  'short-one',
  'closing',
];
const ROLE_NAMES = ['Owner', 'Reader', 'Guest'];

const filler = (): string =>
  `<p>${'Content stays apart from presentation, so a page changes without a release. '.repeat(6)}</p>`.repeat(
    FILLER_PARAGRAPHS,
  );

const block = (kind: string, extra: Record<string, unknown>) => ({
  values: { kind, ...extra },
});

const section = (anchor: string, menuGroup: string, title: string, blocks: object[]) => ({
  values: { anchor, menuGroup, menuTitle: title, title },
  components: { blocks },
});

/** The personal page the specs read: every block kind, a broken block, an invalid anchor and short last sections. */
function personalPageBody(): object {
  return {
    values: {
      cardTitle: 'Harbor, a small content engine',
      cardDescription: '<p>A personal project.</p>',
      pageButton: 'Read the story',
      title: 'Harbor',
      introduction: '<p>Harbor is a small content engine.</p>',
      repositoryLabel: 'View the repository',
      repositoryLink: 'https://example.com/harbor',
      backLabel: 'Back to About me',
      menuLabel: MENU_LABEL,
    },
    components: {
      steps: [
        { values: { title: 'Define', description: 'Describe the fields.' } },
        { values: { title: 'Write', description: 'Fill it in.' } },
        { values: { title: 'Read', description: 'It shows on the site.' } },
      ],
      highlights: [
        { values: { title: 'Typed', description: 'Every field has a type.' } },
        { values: { title: 'Draft', description: 'Nothing goes live by accident.' } },
        { values: { title: 'One API', description: 'The site reads what the editor saves.' } },
      ],
      sections: [
        section('overview', 'Product', 'Overview', [
          block('text', { body: filler() }),
          block('points', {
            data: { items: [{ title: 'Typed', text: 'Every field has a type.' }] },
          }),
        ]),
        section('how-it-works', 'Product', 'How it works', [
          block('flow', {
            data: {
              steps: [
                { title: 'Define', text: 'Describe the fields.' },
                { title: 'Write', text: 'Fill it in.' },
                { title: 'Publish', text: 'Make it live.' },
                { title: 'Read', text: 'It shows on the site.' },
              ],
            },
          }),
          block('text', { body: filler() }),
        ]),
        section('sequence', 'Behind it', 'Sequence', [
          block('sequence', {
            data: {
              lanes: ['Editor', 'API', 'Site'],
              messages: [
                { from: 'Editor', to: 'API', text: 'Save the article' },
                { from: 'API', to: 'Site', text: 'Serve the article' },
              ],
            },
          }),
          block('text', { body: filler() }),
        ]),
        section('layers', 'Behind it', 'Layers', [
          block('layers', {
            data: {
              rows: [
                {
                  boxes: [{ title: 'Site', text: 'What visitors read.' }],
                  arrowsBelow: ['reads'],
                },
                { boxes: [{ title: 'API', text: 'Typed content.' }, { title: 'Editor' }] },
              ],
            },
          }),
          block('table', { data: { rows: [['Language', 'TypeScript']] } }),
          block('text', { body: filler() }),
        ]),
        section('roles', 'Behind it', 'Roles', [
          block('roles', {
            data: {
              document: 'title: Harbor\nstatus: draft',
              roles: ROLE_NAMES.map((name) => ({
                name,
                note: `What ${name} sees.`,
                answer: `answer for ${name}`,
              })),
            },
          }),
          block('text', { body: filler() }),
        ]),
        section('bad-block', 'Behind it', 'Bad block', [
          block('text', { body: '<p>This text stays.</p>' }),
          block('flow', { data: { steps: [{ title: 'Only one step' }] } }),
        ]),
        section('Bad Anchor', 'Behind it', 'Bad anchor section', [
          block('text', { body: '<p>This section has no menu entry.</p>' }),
        ]),
        section('short-one', 'Behind it', 'Short one', [block('text', { body: '<p>Short.</p>' })]),
        section('closing', 'Behind it', 'Closing', [block('text', { body: '<p>The end.</p>' })]),
      ],
    },
  };
}

const horizontalOverflow = (page: Page): Promise<boolean> =>
  page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

/** A CSS locator, so the entry is found also while a phone's closed list is not rendered. */
const currentEntries = (page: Page) =>
  page.locator(`nav[aria-label="${MENU_LABEL}"] a[aria-current="location"]`);

/** The bottom edge of what sticks to the top of the window: the site header, and from a phone the menu bar too. */
async function stuckBottomOf(page: Page, isPhone: boolean): Promise<number> {
  const header = await page.locator('header').first().boundingBox();
  const bar = isPhone ? await page.locator('details > summary').boundingBox() : null;
  return Math.max(header ? header.y + header.height : 0, bar ? bar.y + bar.height : 0);
}

async function expectHeadingUnderStuck(page: Page, anchor: string, isPhone: boolean) {
  const heading = page.locator(`section#${anchor} h2`);
  await expect
    .poll(async () => (await heading.boundingBox())?.y ?? -1, { timeout: 5000 })
    .toBeGreaterThanOrEqual((await stuckBottomOf(page, isPhone)) - LANDING_TOLERANCE_PX);
}

async function openPersonal(page: Page, size: { width: number; height: number }, hash = '') {
  await page.setViewportSize(size);
  const response = await page.goto(`${e2eEnv.webUrl}${PERSONAL_PATH}${hash}`);
  expect(response?.status()).toBe(200);
  await expect(page.locator('main h1')).toHaveText('Harbor');
}

/** The anchors marked while the page is scrolled to its end in small steps. */
async function markedWhileScrolling(page: Page): Promise<string[]> {
  const marked: string[] = [];
  const max = await page.evaluate(() => document.documentElement.scrollHeight - window.innerHeight);
  for (let y = 0; y <= max + SCROLL_STEP_PX; y += SCROLL_STEP_PX) {
    await page.evaluate((top) => window.scrollTo(0, top), y);
    await page.waitForTimeout(80);
    const href = await currentEntries(page).first().getAttribute('href');
    const anchor = href?.replace('#', '') ?? '';
    if (anchor && !marked.includes(anchor)) marked.push(anchor);
  }
  return marked;
}

/** apps/web `/about-me/personal`: the section menu and what only a browser shows (about-me flow). */
test.describe('personal project page', { tag: ['@web', '@cms-api', '@public-site'] }, () => {
  test.describe.configure({ retries: 0 });
  const restores: RestoreDocument[] = [];

  test.beforeAll(async ({ request }) => {
    const token = await ownerApiToken(request);
    restores.push(await publishSingleDocument(request, token, PERSONAL_SLUG, personalPageBody()));
    const published = await request.get(
      `${apiUrl(API_PATHS.singleDocument(ABOUT_ME_SLUG))}?status=published`,
      { headers: bearer(token) },
    );
    expect(published.status()).toBe(HTTP.OK);
    if (((await published.json()) as { data: unknown }).data !== null) return;
    const workDir = mkdtempSync(path.join(tmpdir(), 'personal-project-e2e-'));
    writeSeedContentFiles(workDir);
    const body = JSON.parse(
      readFileSync(path.join(workDir, 'single', `${ABOUT_ME_SLUG}.json`), 'utf8'),
    ) as object;
    rmSync(workDir, { recursive: true, force: true });
    restores.push(await publishSingleDocument(request, token, ABOUT_ME_SLUG, body));
  });

  test.afterAll(async ({ request }) => {
    if (process.env[KEEP_CONTENT_ENV] === '1') return;
    for (const restore of restores.reverse()) await restore(request);
  });

  test('at 1280 px the menu stays in view and a click lands the heading under the header', async ({
    page,
  }) => {
    await openPersonal(page, DESKTOP);
    const nav = page.getByRole('navigation', { name: MENU_LABEL });
    await expect(nav.getByRole('link')).toHaveCount(MENU_ENTRY_COUNT);
    await expect(nav.getByRole('link', { name: 'Bad anchor section' })).toHaveCount(0);
    expect(await horizontalOverflow(page)).toBe(false);
    const top = (await nav.boundingBox())?.y ?? -1;
    await page.evaluate(() => window.scrollTo(0, 900));
    await page.waitForTimeout(300);
    const scrolled = await nav.boundingBox();
    expect(scrolled?.y).toBeGreaterThanOrEqual(0);
    expect(scrolled?.y).toBeLessThan(top + 1);
    await nav.getByRole('link', { name: 'Sequence' }).click();
    await expect(page).toHaveURL(/#sequence$/);
    await expectHeadingUnderStuck(page, 'sequence', false);
    await expect(currentEntries(page)).toHaveText('Sequence');
    expect(await horizontalOverflow(page)).toBe(false);
  });

  test('at 390 px the menu is a bar that opens a list, closes on a choice and lands under the bars', async ({
    page,
  }) => {
    await openPersonal(page, PHONE);
    const bar = page.locator('details > summary');
    await expect(bar).toBeVisible();
    await expect(bar).toContainText('Overview');
    await bar.click();
    const nav = page.getByRole('navigation', { name: MENU_LABEL });
    await expect(nav).toBeVisible();
    await nav.getByRole('link', { name: 'Layers' }).click();
    await expect(page).toHaveURL(/#layers$/);
    await expect(nav).toBeHidden();
    await expect(bar).toContainText('Layers');
    await expectHeadingUnderStuck(page, 'layers', true);
    expect(await horizontalOverflow(page)).toBe(false);
  });

  for (const [name, size] of [
    ['1280', DESKTOP],
    ['390', PHONE],
  ] as const) {
    test(`at ${name} px the marked entry follows the reader and the last section is marked at the end`, async ({
      page,
    }) => {
      test.setTimeout(READING_WALK_TIMEOUT_MS);
      await openPersonal(page, size);
      const marked = await markedWhileScrolling(page);
      expect(marked[0]).toBe('overview');
      expect(marked).toEqual(MARKED_IN_READING_ORDER);
      await page.keyboard.press('End');
      await expect(currentEntries(page)).toHaveAttribute('href', '#closing');
      await expect(currentEntries(page)).toHaveCount(1);
      expect(marked.at(-1)).toBe('closing');
    });
  }

  test('anchors are plain links with a matching id in the server HTML, and work with script off', async ({
    browser,
    request,
  }) => {
    const html = await (await request.get(`${e2eEnv.webUrl}${PERSONAL_PATH}`)).text();
    for (const anchor of SECTION_ANCHORS) {
      expect(html, anchor).toContain(`href="#${anchor}"`);
      expect(html, anchor).toContain(`id="${anchor}"`);
    }
    expect(html).not.toContain('href="#Bad Anchor"');
    const context = await browser.newContext({
      javaScriptEnabled: false,
      viewport: DESKTOP,
    });
    const plain = await context.newPage();
    await plain.goto(`${e2eEnv.webUrl}${PERSONAL_PATH}#roles`);
    await expect(plain.locator('section#roles h2')).toBeInViewport();
    await expectHeadingUnderStuck(plain, 'roles', false);
    await context.close();
  });

  test('a shared link opens on its section with the heading in view', async ({ page }) => {
    await openPersonal(page, DESKTOP, '#how-it-works');
    await expectHeadingUnderStuck(page, 'how-it-works', false);
    await expect(page.locator('section#how-it-works h2')).toBeInViewport();
  });

  test('a broken block drops alone and its section and the others stay', async ({ page }) => {
    await openPersonal(page, DESKTOP);
    const broken = page.locator('section#bad-block');
    await expect(broken.locator('h2')).toHaveText('Bad block');
    await expect(broken).toContainText('This text stays.');
    await expect(broken.getByText('Only one step')).toHaveCount(0);
    await expect(page.locator('section#how-it-works')).toContainText('Publish');
    const anchorless = page.locator('main section', { hasText: 'Bad anchor section' });
    await expect(anchorless).toHaveCount(1);
    await expect(anchorless).not.toHaveAttribute('id', /./);
  });

  test('the roles block is operated by keyboard', async ({ page }) => {
    await openPersonal(page, DESKTOP);
    const roles = page.locator('section#roles');
    const buttons = roles.getByRole('button');
    await expect(buttons).toHaveCount(ROLE_NAMES.length);
    await buttons.first().focus();
    await expect(buttons.first()).toHaveAttribute('aria-pressed', 'true');
    await page.keyboard.press('Tab');
    await expect(buttons.nth(1)).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(buttons.nth(1)).toHaveAttribute('aria-pressed', 'true');
    await expect(roles).toContainText('answer for Reader');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Space');
    await expect(buttons.nth(2)).toHaveAttribute('aria-pressed', 'true');
    await expect(roles).toContainText('answer for Guest');
    await page.keyboard.press('Space');
    await expect(buttons.nth(2)).toHaveAttribute('aria-pressed', 'true');
    await expect(buttons.first()).toHaveAttribute('aria-pressed', 'false');
  });

  test('the diagrams fit a 320 px window', async ({ page }) => {
    await openPersonal(page, { width: 320, height: 800 });
    for (const anchor of ['how-it-works', 'sequence', 'layers']) {
      await page.locator(`section#${anchor}`).scrollIntoViewIfNeeded();
      expect(await horizontalOverflow(page), anchor).toBe(false);
    }
  });

  test('the way back goes to /about-me and Back returns', async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await page.goto(`${e2eEnv.webUrl}${ABOUT_ME_PATH}`);
    await page
      .getByRole('link', { name: /Read the story/ })
      .first()
      .click();
    await expect(page).toHaveURL(new RegExp(`${PERSONAL_PATH}$`));
    await expect(page.getByRole('link', { name: /Back to About me/ })).toHaveAttribute(
      'href',
      ABOUT_ME_PATH,
    );
    await page.goBack();
    await expect(page).toHaveURL(new RegExp(`${ABOUT_ME_PATH}$`));
  });
});
