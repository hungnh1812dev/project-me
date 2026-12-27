import { existsSync, readdirSync, readFileSync } from 'node:fs';

import { expect, test, type Page } from '@playwright/test';

import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import { ADMIN_COPY } from '../src/Apps.contract';
import { rememberContentFolder } from '../src/ContentFolder.fixture';
import { HTTP, RUN_ID } from '../src/E2e.constants';
import { bearer, ownerApiToken, signInAsOwner } from '../src/Session.fixture';
import { declareSpecSetup, ownData } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: true });

const copy = ADMIN_COPY.schemaBuilder;
const save = copy.export.save;
const remove = ADMIN_COPY.schemaDelete;
const SLUG = `e2e-manage-${RUN_ID}`;
const TABLE = SLUG.replaceAll('-', '_');
const FIELD = 'field1';
const NEW_NAME = `Managed ${RUN_ID}`;
const CONTENT = new URL('../../cms-api/content/', import.meta.url);
const MIGRATIONS = new URL('migrations/', CONTENT);
const SCHEMA_FILE = new URL(`schemas/${SLUG}/schema.json`, CONTENT);

const sqlFiles = () => readdirSync(MIGRATIONS).filter((name) => name.endsWith('.sql'));
const sqlSince = (before: string[]) => sqlFiles().filter((name) => !before.includes(name));
const textOf = (name: string) => readFileSync(new URL(name, MIGRATIONS), 'utf8');
const snapshotText = () => textOf('snapshot.json');

async function saveType(page: Page): Promise<void> {
  await page.getByText(copy.validation.valid, { exact: true }).waitFor();
  await page.getByRole('button', { name: save.action }).click();
  await page
    .getByRole('dialog', { name: save.dialog.title })
    .getByRole('button', { name: save.dialog.confirm })
    .click();
  await expect(page.getByText(save.result.heading)).toBeVisible();
}

async function openDeleteDialog(page: Page) {
  await page.getByRole('button', { name: remove.action, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: remove.dialog.title });
  await expect(dialog).toContainText(TABLE);
  await expect(dialog.getByRole('button', { name: remove.dialog.cancel })).toBeFocused();
  return dialog;
}

// Writes into the repository schema folder, so it runs only on a stack with the save switch on (dev stack).
test.describe(
  'schema builder: create, rename and delete a type',
  { tag: ['@cms-admin', '@cms-api', '@schema-builder'] },
  () => {
    test('only the create and the delete write a SQL file; the delete takes the type away', async ({
      page,
      request,
    }) => {
      const token = await ownerApiToken(request);
      const files = await request.get(apiUrl(API_PATHS.SCHEMA_SAVE_FILES), {
        headers: bearer(token),
      });
      test.skip(files.status() === HTTP.NOT_FOUND, 'schema save switch is off on this stack');
      const restore = rememberContentFolder();
      ownData('test', () => Promise.resolve(restore()));

      // Create: a new type with one field writes its folder and one migration.
      const atStart = sqlFiles();
      await signInAsOwner(page);
      await page.goto('/schema-builder');
      await page.getByRole('button', { name: copy.start.newType }).click();
      await expect(page.getByRole('button', { name: remove.action, exact: true })).toHaveCount(0);
      await page.getByLabel(copy.typeKeys.slug).fill(SLUG);
      await page.getByLabel(copy.typeKeys.displayName).fill(SLUG);
      await page.getByRole('button', { name: copy.fields.addField, exact: true }).first().click();
      await page.getByRole('menuitem', { name: copy.fieldGroups.textInput, exact: true }).click();
      await page.getByRole('button', { name: copy.property.done, exact: true }).click();
      await saveType(page);
      expect(existsSync(SCHEMA_FILE)).toBe(true);
      const created = sqlSince(atStart);
      expect(created).toHaveLength(1);
      expect(textOf(created[0]!)).toContain(TABLE);

      // Rename: the database does not change, so only the snapshot does.
      const afterCreate = sqlFiles();
      await page.getByLabel(copy.typeKeys.displayName).fill(NEW_NAME);
      await saveType(page);
      await expect(page.getByText(save.result.noMigration)).toBeVisible();
      expect(sqlFiles()).toEqual(afterCreate);
      expect(snapshotText()).toContain(NEW_NAME);

      // Delete: Cancel keeps everything, "Delete now" drops the table and empties the page.
      const cancelled = await openDeleteDialog(page);
      await cancelled.getByRole('button', { name: remove.dialog.cancel }).click();
      await expect(cancelled).toBeHidden();
      await expect(page.getByRole('button', { name: copy.row.select(FIELD) })).toBeVisible();
      expect(existsSync(SCHEMA_FILE)).toBe(true);

      const dialog = await openDeleteDialog(page);
      await dialog.getByRole('button', { name: remove.dialog.apply }).click();
      await expect(page.getByRole('heading', { name: remove.result })).toBeVisible();
      await expect(page.getByLabel(copy.typeKeys.slug)).toHaveCount(0);
      expect(existsSync(SCHEMA_FILE)).toBe(false);
      const dropped = sqlSince(afterCreate);
      expect(dropped).toHaveLength(1);
      expect(textOf(dropped[0]!)).toMatch(new RegExp(`DROP TABLE .*${TABLE}`));
      expect(snapshotText()).not.toContain(SLUG);

      await page.getByRole('button', { name: copy.start.openSchema }).click();
      const list = page.getByRole('dialog', { name: copy.openSchema.title });
      await expect(list.getByRole('button').first()).toBeVisible();
      await expect(list.getByRole('button', { name: new RegExp(SLUG) })).toHaveCount(0);
    });
  },
);
