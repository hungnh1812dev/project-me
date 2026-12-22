import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

import { expect, test, type APIRequestContext, type Browser, type Page } from '@playwright/test';

import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import { ADMIN_COPY } from '../src/Apps.contract';
import {
  CONTENT_TYPE_NAMES,
  HTTP,
  PAGE_CV_A_SLUG,
  PAGE_CV_B_SLUG,
  RUN_ID,
} from '../src/E2e.constants';
import { e2eEnv } from '../src/E2e.env';
import { contentSaveButton, fieldByLabel } from '../src/Locators.fixture';
import {
  bearer,
  clickAfterHumanCheck,
  expectSignedIn,
  ownerApiToken,
  signInAsOwner,
  signOutFromUserMenu,
  withHumanCheck,
} from '../src/Session.fixture';
import { restoreTrackedFiles } from '../src/SmokeDatabase.client';
import { declareSpecSetup, ownData } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: true });

const nav = ADMIN_COPY.access.nav;
const actions = ADMIN_COPY.content.actions;
const schemaBuilder = ADMIN_COPY.schemaBuilder;
const login = ADMIN_COPY.login;

const SINGLE_SLUG = 'common-text';
/** A collection type the editor role can edit (page-cv-a is owner-only). */
const COLLECTION_SLUG = 'en-vocab';
const VOCAB_VALUES = { partOfSpeech: 'noun', phonetic: '/x/', meaningVi: 'x' };
const STATUS_SLUG = 'page-status';
const NOT_FOUND_SLUG = 'page-not-found';
const NO_LOOP_WAIT_MS = 2_000;
const PAGES = [PAGE_CV_A_SLUG, PAGE_CV_B_SLUG, SINGLE_SLUG] as const;
const STATUS_SCHEMA_FILE = new URL(
  `../../cms-api/content/schemas/${STATUS_SLUG}/schema.json`,
  import.meta.url,
);
const MIGRATIONS = new URL('../../cms-api/content/migrations/', import.meta.url);
const GENERATED_TRACKED = ['snapshot.json'];
const EDITOR_ROLE_SLUG = 'editor';
const CONTENT_WILDCARD = '*';
const UPDATE_ACTION = 'update';
const OWN_ROW_KEYS = ['action', 'subject', 'writableFields'];
const MODIFIED_NAME = `Read requests modified ${RUN_ID}`;
const SCHEMA_RENAMED = `Status ${RUN_ID}`;

interface RoleRow {
  subject: string;
  action: string;
  [key: string]: unknown;
}

/** Collects every GET to `cms-api`; the log keeps growing while the page sends requests. */
function trackGets(page: Page): string[] {
  const paths: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'GET') paths.push(new URL(request.url()).pathname);
  });
  return paths;
}

const typeReads = (log: readonly string[], slug: string): number =>
  log.filter((path) => path.endsWith(`/content-types/${slug}`)).length;
const rolesReads = (log: readonly string[]): number =>
  log.filter((path) => path.endsWith(API_PATHS.ROLES)).length;

const mainMenu = (page: Page) => page.getByRole('navigation', { name: nav.label });
const openFromMenu = (page: Page, name: string) =>
  mainMenu(page).getByRole('link', { name, exact: true }).click();

async function openContentFromMenu(page: Page, slug: string): Promise<void> {
  await openFromMenu(page, CONTENT_TYPE_NAMES[slug as keyof typeof CONTENT_TYPE_NAMES]);
  await expect(page).toHaveURL(new RegExp(`/content/${slug}(/|$)`));
}

async function apiLogin(
  request: APIRequestContext,
  email: string,
  password: string,
): Promise<string> {
  const response = await request.post(apiUrl(API_PATHS.AUTH.LOGIN), {
    data: withHumanCheck({ email, password }),
  });
  expect(response.status()).toBe(HTTP.OK);
  return ((await response.json()) as { accessToken: string }).accessToken;
}

