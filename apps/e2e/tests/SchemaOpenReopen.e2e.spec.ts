import { readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';

import { expect, test } from '@playwright/test';

import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import { ADMIN_COPY } from '../src/Apps.contract';
import { bearer, ownerApiToken, signInAsOwner } from '../src/Session.fixture';
import { restoreTrackedFiles } from '../src/SmokeDatabase.client';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });

const copy = ADMIN_COPY.schemaBuilder;
const SLUG = 'page-status';
const FILE = new URL(`../../cms-api/content/schemas/${SLUG}/schema.json`, import.meta.url);
const MIGRATIONS = new URL('../../cms-api/content/migrations/', import.meta.url);
const GENERATED_TRACKED = ['snapshot.json'];
const NOT_FOUND = 404;
const NEW_NAME = `Module Status ${Date.now().toString(36)}`;

// Writes into the repository schema folder, so it runs only on a stack with the save switch on (dev stack).
test.describe(
  'schema builder: open, change, save, reopen',
  { tag: ['@cms-admin', '@cms-api', '@schema-builder'] },
  () => {
    test('a reopened saved type shows the saved change with a read only slug', async ({
      page,
      request,
    }) => {
      const token = await ownerApiToken(request);
      const list = await request.get(apiUrl(API_PATHS.SCHEMA_SAVE_FILES), {
        headers: bearer(token),
      });
      test.skip(list.status() === NOT_FOUND, 'schema save switch is off on this stack');

      const original = readFileSync(FILE, 'utf8');
      const migrationsBefore = new Set(readdirSync(MIGRATIONS));
      try {
        await signInAsOwner(page);
        await page.goto('/schema-builder');
        const open = async () => {
          await page.getByRole('button', { name: copy.start.openSchema }).click();
          const dialog = page.getByRole('dialog', { name: copy.openSchema.title });
          await dialog.getByRole('button', { name: new RegExp(SLUG) }).click();
          await expect(dialog).toBeHidden();
        };

        await open();
        await expect(page.getByLabel(copy.typeKeys.slug)).toHaveAttribute('readonly', '');
        await page.getByLabel(copy.typeKeys.displayName).fill(NEW_NAME);
        await page.getByText(copy.validation.valid, { exact: true }).waitFor();
        await page.getByRole('button', { name: copy.export.save.action }).click();
        const confirm = page.getByRole('dialog', { name: copy.export.save.dialog.title });
        await expect(confirm).toContainText(copy.export.save.dialog.update(SLUG));
        await confirm.getByRole('button', { name: copy.export.save.dialog.confirm }).click();
        await expect(page.getByText(copy.export.save.result.heading)).toBeVisible();

        // Reopen from the list: the saved name is what the file now holds.
        await page.goto('/schema-builder');
        await open();
        await expect(page.getByLabel(copy.typeKeys.displayName)).toHaveValue(NEW_NAME);
        await expect(page.getByLabel(copy.typeKeys.slug)).toHaveAttribute('readonly', '');
      } finally {
        // Undo what the save generated: the file, the new migration and the tracked outputs.
        writeFileSync(FILE, original);
        for (const name of readdirSync(MIGRATIONS)) {
          if (!migrationsBefore.has(name)) rmSync(new URL(name, MIGRATIONS));
        }
        restoreTrackedFiles(GENERATED_TRACKED, MIGRATIONS);
      }
    });
  },
);
