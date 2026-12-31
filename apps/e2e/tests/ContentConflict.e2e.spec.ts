import {
  expect,
  test,
  type BrowserContext,
  type Locator,
  type Page,
  type Request,
} from '@playwright/test';

import {
  createRoleWithRows,
  deleteRoleAndRetireAccounts,
  inviteAccount,
} from '../src/Accounts.fixture';
import { API_PATHS } from '../src/Api.endpoints';
import { ADMIN_COPY, contentNewPath } from '../src/Apps.contract';
import { skipWithoutContentTypes } from '../src/ContentTypes.fixture';
import { HTTP, PAGE_CV_B_SLUG, RUN_ID } from '../src/E2e.constants';
import { e2eEnv } from '../src/E2e.env';
import { contentSaveButton, fieldByLabel, openAllItems, toast } from '../src/Locators.fixture';
import { ownerApiToken, signInAs } from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });
skipWithoutContentTypes(PAGE_CV_B_SLUG);

const copy = ADMIN_COPY.content;
const merge = copy.conflict;
const list = copy.list;

/** Custom ranks run from 11 to 39. */
const MASKED_ROLE_RANK = 23;
const EDIT_URL = /\/content\/page-cv-b\/[0-9a-f-]{36}$/;
const DOCUMENTS_PATH = API_PATHS.collectionDocuments(PAGE_CV_B_SLUG);
const LANGUAGES = ['Alpha', 'Beta', 'Gamma'].map((name) => `${name} ${RUN_ID}`);

const mergeDialog = (page: Page) => page.getByRole('dialog', { name: merge.title });
// A language's header shows its name and level once filled, so the row is found by position.
const languageRow = (page: Page, index: number) =>
  page.getByRole('region', { name: 'Languages', exact: true }).locator('ol > li').nth(index);
const languageName = (page: Page, index: number) =>
  fieldByLabel(languageRow(page, index), 'Language');
const languageLevel = (page: Page, index: number) =>
  fieldByLabel(languageRow(page, index), 'Level');
/** One difference card: a fieldset named after what differs. */
const card = (dialog: Locator, title: string) =>
  dialog.getByRole('group', { name: title, exact: true });
const choose = (dialog: Locator, title: string, side: typeof merge.saved | typeof merge.mine) =>
  card(dialog, title).getByRole('radio', { name: side }).check();

const isWrite = (request: Request) =>
  request.url().includes(DOCUMENTS_PATH) && request.method() === 'PUT';
const bodyOf = (request: Request) =>
  JSON.parse(request.postData() ?? '{}') as Record<string, unknown>;

function recordPuts(page: Page) {
  const puts: Request[] = [];
  const onRequest = (request: Request) => {
    if (isWrite(request)) puts.push(request);
  };
  page.on('request', onRequest);
  return { puts, stop: () => page.off('request', onRequest) };
}

/** Saves and waits for the PUT to finish (any status). */
async function save(page: Page) {
  const [response] = await Promise.all([
    page.waitForResponse((r) => r.url().includes(DOCUMENTS_PATH) && r.request().method() === 'PUT'),
    contentSaveButton(page).click(),
  ]);
  return response;
}

async function open(page: Page, url: string) {
  await page.goto(url);
  await expect(fieldByLabel(page, 'Position')).toBeVisible();
  await openAllItems(page, 'Languages');
}

