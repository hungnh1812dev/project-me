import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';

import { expect, test, type Page } from '@playwright/test';

import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import { ADMIN_COPY } from '../src/Apps.contract';
import { bearer, ownerApiToken, signInAsOwner } from '../src/Session.fixture';
import { restoreTrackedFiles } from '../src/SmokeDatabase.client';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });

const copy = ADMIN_COPY.schemaBuilder;
const save = copy.export.save;
const SCHEMAS = new URL('../../cms-api/content/schemas/', import.meta.url);
const MIGRATIONS = new URL('../../cms-api/content/migrations/', import.meta.url);
const GENERATED_TRACKED = ['snapshot.json', '../schema.graphql'];
const NOT_FOUND = 404;
// POST /content-types/schema-save allows 10 hits per owner per minute; one test uses up to 6.
const SAVE_WINDOW_MS = 61_000;
const SLUG_PREFIX = 'e2e-destructive-';
const KEPT_LINE = '-- Kept';
const DISCARDS_LINE = '-- Discards';
const DROP_COLUMN = 'DROP COLUMN';
const STRING_TYPE = copy.fieldGroups.textInput;
const KEPT_FIELD = 'field1';
const REMOVED_FIELD = 'field2';

const migrationNames = () => new Set(readdirSync(MIGRATIONS));
const newMigrationText = (before: Set<string>) =>
  [...migrationNames()]
    .filter((name) => !before.has(name) && name.endsWith('.sql'))
    .map((name) => readFileSync(new URL(name, MIGRATIONS), 'utf8'))
    .join('\n');

const propertiesDialog = (page: Page) =>
  page.getByRole('dialog').filter({
    has: page.getByRole('button', { name: copy.property.done, exact: true }),
  });

const addStringField = async (page: Page) => {
  if ((await propertiesDialog(page).count()) > 0) {
    await propertiesDialog(page)
      .getByRole('button', { name: copy.property.done, exact: true })
      .click();
    await expect(propertiesDialog(page)).toHaveCount(0);
  }
  await page.getByRole('button', { name: copy.fields.addField, exact: true }).first().click();
  await page.getByRole('menuitem', { name: STRING_TYPE, exact: true }).click();
  await propertiesDialog(page)
    .getByRole('button', { name: copy.property.done, exact: true })
    .click();
  await expect(propertiesDialog(page)).toHaveCount(0);
};

/** Creates a scratch type with two string fields, saves it, then reopens it from the schema folder. */
const createAndReopen = async (page: Page, slug: string) => {
  await signInAsOwner(page);
  await page.goto('/schema-builder');
  await page.getByRole('button', { name: copy.start.newType }).click();
  await page.getByLabel(copy.typeKeys.slug).fill(slug);
  await page.getByLabel(copy.typeKeys.displayName).fill(slug);
  await addStringField(page);
  await addStringField(page);
  await page.getByText(copy.validation.valid, { exact: true }).waitFor();
  await page.getByRole('button', { name: save.action }).click();
  const confirm = page.getByRole('dialog', { name: save.dialog.title });
  await confirm.getByRole('button', { name: save.dialog.confirm }).click();
  await expect(page.getByText(save.result.heading)).toBeVisible();

  await page.goto('/schema-builder');
  await page.getByRole('button', { name: copy.start.openSchema }).click();
  const list = page.getByRole('dialog', { name: copy.openSchema.title });
  await list.getByRole('button', { name: new RegExp(slug) }).click();
  await expect(list).toBeHidden();
};

const removeFieldAndSave = async (page: Page) => {
  await page.getByRole('button', { name: copy.row.remove(REMOVED_FIELD) }).click();
  await page.getByText(copy.validation.valid, { exact: true }).waitFor();
  await page.getByRole('button', { name: save.action }).click();
  await page
    .getByRole('dialog', { name: save.dialog.title })
    .getByRole('button', { name: save.dialog.confirm })
    .click();
  const destructive = page.getByRole('dialog', { name: save.destructive.title });
  await expect(destructive).toBeVisible();
  return destructive;
};