async function ownProfile(
  request: APIRequestContext,
  token: string,
): Promise<{ rolePermissions?: Record<string, unknown>[] } & Record<string, unknown>> {
  const response = await request.get(apiUrl(API_PATHS.AUTH.ME), { headers: bearer(token) });
  expect(response.status()).toBe(HTTP.OK);
  return (await response.json()) as Record<string, unknown>;
}

async function editorRole(
  request: APIRequestContext,
  ownerToken: string,
): Promise<{ id: string; rows: RoleRow[] }> {
  const listed = await request.get(apiUrl(API_PATHS.ROLES), { headers: bearer(ownerToken) });
  expect(listed.status()).toBe(HTTP.OK);
  const roles = (
    (await listed.json()) as { data: { id: string; slug: string; permissions: RoleRow[] }[] }
  ).data;
  const editor = roles.find((role) => role.slug === EDITOR_ROLE_SLUG);
  expect(editor).toBeDefined();
  return { id: editor!.id, rows: editor!.permissions };
}

async function setEditorRows(
  request: APIRequestContext,
  ownerToken: string,
  roleId: string,
  rows: readonly RoleRow[],
): Promise<void> {
  const replaced = await request.put(apiUrl(`${API_PATHS.ROLES}/${roleId}/permissions`), {
    headers: bearer(ownerToken),
    data: { permissions: rows },
  });
  expect(replaced.status()).toBe(HTTP.OK);
}

async function editorPage(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext()).newPage();
  await page.goto('/login');
  await page.getByRole('textbox', { name: login.emailLabel }).fill(e2eEnv.editorEmail as string);
  await page.getByLabel(login.passwordLabel).fill(e2eEnv.editorPassword as string);
  // A reload keeps the session only when the sign-in asked to be remembered.
  await page.getByRole('checkbox', { name: login.rememberMe }).check();
  await clickAfterHumanCheck(page.getByRole('button', { name: login.submit }));
  await expectSignedIn(page);
  return page;
}

test.describe.configure({ mode: 'serial' });