test.describe.serial(
  'owner: conflict merge modal (page-cv-b)',
  { tag: ['@cms-admin', '@cms-api', '@content-editing'] },
  () => {
    let context: BrowserContext;
    let a: Page;
    let b: Page;
    let editUrl = '';
    const consoleProblems: string[] = [];

    test.beforeAll(async ({ browser }) => {
      context = await browser.newContext();
      a = await context.newPage();
      b = await context.newPage();
      for (const p of [a, b]) {
        p.on('console', (message) => {
          if (message.type() === 'error') consoleProblems.push(message.text());
        });
        p.on('pageerror', (error) => consoleProblems.push(error.message));
      }
      await signInAs(a, e2eEnv.ownerEmail, e2eEnv.ownerPassword);
    });

    test.afterAll(async () => {
      await context.close();
    });

    test('setup: a draft with three languages', async () => {
      await a.goto(contentNewPath(PAGE_CV_B_SLUG));
      await fieldByLabel(a, 'Position').fill(`Base ${RUN_ID}`);
      for (const [index, name] of LANGUAGES.entries()) {
        await a.getByRole('button', { name: list.addSlot('Languages') }).click();
        await languageName(a, index).fill(name);
        await languageLevel(a, index).fill('Others');
      }
      await a.keyboard.press('Enter');
      await expect(a).toHaveURL(EDIT_URL);
      editUrl = a.url();
    });

    test('keep mine: modal lists the difference, default is Your version, PUT carries the new version', async () => {
      await open(b, editUrl);
      await open(a, editUrl);
      await fieldByLabel(b, 'Position').fill(`B1 ${RUN_ID}`);
      expect((await save(b)).ok()).toBe(true);

      await fieldByLabel(a, 'Position').fill(`A1 ${RUN_ID}`);
      const response = await save(a);
      expect(response.status()).toBe(HTTP.CONFLICT);
      const conflict = (await response.json()) as {
        details: { currentVersion: number };
      };

      const dialog = mergeDialog(a);
      await expect(dialog).toBeVisible();
      await expect(dialog).toContainText(merge.summary(1));
      // The alert stays behind the modal.
      await expect(a.locator('[role="alert"]')).toHaveCount(1);
      const position = card(dialog, 'Position');
      await expect(position).toContainText(`B1 ${RUN_ID}`);
      await expect(position).toContainText(`A1 ${RUN_ID}`);
      await expect(position.getByRole('radio', { name: merge.mine })).toBeChecked();

      const recorder = recordPuts(a);
      await dialog.getByRole('button', { name: merge.save }).click();
      await expect(dialog).toBeHidden();
      await expect(toast(a, copy.saved)).toBeVisible();
      recorder.stop();
      expect(recorder.puts).toHaveLength(1);
      const body = bodyOf(recorder.puts[0] as Request);
      expect(body['version']).toBe(conflict.details.currentVersion);
      expect(JSON.stringify(body['values'])).toContain(`A1 ${RUN_ID}`);
      await expect(fieldByLabel(a, 'Position')).toHaveValue(`A1 ${RUN_ID}`);
      await expect(a.locator('[role="alert"]')).toHaveCount(0);
    });

    /** The card of the one difference of this kind ("Removed", "Added", ...). */
    const cardOf = (dialog: Locator, change: string) =>
      dialog.getByRole('group').filter({ hasText: change });
    const pick = (dialog: Locator, change: string, side: string) =>
      cardOf(dialog, change).getByRole('radio', { name: side }).check();

    const languageNames = async (page: Page) =>
      page
        .getByRole('region', { name: 'Languages', exact: true })
        .getByLabel('Language', { exact: true })
        .evaluateAll((inputs) => inputs.map((input) => (input as HTMLInputElement).value));

    /** Both pages show the latest version; b saves `edit`, then a is stale. */
    async function staleA(edit: (page: Page) => Promise<void>) {
      await open(b, editUrl);
      await open(a, editUrl);
      await edit(b);
      expect((await save(b)).ok()).toBe(true);
    }

    test('item cases: removed, added, level and reorder each take either side', async () => {
      await staleA(async (page) => {
        await fieldByLabel(page, 'Position').fill(`B2 ${RUN_ID}`);
        await languageLevel(page, 1).fill('Intermediate');
      });
      await fieldByLabel(a, 'Position').fill(`A2 ${RUN_ID}`);
      await languageLevel(a, 0).fill('Proficient');
      await a.getByRole('button', { name: list.remove('Languages', 1) }).click();
      await a.getByRole('button', { name: list.addSlot('Languages') }).click();
      await languageName(a, 2).fill(`Delta ${RUN_ID}`);
      await a.getByRole('button', { name: list.moveUp('Languages', 1) }).click();
      expect((await save(a)).status()).toBe(HTTP.CONFLICT);

      const dialog = mergeDialog(a);
      await expect(dialog).toContainText(merge.summary(5));
      for (const change of Object.values(merge.change)) {
        await expect(cardOf(dialog, change).first()).toBeVisible();
      }
      // Position and the order take the saved side; the removal of Beta is
      // refused (Beta stays with B's level); the level edit and the new
      // item are kept.
      await choose(dialog, 'Position', merge.saved);
      await pick(dialog, merge.change.removed, merge.saved);
      await pick(dialog, merge.change.moved, merge.saved);
      await expect(
        cardOf(dialog, merge.change.added).getByRole('radio', {
          name: merge.mine,
        }),
      ).toBeChecked();

      await dialog.getByRole('button', { name: merge.save }).click();
      await expect(dialog).toBeHidden();
      await expect(toast(a, copy.saved)).toBeVisible();
      await expect(fieldByLabel(a, 'Position')).toHaveValue(`B2 ${RUN_ID}`);
      expect(await languageNames(a)).toEqual([
        LANGUAGES[0],
        LANGUAGES[1],
        LANGUAGES[2],
        `Delta ${RUN_ID}`,
      ]);
      await expect(languageLevel(a, 0)).toHaveValue('Proficient');
      await expect(languageLevel(a, 1)).toHaveValue('Intermediate');
    });

    test('item cases, other side: own removal, saved add, own order', async () => {
      await staleA(async (page) => {
        await languageLevel(page, 2).fill('Working Knowledge');
      });
      await a.getByRole('button', { name: list.remove('Languages', 2) }).click();
      await a.getByRole('button', { name: list.addSlot('Languages') }).click();
      await languageName(a, 3).fill(`Eps ${RUN_ID}`);
      await a.getByRole('button', { name: list.moveUp('Languages', 1) }).click();
      expect((await save(a)).status()).toBe(HTTP.CONFLICT);

      const dialog = mergeDialog(a);
      await pick(dialog, merge.change.added, merge.saved);
      await expect(
        cardOf(dialog, merge.change.removed).getByRole('radio', {
          name: merge.mine,
        }),
      ).toBeChecked();
      await dialog.getByRole('button', { name: merge.save }).click();
      await expect(dialog).toBeHidden();
      expect(await languageNames(a)).toEqual([LANGUAGES[1], LANGUAGES[0], `Delta ${RUN_ID}`]);
    });

    test('all saved: no PUT, the form reloads to the saved version', async () => {
      await staleA((page) => fieldByLabel(page, 'Position').fill(`B3 ${RUN_ID}`));
      await fieldByLabel(a, 'Position').fill(`A3 ${RUN_ID}`);
      expect((await save(a)).status()).toBe(HTTP.CONFLICT);
      const dialog = mergeDialog(a);
      await dialog.getByRole('button', { name: merge.takeAllSaved }).click();
      await expect(
        card(dialog, 'Position').getByRole('radio', { name: merge.saved }),
      ).toBeChecked();
      const recorder = recordPuts(a);
      await dialog.getByRole('button', { name: merge.save }).click();
      await expect(dialog).toBeHidden();
      await expect(fieldByLabel(a, 'Position')).toHaveValue(`B3 ${RUN_ID}`);
      await expect(a.locator('[role="alert"]')).toHaveCount(0);
      recorder.stop();
      expect(recorder.puts).toHaveLength(0);
    });

    test('a second concurrent save during the merge refreshes the diff and resets choices', async () => {
      await staleA((page) => fieldByLabel(page, 'Position').fill(`B4 ${RUN_ID}`));
      await fieldByLabel(a, 'Position').fill(`A4 ${RUN_ID}`);
      await languageLevel(a, 0).fill('Working Knowledge');
      const first = await save(a);
      expect(first.status()).toBe(HTTP.CONFLICT);
      const firstVersion = ((await first.json()) as { details: { currentVersion: number } }).details
        .currentVersion;
      const dialog = mergeDialog(a);
      await choose(dialog, 'Languages 1 > Level', merge.saved);

      // Someone saves again while the modal is open.
      await open(b, editUrl);
      await fieldByLabel(b, 'Position').fill(`B5 ${RUN_ID}`);
      expect((await save(b)).ok()).toBe(true);

      const [second] = await Promise.all([
        a.waitForResponse(
          (r) => r.url().includes(DOCUMENTS_PATH) && r.request().method() === 'PUT',
        ),
        dialog.getByRole('button', { name: merge.save }).click(),
      ]);
      expect(second.status()).toBe(HTTP.CONFLICT);
      const secondVersion = ((await second.json()) as { details: { currentVersion: number } })
        .details.currentVersion;
      expect(secondVersion).toBeGreaterThan(firstVersion);
      await expect(dialog).toBeVisible();
      // Only what the resubmit carried is compared against the new version.
      await expect(dialog).toContainText(merge.summary(1));
      const position = card(dialog, 'Position');
      await expect(position).toContainText(`B5 ${RUN_ID}`);
      await expect(position.getByRole('radio', { name: merge.mine })).toBeChecked();
    });

    test('keyboard and closing: radios are reachable, Esc closes, Review reopens, Cancel closes', async () => {
      const dialog = mergeDialog(a);
      const position = card(dialog, 'Position');
      const mine = position.getByRole('radio', { name: merge.mine });
      const saved = position.getByRole('radio', { name: merge.saved });
      // the modal was re-rendered by the previous test's second conflict: wait until it is settled
      await expect(dialog).toBeVisible();
      await expect(mine).toBeChecked();
      await expect(async () => {
        await mine.focus();
        await expect(mine).toBeFocused({ timeout: 1000 });
      }).toPass();
      await a.keyboard.press('ArrowUp');
      await expect(saved).toBeFocused();
      await expect(saved).toBeChecked();
      await a.keyboard.press('ArrowDown');
      await expect(mine).toBeChecked();

      await a.keyboard.press('Escape');
      await expect(dialog).toBeHidden();
      const review = a.getByRole('button', { name: copy.errors.reviewConflict });
      await expect(a.getByRole('alert')).toContainText(copy.errors.conflict);
      await expect(review).toBeVisible();
      await expect(fieldByLabel(a, 'Position')).toHaveValue(`A4 ${RUN_ID}`);
      await review.click();
      await expect(dialog).toBeVisible();
      await dialog.getByRole('button', { name: merge.cancel }).click();
      await expect(dialog).toBeHidden();
      // Reload drops the edits and the alert.
      await a.getByRole('button', { name: copy.errors.reload }).click();
      await expect(fieldByLabel(a, 'Position')).toHaveValue(`B5 ${RUN_ID}`);
      await expect(a.locator('[role="alert"]')).toHaveCount(0);
    });

    test('a conflict without readable rows (server null) shows only the reload alert', async () => {
      await a.route(`**${DOCUMENTS_PATH}/*`, async (route) => {
        if (route.request().method() !== 'PUT') return route.fallback();
        return route.fulfill({
          status: HTTP.CONFLICT,
          contentType: 'application/json',
          body: JSON.stringify({
            statusCode: HTTP.CONFLICT,
            errorCode: 'DOCUMENT_VERSION_CONFLICT',
            message: 'conflict',
            details: { currentVersion: 99, server: null, submitted: null },
          }),
        });
      });
      await fieldByLabel(a, 'Position').fill(`A6 ${RUN_ID}`);
      await contentSaveButton(a).click();
      await expect(a.getByRole('alert')).toContainText(copy.errors.conflict);
      await expect(a.getByRole('dialog')).toHaveCount(0);
      await expect(a.getByRole('button', { name: copy.errors.reviewConflict })).toHaveCount(0);
      await a.unroute(`**${DOCUMENTS_PATH}/*`);
    });

    test.describe.serial('role with masked fields (page-cv-b reads Position only)', () => {
      const EDITOR_EMAIL = `e2e-masked-${RUN_ID}@domain.localhost`;
      const EDITOR_NAME = `Masked ${RUN_ID}`;
      const EDITOR_PASSWORD = `${e2eEnv.ownerPassword.slice(0, 40)}-masked`;
      const MASKED_ROLE = {
        slug: `e2e-masked-${RUN_ID}`,
        name: `E2E masked reader ${RUN_ID}`,
        rank: MASKED_ROLE_RANK,
      };
      const MASKED_ROLE_ROWS = [
        { subject: PAGE_CV_B_SLUG, action: 'read', readableFields: ['position'] },
        { subject: PAGE_CV_B_SLUG, action: 'update' },
      ];
      const SECRET = `Secret name ${RUN_ID}`;
      const SECRET_NEWER = `Newer secret ${RUN_ID}`;
      let editorContext: BrowserContext;
      let editor: Page;
      let ownerToken = '';
      let roleId = '';

      test.afterAll(async ({ request }) => {
        await editorContext?.close();
        if (roleId !== '') await deleteRoleAndRetireAccounts(request, ownerToken, roleId);
      });

      test('setup: an account whose role reads only Position and updates', async ({
        browser,
        request,
      }) => {
        ownerToken = await ownerApiToken(request);
        roleId = await createRoleWithRows(request, ownerToken, MASKED_ROLE, MASKED_ROLE_ROWS);
        editor = await inviteAccount(
          b,
          browser,
          {
            email: EDITOR_EMAIL,
            name: EDITOR_NAME,
            role: MASKED_ROLE.name,
            password: EDITOR_PASSWORD,
          },
          (message) => consoleProblems.push(message),
        );
        editorContext = editor.context();

        await signInAs(editor, EDITOR_EMAIL, EDITOR_PASSWORD);
        await open(editor, editUrl);
        // CE-9: a masked path shows as a locked field, never an editable input.
        const locked = fieldByLabel(editor, 'Name').first();
        await expect(locked).toHaveAttribute('readonly', '');
        await expect(locked).toHaveValue('Protected (***)');
      });

      test('a masked field never shows in the modal or the PUT, and keeps its value', async () => {
        await open(editor, editUrl);
        // The owner changes both Position and the masked Name.
        await open(b, editUrl);
        await fieldByLabel(b, 'Position').fill(`Owner ${RUN_ID}`);
        await fieldByLabel(b, 'Name').first().fill(SECRET);
        expect((await save(b)).ok()).toBe(true);

        await fieldByLabel(editor, 'Position').fill(`Editor ${RUN_ID}`);
        const response = await save(editor);
        expect(response.status()).toBe(HTTP.CONFLICT);
        const dialog = mergeDialog(editor);
        await expect(dialog).toBeVisible();
        await expect(dialog).toContainText(merge.summary(1));
        await expect(card(dialog, 'Position')).toContainText(`Owner ${RUN_ID}`);
        await expect(dialog).not.toContainText('Name');
        await expect(dialog).not.toContainText(SECRET);
        expect(await editor.content()).not.toContain(SECRET);

        const recorder = recordPuts(editor);
        await dialog.getByRole('button', { name: merge.save }).click();
        await expect(dialog).toBeHidden();
        await expect(toast(editor, copy.saved)).toBeVisible();
        recorder.stop();
        const sent = JSON.stringify(bodyOf(recorder.puts[0] as Request));
        expect(sent).toContain(`Editor ${RUN_ID}`);
        expect(Object.keys(bodyOf(recorder.puts[0] as Request)['values'] as object)).not.toContain(
          'name',
        );
        expect(sent).not.toContain(SECRET);
        expect(sent).not.toContain('***');
        await expect(fieldByLabel(editor, 'Position')).toHaveValue(`Editor ${RUN_ID}`);

        // The owner still sees the untouched name.
        await open(b, editUrl);
        await expect(fieldByLabel(b, 'Name').first()).toHaveValue(SECRET);
        await expect(fieldByLabel(b, 'Position')).toHaveValue(`Editor ${RUN_ID}`);
      });

      test('only masked fields differ: no modal, just the reload alert', async () => {
        await open(editor, editUrl);
        await open(b, editUrl);
        // Save stays disabled until the form changes, so the Editor types the very value the owner saved:
        // the only remaining difference is the masked Name.
        const sharedPosition = `Shared ${RUN_ID}`;
        await fieldByLabel(b, 'Position').fill(sharedPosition);
        await fieldByLabel(b, 'Name').first().fill(SECRET_NEWER);
        expect((await save(b)).ok()).toBe(true);

        await fieldByLabel(editor, 'Position').fill(sharedPosition);
        const response = await save(editor);
        expect(response.status()).toBe(HTTP.CONFLICT);
        await expect(editor.getByRole('alert')).toContainText(copy.errors.conflict);
        await expect(editor.getByRole('dialog')).toHaveCount(0);
        await expect(editor.getByRole('button', { name: copy.errors.reviewConflict })).toHaveCount(
          0,
        );
        expect(await editor.content()).not.toContain(SECRET_NEWER);
      });
    });

    test('the console stayed free of unexpected errors', () => {
      const unexpected = consoleProblems.filter(
        (text) => !text.includes('Failed to load resource'),
      );
      expect(unexpected).toEqual([]);
    });
  },
);

