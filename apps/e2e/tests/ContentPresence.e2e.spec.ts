import { expect, test, type BrowserContext, type Page, type Request } from '@playwright/test';

import {
  createRoleWithRows,
  deleteRoleAndRetireAccounts,
  inviteAccount,
} from '../src/Accounts.fixture';
import { API_PATHS } from '../src/Api.endpoints';
import {
  ADMIN_COPY,
  contentNewPath,
  PRESENCE_HEARTBEAT_MS,
  PRESENCE_TTL_MS,
} from '../src/Apps.contract';
import { skipWithoutContentTypes } from '../src/ContentTypes.fixture';
import { PAGE_CV_B_SLUG, RUN_ID } from '../src/E2e.constants';
import { e2eEnv } from '../src/E2e.env';
import { ownerApiToken, signInAs } from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });
skipWithoutContentTypes(PAGE_CV_B_SLUG);

const copy = ADMIN_COPY.content;
const EDIT_URL = /\/content\/page-cv-b\/[0-9a-f-]{36}$/;
const BEAT_WAIT_MS = PRESENCE_HEARTBEAT_MS + 10_000;
/** Server TTL (150 s) plus one beat (60 s) plus slack. */
const EXPIRY_WAIT_MS = PRESENCE_TTL_MS + PRESENCE_HEARTBEAT_MS + 10_000;
/** The longest test waits one beat window, then the expiry, after the page load. */
const TEST_TIMEOUT_MS = BEAT_WAIT_MS + EXPIRY_WAIT_MS + 60_000;
const EDITOR_EMAIL = `e2e-presence-${RUN_ID}@domain.localhost`;
const EDITOR_NAME = `Presence ${RUN_ID}`;
const EDITOR_PASSWORD = `${e2eEnv.ownerPassword.slice(0, 40)}-presence`;
/** Custom ranks run from 11 to 39. */
const EDITOR_ROLE_RANK = 24;
const EDITOR_ROLE = {
  slug: `e2e-presence-${RUN_ID}`,
  name: `E2E presence editor ${RUN_ID}`,
  rank: EDITOR_ROLE_RANK,
};
const EDITOR_ROLE_ROWS = [
  { subject: PAGE_CV_B_SLUG, action: 'read' },
  { subject: PAGE_CV_B_SLUG, action: 'update' },
];
const ALSO_ON = /is also on this document\.$/;

const isBeat = (request: Request) =>
  request.url().includes(API_PATHS.PRESENCE_SEGMENT) && request.method() === 'POST';

function recordBeats(page: Page) {
  const beats: Request[] = [];
  const onRequest = (request: Request) => {
    if (isBeat(request)) beats.push(request);
  };
  page.on('request', onRequest);
  return { beats, stop: () => page.off('request', onRequest) };
}

const banner = (page: Page) => page.getByText(ALSO_ON);
const position = (page: Page) => page.getByLabel('Position', { exact: true });

async function open(page: Page, url: string) {
  await page.goto(url);
  await expect(position(page)).toBeVisible();
}

test.describe.serial(
  'presence banner (page-cv-b, two accounts)',
  { tag: ['@cms-admin', '@cms-api', '@content-editing'] },
  () => {
    test.setTimeout(TEST_TIMEOUT_MS);
    let ownerContext: BrowserContext;
    let editorContext: BrowserContext;
    let owner: Page;
    let editor: Page;
    let editUrl = '';
    let ownerToken = '';
    let roleId = '';
    const consoleProblems: string[] = [];

    test.beforeAll(async ({ browser }) => {
      ownerContext = await browser.newContext();
      owner = await ownerContext.newPage();
      owner.on('pageerror', (error) => consoleProblems.push(error.message));
      await signInAs(owner, e2eEnv.ownerEmail, e2eEnv.ownerPassword);
    });

    test.afterAll(async ({ request }) => {
      await editorContext?.close();
      await ownerContext.close();
      if (roleId !== '') await deleteRoleAndRetireAccounts(request, ownerToken, roleId);
    });

    test('setup: a draft and a second account that can edit it', async ({ browser, request }) => {
      await owner.goto(contentNewPath(PAGE_CV_B_SLUG));
      await position(owner).fill(`Presence ${RUN_ID}`);
      await owner.keyboard.press('Enter');
      await expect(owner).toHaveURL(EDIT_URL);
      editUrl = owner.url();

      ownerToken = await ownerApiToken(request);
      roleId = await createRoleWithRows(request, ownerToken, EDITOR_ROLE, EDITOR_ROLE_ROWS);
      editor = await inviteAccount(
        owner,
        browser,
        {
          email: EDITOR_EMAIL,
          name: EDITOR_NAME,
          role: EDITOR_ROLE.name,
          password: EDITOR_PASSWORD,
        },
        (message) => consoleProblems.push(message),
      );
      editorContext = editor.context();
      await signInAs(editor, EDITOR_EMAIL, EDITOR_PASSWORD);
    });

    test('a single session sees no banner and sends one empty beat per period', async () => {
      const recorder = recordBeats(owner);
      await open(owner, editUrl);
      await expect.poll(() => recorder.beats.length).toBeGreaterThanOrEqual(1);
      expect(recorder.beats[0]?.postData() ?? '{}').toBe('{}');
      await expect(banner(owner)).toHaveCount(0);
      await expect(owner.getByRole('alert')).toHaveCount(0);
      recorder.stop();
    });

    test('two sessions see each other, never themselves', async () => {
      await open(editor, editUrl);
      await expect(banner(owner)).toContainText(EDITOR_NAME, {
        timeout: BEAT_WAIT_MS,
      });
      await expect(banner(editor)).toBeVisible();
      await expect(banner(editor)).not.toContainText(EDITOR_NAME);
    });

    test('leaving the page stops the beats; the other banner expires', async () => {
      const recorder = recordBeats(editor);
      await editor.goto(`/content/${PAGE_CV_B_SLUG}`);
      await editor.waitForLoadState('networkidle');
      const before = recorder.beats.length;
      await editor.waitForTimeout(BEAT_WAIT_MS);
      expect(recorder.beats.length).toBe(before);
      recorder.stop();
      await expect(banner(owner)).toHaveCount(0, { timeout: EXPIRY_WAIT_MS });
    });

    test('a new document sends no presence request', async () => {
      const recorder = recordBeats(owner);
      await owner.goto(contentNewPath(PAGE_CV_B_SLUG));
      await expect(position(owner)).toBeVisible();
      await owner.waitForTimeout(copyWait());
      expect(recorder.beats).toHaveLength(0);
      recorder.stop();
      expect(copy.presence.one('x')).toContain('x');
    });

    test('the console stayed free of page errors', () => {
      expect(consoleProblems).toEqual([]);
    });
  },
);

function copyWait(): number {
  return PRESENCE_HEARTBEAT_MS + 2_000;
}
