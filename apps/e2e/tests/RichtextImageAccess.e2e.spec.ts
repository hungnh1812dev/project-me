import { expect, test } from '@playwright/test';

import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import { ADMIN_COPY, contentNewPath } from '../src/Apps.contract';
import { skipWithoutContentTypes } from '../src/ContentTypes.fixture';
import { PAGE_CV_A_SLUG } from '../src/E2e.constants';
import { signInAsOwnerWithRole } from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });
skipWithoutContentTypes(PAGE_CV_A_SLUG);

const richtext = ADMIN_COPY.content.richtext;
const EDITOR_ROLE = 'editor';
const CONTENT_ACTIONS = ['read', 'create', 'update'];

/** The editor role limited to page-cv-a rights: no media row. */
const PAGE_ONLY_ROWS = CONTENT_ACTIONS.map((action) => ({ subject: PAGE_CV_A_SLUG, action }));

test.describe(
  'richtext image button follows the media read right',
  { tag: ['@cms-admin', '@cms-api', '@content-editing', '@media'] },
  () => {
    test('hidden, and no media request, without media:read', async ({ page }) => {
      const mediaRequests: string[] = [];
      page.on('request', (request) => {
        if (request.url().startsWith(apiUrl(API_PATHS.MEDIA))) mediaRequests.push(request.url());
      });
      await signInAsOwnerWithRole(page, EDITOR_ROLE, PAGE_ONLY_ROWS);
      await page.goto(contentNewPath(PAGE_CV_A_SLUG));
      const toolbar = page.getByRole('toolbar', { name: richtext.toolbar }).first();
      await expect(toolbar).toBeVisible();
      await expect(
        toolbar.getByRole('button', { name: richtext.insertImage, exact: true }),
      ).toHaveCount(0);
      expect(mediaRequests).toEqual([]);
    });

    test('shown with media:read', async ({ page }) => {
      await signInAsOwnerWithRole(page, EDITOR_ROLE);
      await page.goto(contentNewPath(PAGE_CV_A_SLUG));
      const toolbar = page.getByRole('toolbar', { name: richtext.toolbar }).first();
      await expect(
        toolbar.getByRole('button', { name: richtext.insertImage, exact: true }),
      ).toBeVisible();
    });
  },
);
