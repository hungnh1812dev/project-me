import { expect, test } from '@playwright/test';

import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import { contentEditPath, contentListPath } from '../src/Apps.contract';
import { skipWithoutContentTypes } from '../src/ContentTypes.fixture';
import { HTTP } from '../src/E2e.constants';
import { bearer, ownerApiToken, signInAsOwner } from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });
skipWithoutContentTypes('page-cv-b');

const PAGE_CV_B_SLUG = 'page-cv-b';
const ITEM_LISTS = ['Skills', 'Experiences', 'Educations', 'Languages'];
const TITLED_HEADER = /^\d+: \S/;

test.describe(
  'owner: the CV-B documents show in the admin with titled items',
  { tag: ['@cms-admin', '@cms-api', '@content-editing'] },
  () => {
    test('the seeded CV-B opens and every repeatable item header carries its title key', async ({
      page,
    }) => {
      await signInAsOwner(page);
      const token = await ownerApiToken(page.request);
      const answer = await page.request.get(apiUrl(API_PATHS.collectionDocuments(PAGE_CV_B_SLUG)), {
        headers: bearer(token),
      });
      expect(answer.status()).toBe(HTTP.OK);
      const { data } = (await answer.json()) as { data: { documentId: string }[] };
      expect(data).toHaveLength(1);

      const failedRequests: string[] = [];
      const consoleErrors: string[] = [];
      page.on('response', (r) => {
        if (r.status() >= HTTP.BAD_REQUEST) failedRequests.push(`${r.status()} ${r.url()}`);
      });
      page.on('console', (m) => {
        if (m.type() === 'error') consoleErrors.push(m.text());
      });

      await page.goto(contentListPath(PAGE_CV_B_SLUG));
      await expect(page.getByText('Tran Minh Anh').first()).toBeVisible();
      await page.goto(contentEditPath(PAGE_CV_B_SLUG, data[0]!.documentId));
      await expect(page.getByLabel('Name', { exact: true }).first()).toHaveValue('Tran Minh Anh');

      for (const label of ITEM_LISTS) {
        const region = page.getByRole('region', { name: label, exact: true }).first();
        await expect(region).toBeVisible();
        const closed = region.locator('button[aria-expanded="false"][aria-controls]');
        while ((await closed.count()) > 0) await closed.first().click();
      }
      const headers = await page.locator('button[aria-expanded][aria-controls]').allInnerTexts();
      const itemHeaders = headers
        .map((h) => h.trim())
        .filter((h) => /^\d+:|^[A-Za-z]+ \d+$/.test(h));
      expect(itemHeaders.length).toBeGreaterThanOrEqual(8);
      expect(itemHeaders.filter((h) => !TITLED_HEADER.test(h))).toEqual([]);
      expect(failedRequests).toEqual([]);
      expect(consoleErrors).toEqual([]);
    });
  },
);