/** CE-23: the changed words of a text difference, marked on both cards of the merge dialog. */
const SUMMARY_LABEL = 'Summary';
const SAME_WORDS = `Same words ${RUN_ID}`;
const ENGLISH = { saved: 'The quick brown fox', mine: 'The quick red fox jumps' };
const VIETNAMESE = { saved: 'Kỹ sư phần mềm', mine: 'Kỹ sư dữ liệu' };
const LONG_WORD = 'Pneumonoultramicroscopicsilicovolcanoconiosis';
const LONG_WORD_CASE = { saved: ENGLISH.saved, mine: `The quick ${LONG_WORD} fox jumps` };
const DESKTOP_VIEWPORT = { width: 1280, height: 800 };
const PHONE_VIEWPORT = { width: 375, height: 812 };
const HIDDEN_TEXT = /Changed in (the saved|your) version:|\d+ changed words?/;

type Side = typeof merge.saved | typeof merge.mine;

/** The words of each `mark`, without the hidden side prefix. */
const markedWords = (scope: Locator) =>
  scope.locator('mark').evaluateAll((marks) =>
    marks.map((mark) =>
      Array.from(mark.childNodes)
        .filter((node) => !(node instanceof HTMLElement && node.classList.contains('sr-only')))
        .map((node) => node.textContent ?? '')
        .join('')
        .trim(),
    ),
  );

