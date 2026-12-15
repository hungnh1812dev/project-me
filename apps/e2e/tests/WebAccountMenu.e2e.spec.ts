import { expect, request as playwrightRequest, test, type Page } from '@playwright/test';

import { API_PATHS, apiUrl, BFF_PATHS } from '../src/Api.endpoints';
import { WEB_COPY } from '../src/Apps.contract';
import { expectNoViolation, watchCsp } from '../src/CspWatch.fixture';
import { RUN_ID } from '../src/E2e.constants';
import { e2eEnv } from '../src/E2e.env';
import { pngOf } from '../src/Png.fixture';
import {
  bearer,
  openWebAccountMenu,
  ownerApiToken,
  signInOnWebAsOwner,
  signInOnWebAsReader,
  webAccountMenuTrigger,
  webSignInButton,
} from '../src/Session.fixture';

const DESKTOP = { width: 1280, height: 800 };
const MOBILE = { width: 375, height: 700 };
const BUTTON_SIZE_PX = 36;
const SEED = 910;
const MEDIA_FILES_PATH = '**/media-files/**';

const { session } = WEB_COPY;

async function ownerAvatar(): Promise<{ mediaId: string; token: string }> {
  const request = await playwrightRequest.newContext();
  const token = await ownerApiToken(request);
  const upload = await request.post(apiUrl(API_PATHS.MEDIA), {
    headers: bearer(token),
    multipart: {
      file: { name: `web-avatar-${RUN_ID}.png`, mimeType: 'image/png', buffer: pngOf(SEED) },
    },
  });
  const mediaId = ((await upload.json()) as { id: string }).id;
  await request.patch(apiUrl(API_PATHS.AUTH.ME), {
    headers: bearer(token),
    data: { avatarMediaId: mediaId },
  });
  await request.dispose();
  return { mediaId, token };
}

async function removeOwnerAvatar(mediaId: string, token: string): Promise<void> {
  const request = await playwrightRequest.newContext();
  await request.patch(apiUrl(API_PATHS.AUTH.ME), {
    headers: bearer(token),
    data: { avatarMediaId: null },
  });
  await request.delete(`${apiUrl(API_PATHS.MEDIA)}/${mediaId}`, { headers: bearer(token) });
  await request.dispose();
}

const triggerImage = (page: Page) => webAccountMenuTrigger(page).locator('img');

