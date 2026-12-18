import { expect, test } from '@playwright/test';

import { ADMIN_COPY } from '../src/Apps.contract';
import {
  accountMenuTrigger,
  endReview,
  enterAsReviewer,
  reviewerMenuTrigger,
} from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });

const nav = ADMIN_COPY.access.nav;
const session = ADMIN_COPY.session;
const DESKTOP = { width: 1280, height: 800 };

// One test: a reviewer session starts only once per address in a few minutes, so every check shares it.
test.describe('reviewer session shell', { tag: ['@cms-admin', '@cms-api'] }, () => {
  test('a reviewer sees the banner below the top bar, End review only and no account or system links', async ({
    page,
    request,
  }) => {
    await page.setViewportSize(DESKTOP);
    await enterAsReviewer(page, request);

    const menu = page.getByRole('navigation', { name: nav.label });
    await expect(menu.getByRole('heading', { name: nav.systemSettings })).toHaveCount(0);
    for (const link of [nav.accounts, nav.roles, nav.apiTokens, nav.reviewer]) {
      await expect(menu.getByRole('link', { name: link, exact: true })).toHaveCount(0);
    }
    await expect(accountMenuTrigger(page)).toHaveCount(0);

    await reviewerMenuTrigger(page).click();
    await expect(page.getByRole('menu').getByRole('menuitem')).toHaveText([session.endReview]);
    await page.keyboard.press('Escape');

    const banner = page.getByRole('status').filter({ hasText: ADMIN_COPY.reviewer.banner.title });
    await expect(banner).toBeVisible();
    const topBarBox = await page.getByRole('banner').boundingBox();
    const bannerBox = await banner.boundingBox();
    const mainBox = await page.getByRole('main').boundingBox();
    expect(topBarBox).not.toBeNull();
    expect(bannerBox).not.toBeNull();
    expect(mainBox).not.toBeNull();
    expect(bannerBox!.y).toBeGreaterThanOrEqual(topBarBox!.y + topBarBox!.height);
    expect(bannerBox!.y + bannerBox!.height).toBeLessThanOrEqual(mainBox!.y);

    await endReview(page);
  });
});
