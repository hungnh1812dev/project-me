import { expect, test } from '@playwright/test';

import { ADMIN_COPY } from '../src/Apps.contract';
import { listedContentTypes } from '../src/ContentTypes.fixture';
import { e2eEnv } from '../src/E2e.env';
import { expectSignedIn, submitLogin } from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });

const nav = ADMIN_COPY.access.nav;

/** R3-09: routes and nav come from the feature registry. */
const PROTECTED_PATHS = [
  '/accounts',
  '/roles',
  '/roles/some-role',
  '/api-tokens',
  '/media',
  '/reviewer',
  '/settings/security',
  '/content/x',
  '/content/x/new',
  '/content/x/some-doc',
];
const PUBLIC_PATHS = ['/login', '/set-password', '/reset-password'];
// Side menu order: single types, collections (display names, in the order the API lists them),
// then Utilities, then System settings.
const OWNER_NAV_AFTER_CONTENT = [
  nav.media,
  ADMIN_COPY.access.nav.backups,
  ADMIN_COPY.schemaBuilder.title,
  nav.accounts,
  nav.roles,
  nav.apiTokens,
  nav.reviewer,
  nav.auditLogs,
];

const SYSTEM_NAV_LABELS = [
  ADMIN_COPY.access.nav.backups,
  ADMIN_COPY.schemaBuilder.title,
  nav.accounts,
  nav.roles,
  nav.apiTokens,
  nav.reviewer,
  nav.auditLogs,
];

test.describe('anonymous', { tag: ['@cms-admin', '@cms-api'] }, () => {
  for (const path of PROTECTED_PATHS) {
    test(`${path} redirects to /login`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(/\/login$/);
    });
  }

  test('an unknown path ends on /login', async ({ page }) => {
    await page.goto('/no/such/page');
    await expect(page).toHaveURL(/\/login$/);
  });

  for (const path of PUBLIC_PATHS) {
    test(`${path} opens without a session`, async ({ page }) => {
      await page.goto(path);
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(page.locator('main, form').first()).toBeVisible();
    });
  }
});

test(
  'owner: nav order, deep links and unknown path',
  { tag: ['@cms-admin', '@cms-api'] },
  async ({ page }) => {
    const types = await listedContentTypes(page, () =>
      submitLogin(page, e2eEnv.ownerEmail, e2eEnv.ownerPassword),
    );
    const links = page.getByRole('navigation', { name: nav.label }).getByRole('link');
    await expect(links).toHaveText([
      ...types.filter((type) => type.kind === 'single').map((type) => type.displayName),
      ...types.filter((type) => type.kind === 'collection').map((type) => type.displayName),
      ...OWNER_NAV_AFTER_CONTENT,
    ]);

    for (const path of ['/accounts', '/roles', '/api-tokens', '/media', '/reviewer']) {
      await page.goto(path);
      await expect(page).toHaveURL(new RegExp(`${path}$`));
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    }

    await page.goto('/no/such/page');
    await expect(page).toHaveURL(`${e2eEnv.adminUrl}/`);
  },
);

test(
  'reader without management rights sees no system feature nav',
  { tag: ['@cms-admin', '@cms-api'] },
  async ({ page }) => {
    await submitLogin(page, e2eEnv.readerEmail, e2eEnv.readerPassword);
    await expectSignedIn(page);
    // The reader role (`guest`) may read content types; it must not reach the system features.
    const links = page.getByRole('navigation', { name: nav.label }).getByRole('link');
    await expect(links.first()).toBeVisible();
    const labels = (await links.allTextContents()).map((label) => label.trim());
    for (const systemLabel of SYSTEM_NAV_LABELS) {
      expect(labels).not.toContain(systemLabel);
    }
  },
);