test.describe(
  'web header account menu',
  { tag: ['@web', '@cms-api', '@group-published-cv'] },
  () => {
    test.describe.configure({ mode: 'serial' });
    let avatar: { mediaId: string; token: string };

    test.beforeAll(async () => {
      avatar = await ownerAvatar();
    });
    test.afterAll(async () => {
      await removeOwnerAvatar(avatar.mediaId, avatar.token);
    });

    test('1280 px: avatar button replaces the line and Sign out; dropdown holds details and Sign out only', async ({
      page,
    }) => {
      await page.setViewportSize(DESKTOP);
      await page.goto(e2eEnv.webUrl);
      await signInOnWebAsOwner(page);
      const trigger = webAccountMenuTrigger(page);
      await expect(page.getByText(/^Signed in as /)).toHaveCount(0);
      await expect(page.getByRole('button', { name: session.signOut })).toHaveCount(0);
      const box = await trigger.boundingBox();
      expect(box?.width).toBe(BUTTON_SIZE_PX);
      expect(box?.height).toBe(BUTTON_SIZE_PX);

      const menu = await openWebAccountMenu(page);
      await expect(menu).toContainText(e2eEnv.ownerEmail);
      await expect(menu.getByRole('menuitem')).toHaveText([session.signOut]);
      await expect(menu.getByRole('link')).toHaveCount(0);
    });

    test('a reader without an avatar shows initials, no image', async ({ page }) => {
      await page.goto(e2eEnv.webUrl);
      await signInOnWebAsReader(page);
      await expect(triggerImage(page)).toHaveCount(0);
      await expect(webAccountMenuTrigger(page)).toContainText(/\S/);
      const menu = await openWebAccountMenu(page);
      await expect(menu).toContainText(e2eEnv.readerEmail);
    });

    test('a broken avatar image falls back to initials', async ({ page }) => {
      await page.route(MEDIA_FILES_PATH, (route) => route.abort());
      await page.goto(e2eEnv.webUrl);
      await signInOnWebAsOwner(page);
      await expect(triggerImage(page)).toHaveCount(0);
      await expect(webAccountMenuTrigger(page)).toContainText(/\S/);
    });

    test('keyboard: Enter, Space and ArrowDown open it, Escape returns focus', async ({ page }) => {
      await page.goto(e2eEnv.webUrl);
      await signInOnWebAsOwner(page);
      const trigger = webAccountMenuTrigger(page);
      for (const key of ['Enter', 'Space', 'ArrowDown']) {
        await trigger.focus();
        await page.keyboard.press(key);
        await expect(page.getByRole('menu')).toBeVisible();
        await page.keyboard.press('Escape');
        await expect(page.getByRole('menu')).toHaveCount(0);
        await expect(trigger).toBeFocused();
      }
    });

    test('Sign out ends the session; a failing sign-out shows the alert and keeps the session', async ({
      page,
    }) => {
      await page.goto(e2eEnv.webUrl);
      await signInOnWebAsOwner(page);
      await page.route(`**${BFF_PATHS.AUTH.LOGOUT}`, (route) => route.abort());
      const menu = await openWebAccountMenu(page);
      await menu.getByRole('menuitem', { name: session.signOut, exact: true }).click();
      await expect(
        page.getByRole('alert').filter({ hasText: session.signOutFailed }),
      ).toBeVisible();
      await expect(webAccountMenuTrigger(page)).toBeVisible();

      await page.unroute(`**${BFF_PATHS.AUTH.LOGOUT}`);
      const again = await openWebAccountMenu(page);
      await again.getByRole('menuitem', { name: session.signOut, exact: true }).click();
      await expect(webSignInButton(page)).toBeVisible();
      await expect(webAccountMenuTrigger(page)).toHaveCount(0);
    });

    test('375 px: the avatar button and its menu sit inside the viewport', async ({ page }) => {
      await page.setViewportSize(MOBILE);
      await page.goto(e2eEnv.webUrl);
      await signInOnWebAsOwner(page);
      await expect(webAccountMenuTrigger(page)).toBeVisible();
      const menu = await openWebAccountMenu(page);
      const box = await menu.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.x).toBeGreaterThanOrEqual(0);
      expect(box!.x + box!.width).toBeLessThanOrEqual(MOBILE.width);
      const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
      expect(scrollWidth).toBeLessThanOrEqual(MOBILE.width);
    });

    test('the anonymous header keeps the Sign in button', async ({ page }) => {
      await page.goto(e2eEnv.webUrl);
      await expect(webSignInButton(page)).toBeVisible();
      await expect(webAccountMenuTrigger(page)).toHaveCount(0);
    });

    test('the avatar image shows in the button with an empty alt and no CSP violation', async ({
      page,
    }) => {
      const violations = await watchCsp(page);
      await page.goto(e2eEnv.webUrl);
      await signInOnWebAsOwner(page);
      await expect(triggerImage(page)).toHaveAttribute('alt', '');
      await expect(triggerImage(page)).toHaveAttribute('src', /\/media-files\//);
      await expectNoViolation(violations, 'the signed-in site header');
    });
    test('the session read keeps the avatar on the admin media origin; none gives null', async ({
      page,
    }) => {
      await page.goto(e2eEnv.webUrl);
      await signInOnWebAsOwner(page);
      const read = async (): Promise<{ user: Record<string, unknown> }> => {
        const response = await page.request.get(`${e2eEnv.webUrl}${BFF_PATHS.SESSION}`);
        return (await response.json()) as { user: Record<string, unknown> };
      };
      const { user } = await read();
      const adminOrigin = new URL(e2eEnv.adminUrl).origin;
      const { url, thumbnailUrl } = user.avatar as { url: string; thumbnailUrl: string };
      expect(new URL(url).origin).toBe(adminOrigin);
      expect(new URL(thumbnailUrl).origin).toBe(adminOrigin);
      expect(Object.keys(user).sort()).toEqual(['avatar', 'displayName', 'email', 'id', 'role']);

      const reader = await page.context().browser()!.newPage();
      await reader.goto(e2eEnv.webUrl);
      await signInOnWebAsReader(reader);
      const readerRead = await reader.request.get(`${e2eEnv.webUrl}${BFF_PATHS.SESSION}`);
      expect(((await readerRead.json()) as { user: { avatar: unknown } }).user.avatar).toBeNull();
      await reader.close();
    });
  },
);