/** One side of a difference card: the radio card that holds that side's text. */
const sideOf = (cardLocator: Locator, side: Side) =>
  cardLocator.locator('label', { has: cardLocator.page().getByRole('radio', { name: side }) });

const markStyle = (mark: Locator) =>
  mark.evaluate((element) => {
    const style = getComputedStyle(element);
    return { line: style.textDecorationLine, style: style.textDecorationStyle };
  });

test.describe.serial(
  'owner: changed words in the conflict merge dialog (page-cv-b)',
  { tag: ['@cms-admin', '@cms-api', '@content-editing'] },
  () => {
    let context: BrowserContext;
    let a: Page;
    let b: Page;
    let editUrl = '';
    const consoleProblems: string[] = [];

    test.beforeAll(async ({ browser }) => {
      context = await browser.newContext();
      a = await context.newPage();
      b = await context.newPage();
      for (const p of [a, b]) {
        p.on('console', (message) => {
          if (message.type() === 'error') consoleProblems.push(message.text());
        });
        p.on('pageerror', (error) => consoleProblems.push(error.message));
      }
      await signInAs(a, e2eEnv.ownerEmail, e2eEnv.ownerPassword);
    });

    test.afterAll(async () => {
      await context.close();
    });

    /** b saves `saved` first; a, loaded before, then saves `mine` and gets the merge dialog. */
    async function conflictOnPosition(saved: string, mine: string) {
      await open(b, editUrl);
      await open(a, editUrl);
      await fieldByLabel(b, 'Position').fill(saved);
      expect((await save(b)).ok()).toBe(true);
      await fieldByLabel(a, 'Position').fill(mine);
      expect((await save(a)).status()).toBe(HTTP.CONFLICT);
      const dialog = mergeDialog(a);
      await expect(dialog).toBeVisible();
      return dialog;
    }

    /** Saves the merge with the recorded PUT body of the single write. */
    async function resolve(dialog: Locator) {
      const recorder = recordPuts(a);
      await dialog.getByRole('button', { name: merge.save }).click();
      await expect(dialog).toBeHidden();
      await expect(toast(a, copy.saved)).toBeVisible();
      recorder.stop();
      expect(recorder.puts).toHaveLength(1);
      return bodyOf(recorder.puts[0] as Request);
    }

    test('setup: a draft with three languages', async () => {
      await a.goto(contentNewPath(PAGE_CV_B_SLUG));
      await fieldByLabel(a, 'Position').fill(`Marks ${RUN_ID}`);
      for (const [index, name] of LANGUAGES.entries()) {
        await a.getByRole('button', { name: list.addSlot('Languages') }).click();
        await languageName(a, index).fill(name);
        await languageLevel(a, index).fill('Others');
      }
      await a.keyboard.press('Enter');
      await expect(a).toHaveURL(EDIT_URL);
      editUrl = a.url();
    });

    test('English example: marks only brown (saved) and red, jumps (yours); keeping yours sends plain text', async () => {
      const dialog = await conflictOnPosition(ENGLISH.saved, ENGLISH.mine);
      const position = card(dialog, 'Position');
      expect(await markedWords(sideOf(position, merge.saved))).toEqual(['brown']);
      expect(await markedWords(sideOf(position, merge.mine))).toEqual(['red', 'jumps']);
      await expect(sideOf(position, merge.saved)).toContainText(merge.changedWordCount(1));
      await expect(sideOf(position, merge.mine)).toContainText(merge.changedWordCount(2));

      const body = await resolve(dialog);
      expect((body['values'] as Record<string, unknown>)['position']).toBe(ENGLISH.mine);
      expect(JSON.stringify(body)).not.toMatch(HIDDEN_TEXT);
      await expect(fieldByLabel(a, 'Position')).toHaveValue(ENGLISH.mine);
    });

    test('Vietnamese example: marks only phần, mềm (saved) and dữ, liệu (yours); keeping the saved side writes nothing', async () => {
      const dialog = await conflictOnPosition(VIETNAMESE.saved, VIETNAMESE.mine);
      const position = card(dialog, 'Position');
      expect(await markedWords(sideOf(position, merge.saved))).toEqual(['phần', 'mềm']);
      expect(await markedWords(sideOf(position, merge.mine))).toEqual(['dữ', 'liệu']);

      // All saved: the form reloads to the saved text and nothing is written.
      await choose(dialog, 'Position', merge.saved);
      const recorder = recordPuts(a);
      await dialog.getByRole('button', { name: merge.save }).click();
      await expect(dialog).toBeHidden();
      await expect(fieldByLabel(a, 'Position')).toHaveValue(VIETNAMESE.saved);
      recorder.stop();
      expect(recorder.puts).toHaveLength(0);
    });

    test('a change only in spaces marks nothing and shows no count', async () => {
      const dialog = await conflictOnPosition('Spaced words here', 'Spaced  words   here');
      await expect(card(dialog, 'Position')).toBeVisible();
      await expect(dialog.locator('mark')).toHaveCount(0);
      await expect(dialog).not.toContainText(/changed words?\b/);
      const body = await resolve(dialog);
      expect((body['values'] as Record<string, unknown>)['position']).toBe('Spaced  words   here');
    });

    test('a richtext change only in formatting marks nothing', async () => {
      await open(b, editUrl);
      await open(a, editUrl);
      const summaryOf = (page: Page) =>
        page.getByRole('textbox', { name: SUMMARY_LABEL, exact: true }).first();
      await summaryOf(b).click();
      await b.keyboard.type(SAME_WORDS);
      expect((await save(b)).ok()).toBe(true);
      await summaryOf(a).click();
      await a.keyboard.type(SAME_WORDS);
      // Triple-click selects the typed block only (as RichtextToolbar.e2e.spec.ts does).
      await expect(async () => {
        await summaryOf(a).getByText(SAME_WORDS).click({ clickCount: 3 });
        expect(await summaryOf(a).evaluate(() => String(getSelection()))).toBe(SAME_WORDS);
      }).toPass();
      await a.getByRole('button', { name: copy.richtext.bold, exact: true }).first().click();
      await expect(summaryOf(a).locator('strong')).toContainText(SAME_WORDS);
      expect((await save(a)).status()).toBe(HTTP.CONFLICT);
      // Same words, other formatting: both cards read the same text and none is marked.
      const dialog = mergeDialog(a);
      await expect(dialog).toBeVisible();
      await expect(dialog.getByRole('group')).toHaveCount(1);
      await expect(dialog).toContainText(SAME_WORDS);
      await expect(dialog.locator('mark')).toHaveCount(0);
      await expect(dialog).not.toContainText(/changed words?\b/);
      await resolve(dialog);
    });

    test('added, removed and moved items show no marks; keeping yours sends plain text', async () => {
      await open(b, editUrl);
      await open(a, editUrl);
      await languageLevel(b, 1).fill('Intermediate');
      expect((await save(b)).ok()).toBe(true);
      await languageLevel(a, 0).fill('Proficient');
      await a.getByRole('button', { name: list.remove('Languages', 1) }).click();
      await a.getByRole('button', { name: list.addSlot('Languages') }).click();
      await languageName(a, 2).fill(`Delta ${RUN_ID}`);
      await a.getByRole('button', { name: list.moveUp('Languages', 1) }).click();
      expect((await save(a)).status()).toBe(HTTP.CONFLICT);

      const dialog = mergeDialog(a);
      await expect(dialog).toBeVisible();
      for (const change of [merge.change.added, merge.change.removed, merge.change.moved]) {
        const cards = dialog.getByRole('group').filter({ hasText: change });
        await expect(cards.first()).toBeVisible();
        await expect(cards.locator('mark')).toHaveCount(0);
        await expect(cards).not.toContainText(/changed words?\b/);
      }
      const body = await resolve(dialog);
      expect(JSON.stringify(body)).not.toMatch(HIDDEN_TEXT);
    });

    test('both looks on both cards at 1280 and 375 px, chosen or not, with a long word', async () => {
      const dialog = await conflictOnPosition(LONG_WORD_CASE.saved, LONG_WORD_CASE.mine);
      const position = card(dialog, 'Position');
      for (const viewport of [DESKTOP_VIEWPORT, PHONE_VIEWPORT]) {
        await a.setViewportSize(viewport);
        for (const chosen of [merge.saved, merge.mine]) {
          await choose(dialog, 'Position', chosen);
          const savedMarks = sideOf(position, merge.saved).locator('mark');
          const mineMarks = sideOf(position, merge.mine).locator('mark');
          await expect(savedMarks).toHaveCount(1);
          await expect(mineMarks).toHaveCount(2);
          await expect(savedMarks.first()).toBeVisible();
          await expect(mineMarks.first()).toBeVisible();
          // Told apart without colour: dotted for the saved side, solid for yours.
          expect(await markStyle(savedMarks.first())).toEqual({
            line: 'underline',
            style: 'dotted',
          });
          expect(await markStyle(mineMarks.first())).toEqual({ line: 'underline', style: 'solid' });
          // The hidden prefix of each mark and the count of each side are in the accessible text.
          await expect(savedMarks.first()).toContainText(merge.changedWordSaved);
          await expect(mineMarks.first()).toContainText(merge.changedWordMine);
          await expect(sideOf(position, merge.saved)).toContainText(merge.changedWordCount(1));
          await expect(sideOf(position, merge.mine)).toContainText(merge.changedWordCount(2));
          // The long word wraps inside the card; nothing scrolls sideways.
          const overflows = await dialog.evaluate(
            (element) => element.scrollWidth > element.clientWidth + 1,
          );
          expect(overflows).toBe(false);
        }
      }
      await a.setViewportSize(DESKTOP_VIEWPORT);
      await resolve(dialog);
    });

    test('the console stayed free of unexpected errors', () => {
      const unexpected = consoleProblems.filter(
        (text) => !text.includes('Failed to load resource'),
      );
      expect(unexpected).toEqual([]);
    });
  },
);
