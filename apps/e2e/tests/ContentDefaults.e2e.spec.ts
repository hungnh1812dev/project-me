import { expect, test, type Page } from '@playwright/test';

import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import { contentNewPath } from '../src/Apps.contract';
import { HTTP } from '../src/E2e.constants';
import { contentSaveButton, fieldByLabel } from '../src/Locators.fixture';
import { bearer, ownerApiToken, signInAsOwner } from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });

// The header single type (apps/cms-api/content/schemas/header). Its `navs` entries default
// `requiresRole` to `public`; the document itself has no field with a default, so the spec
// checks the component entry.
const HEADER_SLUG = 'header';
const APP_NAME_LABEL = 'App Name';
const APP_NAME = 'E2E defaults';
const NAVS_LABEL = 'Navs';
const NAVS_ADD = 'Click to add navs';
const ROLE_LABEL = 'Requires Role';
const NO_VALUE = 'Choose a value';
const ENTRY_TITLE = 'Defaults entry';
const EDIT_URL = /\/content\/header\/([0-9a-f-]{36})$/;
// The entry's heading shows its title once one is typed, so the first entry is found by position.
const firstNavEntry = (page: Page) =>
  page.getByRole('region', { name: NAVS_LABEL }).getByRole('listitem').first();

test.describe(
  'owner: a new component entry starts with its field defaults',
  { tag: ['@cms-admin', '@cms-api', '@content-editing', '@schema-builder'] },
  () => {
    test('the default role is set on a new entry; a change before saving is kept, a cleared value is stored empty and not filled again', async ({
      page,
      request,
    }) => {
      await signInAsOwner(page);
      await page.goto(contentNewPath(HEADER_SLUG));
      await fieldByLabel(page, APP_NAME_LABEL).fill(APP_NAME);

      await page.getByRole('button', { name: NAVS_ADD, exact: true }).click();
      const entry = firstNavEntry(page);
      await expect(fieldByLabel(entry, ROLE_LABEL)).toHaveValue('public');

      await fieldByLabel(entry, ROLE_LABEL).selectOption('admin');
      await expect(fieldByLabel(entry, ROLE_LABEL)).toHaveValue('admin');
      await fieldByLabel(entry, ROLE_LABEL).selectOption({ label: NO_VALUE });
      await expect(fieldByLabel(entry, ROLE_LABEL)).toHaveValue('');
      await fieldByLabel(entry, 'Title').fill(ENTRY_TITLE);

      await Promise.all([page.waitForURL(EDIT_URL), contentSaveButton(page).click()]);
      const documentId = EDIT_URL.exec(page.url())?.[1];
      if (documentId === undefined)
        throw new Error('the saved header has no document id in its URL');
      await page.reload();
      await expect(fieldByLabel(firstNavEntry(page), ROLE_LABEL)).toHaveValue('');

      const token = await ownerApiToken(request);
      const stored = await request.get(
        apiUrl(`${API_PATHS.document(HEADER_SLUG, documentId)}?status=draft`),
        { headers: bearer(token) },
      );
      expect(stored.status()).toBe(HTTP.OK);
      const { components } = (await stored.json()) as {
        components: { navs: Array<{ values: { requiresRole?: unknown } }> };
      };
      expect(components.navs).toHaveLength(1);
      expect(components.navs[0]?.values.requiresRole ?? null).toBeNull();
    });
  },
);