const openSavedType = async (page: Page, slug: string) => {
  await page.goto('/schema-builder');
  await page.getByRole('button', { name: copy.start.openSchema }).click();
  const list = page.getByRole('dialog', { name: copy.openSchema.title });
  await list.getByRole('button', { name: new RegExp(slug) }).click();
  await expect(list).toBeHidden();
};

const saveToSchemaFolder = async (page: Page) => {
  await page.getByText(copy.validation.valid, { exact: true }).waitFor();
  await page.getByRole('button', { name: save.action }).click();
  await page
    .getByRole('dialog', { name: save.dialog.title })
    .getByRole('button', { name: save.dialog.confirm })
    .click();
};

const snapshotText = () => readFileSync(new URL('snapshot.json', MIGRATIONS), 'utf8');

// Writes into the repository schema folder, so it runs only on a stack with the save switch on (dev stack).
test.describe(
  'schema builder: destructive save dialog',
  { tag: ['@cms-admin', '@cms-api', '@schema-builder'] },
  () => {
    test.describe.configure({ mode: 'serial' });
    const slugs: string[] = [];
    // Stays undefined when the switch is off and the test is skipped: afterEach must then remove nothing.
    let migrationsBefore: Set<string> | undefined;
    let isFirstTest = true;

    test.beforeEach(async ({ request }) => {
      test.setTimeout(SAVE_WINDOW_MS + 60_000);
      const token = await ownerApiToken(request);
      const list = await request.get(apiUrl(API_PATHS.SCHEMA_SAVE_FILES), {
        headers: bearer(token),
      });
      test.skip(list.status() === NOT_FOUND, 'schema save switch is off on this stack');
      migrationsBefore = migrationNames();
      if (!isFirstTest) await new Promise((resolve) => setTimeout(resolve, SAVE_WINDOW_MS));
      isFirstTest = false;
    });

    // Undo everything the saves wrote: the scratch type folders, the new migrations, the tracked snapshot.
    test.afterEach(() => {
      if (!migrationsBefore) return;
      for (const slug of slugs.splice(0)) {
        rmSync(new URL(`${slug}/`, SCHEMAS), { recursive: true, force: true });
      }
      for (const name of migrationNames()) {
        if (!migrationsBefore.has(name) && name !== 'snapshot.json') {
          rmSync(new URL(name, MIGRATIONS));
        }
      }
      restoreTrackedFiles(GENERATED_TRACKED, MIGRATIONS);
      migrationsBefore = undefined;
    });

    test('Cancel writes nothing; Delete from schema only keeps the column', async ({ page }) => {
      const slug = `${SLUG_PREFIX}${Date.now().toString(36)}`;
      slugs.push(slug);
      await createAndReopen(page, slug);
      const afterCreate = migrationNames();

      const dialog = await removeFieldAndSave(page);
      await expect(dialog).toContainText(REMOVED_FIELD);
      await expect(dialog.getByRole('button', { name: save.destructive.cancel })).toBeFocused();
      await dialog.getByRole('button', { name: save.destructive.cancel }).click();
      await expect(dialog).toBeHidden();
      expect(migrationNames()).toEqual(afterCreate);
      await expect(page.getByRole('button', { name: copy.row.select(KEPT_FIELD) })).toBeVisible();

      await page.getByRole('button', { name: save.action }).click();
      await page
        .getByRole('dialog', { name: save.dialog.title })
        .getByRole('button', { name: save.dialog.confirm })
        .click();
      await page
        .getByRole('dialog', { name: save.destructive.title })
        .getByRole('button', { name: save.destructive.schemaOnly })
        .click();
      await expect(page.getByText(save.result.heading)).toBeVisible();
      const text = newMigrationText(afterCreate);
      expect(text).toContain(KEPT_LINE);
      expect(text).not.toContain(DROP_COLUMN);
    });

    test('Delete now drops the column and records the discard', async ({ page }) => {
      const slug = `${SLUG_PREFIX}${Date.now().toString(36)}`;
      slugs.push(slug);
      await createAndReopen(page, slug);
      const afterCreate = migrationNames();

      const dialog = await removeFieldAndSave(page);
      await dialog.getByRole('button', { name: save.destructive.apply }).click();
      await expect(page.getByText(save.result.heading)).toBeVisible();
      const text = newMigrationText(afterCreate);
      expect(text).toContain(DISCARDS_LINE);
      expect(text).toContain(DROP_COLUMN);
    });

    test('Keep a field, then reuse its name: the migration drops the kept column first', async ({
      page,
    }) => {
      const slug = `${SLUG_PREFIX}${Date.now().toString(36)}`;
      slugs.push(slug);
      await createAndReopen(page, slug);
      const afterCreate = migrationNames();

      const first = await removeFieldAndSave(page);
      await first.getByRole('button', { name: save.destructive.schemaOnly }).click();
      await expect(page.getByText(save.result.heading)).toBeVisible();
      expect(snapshotText()).toContain('"kept"');
      const afterKeep = migrationNames();
      expect(afterKeep.size).toBeGreaterThan(afterCreate.size);

      await addStringField(page);
      await saveToSchemaFolder(page);
      const second = page.getByRole('dialog', { name: save.destructive.title });
      await expect(second).toBeVisible();
      await expect(second).toContainText(REMOVED_FIELD);
      await expect(
        second.getByRole('button', { name: save.destructive.schemaOnly }),
      ).toBeDisabled();
      expect(migrationNames()).toEqual(afterKeep);

      await second.getByRole('button', { name: save.destructive.apply }).click();
      await expect(page.getByText(save.result.heading)).toBeVisible();
      const text = newMigrationText(afterKeep);
      expect(text).toContain(DROP_COLUMN);
      expect(text).toContain(REMOVED_FIELD);
      expect(text.indexOf(DROP_COLUMN)).toBeLessThan(text.indexOf('ADD COLUMN'));
      expect(snapshotText()).not.toContain('"kept"');
    });

    test('A change made meanwhile replaces the list in the open dialog and writes nothing', async ({
      page,
    }) => {
      const slug = `${SLUG_PREFIX}${Date.now().toString(36)}`;
      slugs.push(slug);
      await createAndReopen(page, slug);
      await addStringField(page);
      await saveToSchemaFolder(page);
      await expect(page.getByText(save.result.heading)).toBeVisible();
      await openSavedType(page, slug);

      const resent: unknown[] = [];
      page.on('request', (request) => {
        const body = request.postData();
        if (request.method() === 'POST' && body?.includes('"destructive"')) {
          resent.push(JSON.parse(body));
        }
      });
      const dialog = await removeFieldAndSave(page);
      await expect(dialog).toContainText(REMOVED_FIELD);

      const other = await page.context().newPage();
      await openSavedType(other, slug);
      await other.getByRole('button', { name: copy.row.remove(KEPT_FIELD) }).click();
      await saveToSchemaFolder(other);
      await other
        .getByRole('dialog', { name: save.destructive.title })
        .getByRole('button', { name: save.destructive.schemaOnly })
        .click();
      await expect(other.getByText(save.result.heading)).toBeVisible();
      await other.close();
      const beforeRefused = migrationNames();

      await dialog.getByRole('button', { name: save.destructive.apply }).click();
      await expect(dialog).toContainText(KEPT_FIELD);
      await expect(dialog).toBeVisible();
      expect(migrationNames()).toEqual(beforeRefused);
      expect(resent).toHaveLength(1);
    });

    test('An additive save shows no dialog and ignores a destructive body', async ({ page }) => {
      const slug = `${SLUG_PREFIX}${Date.now().toString(36)}`;
      slugs.push(slug);
      await createAndReopen(page, slug);
      await addStringField(page);
      await page.route('**/content-types/schema-save', async (route) => {
        const body = route.request().postDataJSON() as Record<string, unknown>;
        await route.continue({
          postData: JSON.stringify({
            ...body,
            destructive: { action: 'apply', targets: [`${slug.replaceAll('-', '_')}.field9`] },
          }),
        });
      });
      await saveToSchemaFolder(page);
      await expect(page.getByText(save.result.heading)).toBeVisible();
      await expect(page.getByRole('dialog', { name: save.destructive.title })).toHaveCount(0);
      expect(existsSync(new URL(`${slug}/schema.json`, SCHEMAS))).toBe(true);
      expect(snapshotText()).not.toContain('"kept"');
    });
  },
);
