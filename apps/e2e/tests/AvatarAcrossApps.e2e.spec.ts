import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

import { API_PATHS, apiUrl, BFF_PATHS } from '../src/Api.endpoints';
import { ADMIN_COPY, APP_ROUTES, WEB_COPY } from '../src/Apps.contract';
import { expectNoViolation, watchCsp } from '../src/CspWatch.fixture';
import { HTTP, RUN_ID } from '../src/E2e.constants';
import { e2eEnv } from '../src/E2e.env';
import { pngOf } from '../src/Png.fixture';
import {
  bearer,
  openWebAccountMenu,
  ownerApiToken,
  signInAs,
  signInAsOwner,
  submitWebSignIn,
  webAccountMenuTrigger,
  withHumanCheck,
} from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });

const profile = ADMIN_COPY.security.profile;
const IMAGE_MIME = 'image/png';
const SEED_BASE = 950;
const MEDIA_IN_USE_CODE = 'MEDIA_IN_USE';

interface Avatar {
  id: string;
  url: string;
  thumbnailUrl: string;
}

const accountMe = apiUrl(API_PATHS.AUTH.ME);
const mediaUrl = apiUrl(API_PATHS.MEDIA);

async function upload(request: APIRequestContext, token: string, seed: number): Promise<string> {
  const response = await request.post(mediaUrl, {
    headers: bearer(token),
    multipart: {
      file: { name: `across-${RUN_ID}-${seed}.png`, mimeType: IMAGE_MIME, buffer: pngOf(seed) },
    },
  });
  expect(response.status()).toBe(HTTP.CREATED);
  return ((await response.json()) as { id: string }).id;
}

const adminAvatar = async (request: APIRequestContext, token: string): Promise<Avatar | null> =>
  (
    (await (await request.get(accountMe, { headers: bearer(token) })).json()) as {
      avatar: Avatar | null;
    }
  ).avatar;

async function webSession(page: Page): Promise<{ user: Record<string, unknown> }> {
  const response = await page.request.get(`${e2eEnv.webUrl}${BFF_PATHS.SESSION}`);
  return (await response.json()) as { user: Record<string, unknown> };
}

/** The web session drops the media id: only cms-admin's picker needs it. */
const asWebAvatar = (avatar: Avatar | null) =>
  avatar && { url: avatar.url, thumbnailUrl: avatar.thumbnailUrl };

const adminMenuButton = (page: Page) => page.getByRole('button', { name: /^Account menu for / });
const webImage = (page: Page) => webAccountMenuTrigger(page).locator('img');

async function pickAvatarInAdmin(page: Page, seed: number): Promise<void> {
  await page.goto(APP_ROUTES.PROFILE);
  await page.getByRole('button', { name: profile.avatar.change }).click();
  await page
    .getByRole('dialog')
    .getByRole('button', { name: new RegExp(`^Select across-${RUN_ID}-${seed}`) })
    .click();
  await expect(page.getByText(profile.avatar.changed).first()).toBeVisible();
}