test.describe(
  'admin read requests and own rights',
  { tag: ['@cms-admin', '@cms-api', '@access-admin', '@content-editing'] },
  () => {
    let page: Page;
    let log: string[];

    test.beforeAll(async ({ browser }) => {
      page = await (await browser.newContext()).newPage();
      log = trackGets(page);
      await signInAsOwner(page);
      await expectSignedIn(page);
    });

    test.afterAll(async () => {
      await page.context().close();
    });

    test('moving between content pages reads each type once and never reads the roles', async () => {
      const rolesBefore = rolesReads(log);
      const readsBefore = PAGES.map((slug) => typeReads(log, slug));
      for (const slug of [...PAGES, ...PAGES]) await openContentFromMenu(page, slug);
      await page.waitForLoadState('networkidle');

      PAGES.forEach((slug, index) => {
        expect(typeReads(log, slug) - readsBefore[index]!, slug).toBe(1);
      });
      expect(rolesReads(log) - rolesBefore).toBe(0);
    });

    test('the roles, role permissions and accounts pages each read the roles', async () => {
      const token = await ownerApiToken(page.request);
      const { id } = await editorRole(page.request, token);
      for (const path of ['/roles', `/roles/${id}`, '/accounts']) {
        const before = rolesReads(log);
        await page.goto(path);
        await expect.poll(() => rolesReads(log) - before, path).toBeGreaterThanOrEqual(1);
      }
    });

    test('saving a type in the schema builder reads its schema again at once', async ({
      request,
    }) => {
      const token = await ownerApiToken(request);
      const files = await request.get(apiUrl(API_PATHS.SCHEMA_SAVE_FILES), {
        headers: bearer(token),
      });
      test.skip(files.status() === HTTP.NOT_FOUND, 'schema save switch is off on this stack');

      const original = readFileSync(STATUS_SCHEMA_FILE, 'utf8');
      const migrationsBefore = new Set(readdirSync(MIGRATIONS));
      ownData('test', () => {
        writeFileSync(STATUS_SCHEMA_FILE, original);
        for (const name of readdirSync(MIGRATIONS)) {
          if (!migrationsBefore.has(name)) rmSync(new URL(name, MIGRATIONS));
        }
        restoreTrackedFiles(GENERATED_TRACKED, MIGRATIONS);
        return Promise.resolve();
      });

      // The shell stays loaded: every move below is an in-app link, so the kept read survives.
      await page.goto('/');
      await expectSignedIn(page);
      await openContentFromMenu(page, STATUS_SLUG);
      await expect.poll(() => typeReads(log, STATUS_SLUG)).toBeGreaterThanOrEqual(1);
      await openFromMenu(page, nav.schemaBuilder);
      await page.getByRole('button', { name: schemaBuilder.start.openSchema }).click();
      const dialog = page.getByRole('dialog', { name: schemaBuilder.openSchema.title });
      await dialog.getByRole('button', { name: new RegExp(STATUS_SLUG) }).click();
      await expect(dialog).toBeHidden();
      await page.getByLabel(schemaBuilder.typeKeys.displayName).fill(SCHEMA_RENAMED);
      await page.getByText(schemaBuilder.validation.valid, { exact: true }).waitFor();

      const before = typeReads(log, STATUS_SLUG);
      await page.getByRole('button', { name: schemaBuilder.export.save.action }).click();
      const confirm = page.getByRole('dialog', { name: schemaBuilder.export.save.dialog.title });
      await confirm.getByRole('button', { name: schemaBuilder.export.save.dialog.confirm }).click();
      await expect(page.getByText(schemaBuilder.export.save.result.heading)).toBeVisible();
      await expect.poll(() => typeReads(log, STATUS_SLUG) - before).toBe(1);
    });

    test('signing out and in as another account reads the schemas again', async () => {
      test.skip(
        !e2eEnv.editorEmail || !e2eEnv.editorPassword,
        'E2E_EDITOR_EMAIL / PASSWORD not set',
      );
      await page.goto('/');
      await expectSignedIn(page);
      await openContentFromMenu(page, SINGLE_SLUG);
      await expect.poll(() => typeReads(log, SINGLE_SLUG)).toBeGreaterThanOrEqual(1);
      await page.waitForLoadState('networkidle');
      const ownerReads = typeReads(log, SINGLE_SLUG);

      // Same document, no reload: only the session end can drop what was kept.
      await signOutFromUserMenu(page);
      await page
        .getByRole('textbox', { name: login.emailLabel })
        .fill(e2eEnv.editorEmail as string);
      await page.getByLabel(login.passwordLabel).fill(e2eEnv.editorPassword as string);
      await clickAfterHumanCheck(page.getByRole('button', { name: login.submit }));
      await expectSignedIn(page);
      await openContentFromMenu(page, SINGLE_SLUG);
      await expect.poll(() => typeReads(log, SINGLE_SLUG)).toBe(ownerReads + 1);
    });

    test('GET /auth/me carries the editor rows and the owner none', async ({ request }) => {
      test.skip(
        !e2eEnv.editorEmail || !e2eEnv.editorPassword,
        'E2E_EDITOR_EMAIL / PASSWORD not set',
      );
      const editor = await ownProfile(
        request,
        await apiLogin(request, e2eEnv.editorEmail as string, e2eEnv.editorPassword as string),
      );
      const rows = editor.rolePermissions ?? [];
      expect(rows.length).toBeGreaterThan(0);
      for (const row of rows) expect(Object.keys(row).sort()).toEqual(OWN_ROW_KEYS);
      expect(rows).toContainEqual({
        subject: CONTENT_WILDCARD,
        action: UPDATE_ACTION,
        writableFields: null,
      });
      expect(Object.keys(editor)).not.toContain('roles');

      const owner = await ownProfile(request, await ownerApiToken(request));
      expect(owner.rolePermissions).toEqual([]);
    });

    test('an editor whose role loses update loses the edit controls after a reload', async ({
      browser,
      request,
    }) => {
      test.skip(
        !e2eEnv.editorEmail || !e2eEnv.editorPassword,
        'E2E_EDITOR_EMAIL / PASSWORD not set',
      );
      const token = await ownerApiToken(request);
      const { id: roleId, rows: original } = await editorRole(request, token);
      ownData('test', () => setEditorRows(request, token, roleId, original));

      const created = await request.post(apiUrl(API_PATHS.collectionDocuments(COLLECTION_SLUG)), {
        headers: bearer(token),
        data: { values: { ...VOCAB_VALUES, word: `Read requests ${RUN_ID}` } },
      });
      expect(created.status()).toBe(HTTP.CREATED);
      const { documentId, version } = (await created.json()) as {
        documentId: string;
        version: number;
      };
      ownData('test', async () => {
        await request.delete(apiUrl(API_PATHS.collectionDocument(COLLECTION_SLUG, documentId)), {
          headers: bearer(token),
        });
      });
      const published = await request.post(
        apiUrl(API_PATHS.collectionDocumentPublish(COLLECTION_SLUG, documentId)),
        { headers: bearer(token), data: { expectedVersion: version } },
      );
      expect(published.status()).toBe(HTTP.OK);
      const draft = await request.get(
        `${apiUrl(API_PATHS.collectionDocument(COLLECTION_SLUG, documentId))}?status=draft`,
        { headers: bearer(token) },
      );
      const draftVersion = ((await draft.json()) as { version: number }).version;
      const modified = await request.put(
        apiUrl(API_PATHS.collectionDocument(COLLECTION_SLUG, documentId)),
        {
          headers: bearer(token),
          data: { values: { ...VOCAB_VALUES, word: MODIFIED_NAME }, version: draftVersion },
        },
      );
      expect(modified.status()).toBe(HTTP.OK);

      const editor = await editorPage(browser);
      const moreActions = editor.getByRole('button', { name: actions.moreActions, exact: true });
      const discard = editor.getByRole('menuitem', { name: actions.discard, exact: true });
      await editor.goto(`/content/${COLLECTION_SLUG}/${documentId}`);
      await moreActions.click();
      await expect(discard).toBeVisible();
      await editor.keyboard.press('Escape');

      await setEditorRows(
        request,
        token,
        roleId,
        original.filter(
          (row) => !(row.subject === CONTENT_WILDCARD && row.action === UPDATE_ACTION),
        ),
      );
      await editor.reload();
      await expect(editor.getByText(ADMIN_COPY.content.documentNotFound)).toBeVisible();
      await expect(moreActions).toHaveCount(0);

      await setEditorRows(request, token, roleId, original);
      await editor.reload();
      await moreActions.click();
      await expect(discard).toBeVisible();
      await editor.context().close();
    });

    test('an editor on a single type whose role loses the write is refused once, not in a loop', async ({
      browser,
      request,
    }) => {
      test.skip(
        !e2eEnv.editorEmail || !e2eEnv.editorPassword,
        'E2E_EDITOR_EMAIL / PASSWORD not set',
      );
      const token = await ownerApiToken(request);
      const { id: roleId, rows: original } = await editorRole(request, token);
      ownData('test', () => setEditorRows(request, token, roleId, original));

      const editor = await editorPage(browser);
      const writes: string[] = [];
      editor.on('request', (sent) => {
        if (sent.method() !== 'GET' && sent.url().includes(API_PATHS.DOCUMENTS))
          writes.push(`${sent.method()} ${new URL(sent.url()).pathname}`);
      });
      await editor.goto(`/content/${NOT_FOUND_SLUG}`);
      const title = fieldByLabel(editor, 'Title');
      await expect(title).toBeVisible();
      await title.fill(`Refused ${RUN_ID}`);

      await setEditorRows(
        request,
        token,
        roleId,
        original.filter((row) => row.action === 'read'),
      );
      const refusedWrite = editor.waitForResponse(
        (answer) =>
          answer.request().method() !== 'GET' && answer.url().includes(API_PATHS.DOCUMENTS),
      );
      await contentSaveButton(editor).click();
      expect((await refusedWrite).status()).toBe(HTTP.FORBIDDEN);
      await editor.waitForTimeout(NO_LOOP_WAIT_MS);
      expect(writes.length).toBeLessThanOrEqual(1);
      await editor.context().close();
    });
  },
);