test.describe(
  'avatar across cms-admin and web',
  { tag: ['@cms-admin', '@web', '@cms-api'] },
  () => {
    test('owner: set in admin shows on web, replace keeps it, delete is refused, remove falls back to initials', async ({
      browser,
      page,
      request,
    }) => {
      const token = await ownerApiToken(request);
      const imageId = await upload(request, token, SEED_BASE);
      const web = await (await browser.newContext()).newPage();
      try {
        await signInAsOwner(page);
        await expect(adminMenuButton(page).locator('img')).toHaveCount(0);
        await pickAvatarInAdmin(page, SEED_BASE);
        await expect(adminMenuButton(page).locator('img')).toBeVisible();

        const violations = await watchCsp(web);
        const failedImages: string[] = [];
        web.on('requestfailed', (failed) => {
          if (failed.resourceType() === 'image') failedImages.push(failed.url());
        });
        await web.goto(e2eEnv.webUrl);
        await submitWebSignIn(web, e2eEnv.ownerEmail, e2eEnv.ownerPassword);
        await expect(webImage(web)).toBeVisible();
        await expect(webImage(web)).toHaveAttribute('alt', '');
        await expect(webImage(web)).toHaveAttribute('src', /\/media-files\//);
        const menu = await openWebAccountMenu(web);
        await expect(menu).toContainText(e2eEnv.ownerEmail);
        await expect(menu.getByRole('menuitem')).toHaveText([WEB_COPY.session.signOut]);
        await expect(menu.getByRole('link')).toHaveCount(0);
        await expectNoViolation(violations, 'the web header with an avatar');
        expect(failedImages).toEqual([]);

        const set = await adminAvatar(request, token);
        const { user } = await webSession(web);
        expect(set?.id).toBe(imageId);
        expect(user.avatar).toEqual(asWebAvatar(set));
        expect(Object.keys(user).sort()).toEqual(['avatar', 'displayName', 'email', 'id', 'role']);

        const inUse = await request.delete(`${mediaUrl}/${imageId}`, { headers: bearer(token) });
        expect(inUse.status()).toBe(HTTP.CONFLICT);
        expect(((await inUse.json()) as { errorCode: string }).errorCode).toBe(MEDIA_IN_USE_CODE);

        const replaced = await request.put(`${mediaUrl}/${imageId}/file`, {
          headers: bearer(token),
          multipart: {
            file: {
              name: `across-${RUN_ID}-r.png`,
              mimeType: IMAGE_MIME,
              buffer: pngOf(SEED_BASE + 1),
            },
          },
        });
        expect(replaced.ok()).toBe(true);
        const afterReplace = await adminAvatar(request, token);
        expect(afterReplace).not.toBeNull();
        expect(afterReplace?.url).not.toBe(set?.url);
        expect((await webSession(web)).user.avatar).toEqual(asWebAvatar(afterReplace));
        await web.reload();
        await expect(webImage(web)).toBeVisible();

        await page.goto(APP_ROUTES.PROFILE);
        await page.getByRole('button', { name: profile.avatar.remove }).click();
        await expect(page.getByRole('button', { name: profile.avatar.remove })).toHaveCount(0);
        await expect.poll(() => adminAvatar(request, token)).toBeNull();
        await expect.poll(async () => (await webSession(web)).user.avatar).toBeNull();
        await web.reload();
        await expect(webAccountMenuTrigger(web)).toBeVisible();
        await expect(webImage(web)).toHaveCount(0);
        await expect(webAccountMenuTrigger(web)).toContainText(/\S/);
      } finally {
        await request.patch(accountMe, { headers: bearer(token), data: { avatarMediaId: null } });
        await request.delete(`${mediaUrl}/${imageId}`, { headers: bearer(token) });
        await web.context().close();
      }
    });

    test('editor: sets an avatar in admin; the web refuses the editor session, so no avatar shows there', async ({
      browser,
      page,
      request,
    }) => {
      test.skip(
        !e2eEnv.editorEmail || !e2eEnv.editorPassword,
        'E2E_EDITOR_EMAIL / PASSWORD not set',
      );
      const email = e2eEnv.editorEmail as string;
      const password = e2eEnv.editorPassword as string;
      const ownerToken = await ownerApiToken(request);
      const login = await request.post(apiUrl(API_PATHS.AUTH.LOGIN), {
        data: withHumanCheck({ email, password }),
      });
      expect(login.status()).toBe(HTTP.OK);
      const editorToken = ((await login.json()) as { accessToken: string }).accessToken;
      const imageId = await upload(request, ownerToken, SEED_BASE + 2);
      const web = await (await browser.newContext()).newPage();
      try {
        await signInAs(page, email, password);
        await pickAvatarInAdmin(page, SEED_BASE + 2);

        await expect(adminMenuButton(page).locator('img')).toBeVisible();
        expect(await adminAvatar(request, editorToken)).not.toBeNull();

        // Web refuses an editor session by design (public-site rules, Q-CVS6): no avatar button there.
        await web.goto(e2eEnv.webUrl);
        await submitWebSignIn(web, email, password);
        await expect(
          web
            .getByRole('dialog')
            .getByRole('alert')
            .filter({ hasText: /admin console/i }),
        ).toBeVisible();
        await expect(webAccountMenuTrigger(web)).toHaveCount(0);
        expect(
          JSON.stringify(
            await (await web.request.get(`${e2eEnv.webUrl}${BFF_PATHS.SESSION}`)).json(),
          ),
        ).not.toContain('thumbnailUrl');
      } finally {
        await request.patch(accountMe, {
          headers: bearer(editorToken),
          data: { avatarMediaId: null },
        });
        await request.delete(`${mediaUrl}/${imageId}`, { headers: bearer(ownerToken) });
        await web.context().close();
      }
    });
  },
);
