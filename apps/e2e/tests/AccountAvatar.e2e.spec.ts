import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import { ADMIN_COPY, APP_ROUTES } from '../src/Apps.contract';
import { expectNoViolation, watchCsp } from '../src/CspWatch.fixture';
import { HTTP, RUN_ID } from '../src/E2e.constants';
import { pngOf } from '../src/Png.fixture';
import { bearer, ownerApiToken, signInAsOwner } from '../src/Session.fixture';

const profile = ADMIN_COPY.security.profile;
const AVATAR_ERROR_CODE = 'AVATAR_NOT_AN_IMAGE';
const UNKNOWN_MEDIA_ID = '00000000-0000-4000-8000-000000000000';
const IMAGE_MIME = 'image/png';
const PDF_MIME = 'application/pdf';
const PDF_BYTES = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
const MEDIA_FILES_PATH = '**/media-files/**';
const SEED_BASE = 700;

interface UploadedFile {
  id: string;
}

const accountMe = apiUrl(API_PATHS.AUTH.ME);

async function upload(
  request: APIRequestContext,
  token: string,
  file: { name: string; mimeType: string; buffer: Buffer },
): Promise<string> {
  const response = await request.post(apiUrl(API_PATHS.MEDIA), {
    headers: bearer(token),
    multipart: { file },
  });
  expect(response.status()).toBe(HTTP.CREATED);
  return ((await response.json()) as UploadedFile).id;
}

const setAvatar = (request: APIRequestContext, token: string, data: unknown) =>
  request.patch(accountMe, { headers: bearer(token), data });

const avatarOf = async (request: APIRequestContext, token: string) =>
  ((await (await request.get(accountMe, { headers: bearer(token) })).json()) as { avatar: unknown })
    .avatar;

test.describe('account avatar API', { tag: ['@cms-api', '@group-published-cv'] }, () => {
  test('set, protect, replace and remove the own avatar; refuse bad bodies and targets', async ({
    request,
  }) => {
    const token = await ownerApiToken(request);
    const imageId = await upload(request, token, {
      name: `avatar-${RUN_ID}.png`,
      mimeType: IMAGE_MIME,
      buffer: pngOf(SEED_BASE),
    });
    const pdfId = await upload(request, token, {
      name: `avatar-${RUN_ID}.pdf`,
      mimeType: PDF_MIME,
      buffer: PDF_BYTES,
    });
    try {
      expect(await avatarOf(request, token)).toBeNull();

      const set = await setAvatar(request, token, { avatarMediaId: imageId });
      expect(set.status()).toBe(HTTP.OK);
      const body = (await set.json()) as { avatar: { url: string; thumbnailUrl: string } | null };
      expect(body.avatar?.url).toContain('/media-files/');
      expect(await avatarOf(request, token)).toEqual(body.avatar);

      for (const bad of [
        { avatarMediaId: imageId, extra: 1 },
        { avatarMediaId: 'https://example.com/a.png' },
        { avatarMediaId: 5 },
        {},
      ]) {
        const refused = await setAvatar(request, token, bad);
        expect(refused.status()).toBe(HTTP.BAD_REQUEST);
      }
      for (const target of [UNKNOWN_MEDIA_ID, pdfId]) {
        const refused = await setAvatar(request, token, { avatarMediaId: target });
        expect(refused.status()).toBe(HTTP.UNPROCESSABLE);
        expect(((await refused.json()) as { errorCode: string }).errorCode).toBe(AVATAR_ERROR_CODE);
      }
      const anonymous = await request.patch(accountMe, { data: { avatarMediaId: null } });
      expect(anonymous.status()).toBe(HTTP.UNAUTHORIZED);
      expect(await avatarOf(request, token)).toEqual(body.avatar);

      const inUse = await request.delete(`${apiUrl(API_PATHS.MEDIA)}/${imageId}`, {
        headers: bearer(token),
      });
      expect(inUse.status()).toBe(HTTP.CONFLICT);

      const removed = await setAvatar(request, token, { avatarMediaId: null });
      expect(removed.status()).toBe(HTTP.OK);
      expect(await avatarOf(request, token)).toBeNull();
    } finally {
      await setAvatar(request, token, { avatarMediaId: null });
      for (const id of [imageId, pdfId]) {
        await request.delete(`${apiUrl(API_PATHS.MEDIA)}/${id}`, { headers: bearer(token) });
      }
    }
  });
});

const menuButton = (page: Page) => page.getByRole('button', { name: /^Account menu for / });

test.describe(
  'account avatar screens',
  { tag: ['@cms-admin', '@cms-api', '@group-published-cv'] },
  () => {
    test('profile: pick shows the image in the page and the menu; a broken image falls back to initials; remove restores them', async ({
      page,
      request,
    }) => {
      const token = await ownerApiToken(request);
      const fileName = `avatar-ui-${RUN_ID}.png`;
      const imageId = await upload(request, token, {
        name: fileName,
        mimeType: IMAGE_MIME,
        buffer: pngOf(SEED_BASE + 1),
      });
      try {
        await signInAsOwner(page);
        await page.goto(APP_ROUTES.PROFILE);
        await expect(page.getByRole('button', { name: profile.avatar.remove })).toHaveCount(0);

        await page.getByRole('button', { name: profile.avatar.change }).click();
        const dialog = page.getByRole('dialog');
        await expect(
          dialog.getByRole('button', { name: new RegExp(`^Select .*\\.pdf$`) }),
        ).toHaveCount(0);
        await dialog
          .getByRole('button', { name: new RegExp(`^Select avatar-ui-${RUN_ID}`) })
          .click();

        await expect(page.getByText(profile.avatar.changed).first()).toBeVisible();
        await expect(menuButton(page).locator('img')).toHaveAttribute('alt', '');
        await expect(menuButton(page).locator('img')).toBeVisible();
        await expect(page.getByRole('button', { name: profile.avatar.remove })).toBeVisible();

        await page.reload();
        await expect(menuButton(page).locator('img')).toBeVisible();

        await page.route(MEDIA_FILES_PATH, (route) => route.abort());
        await page.reload();
        await expect(page.getByRole('button', { name: profile.avatar.remove })).toBeVisible();
        await expect(menuButton(page).locator('img')).toHaveCount(0);
        await expect(menuButton(page)).not.toHaveText('');
        await page.unroute(MEDIA_FILES_PATH);

        await page.reload();
        await page.getByRole('button', { name: profile.avatar.remove }).click();
        await expect(page.getByRole('button', { name: profile.avatar.remove })).toHaveCount(0);
        await expect(menuButton(page).locator('img')).toHaveCount(0);
      } finally {
        await setAvatar(request, token, { avatarMediaId: null });
        await request.delete(`${apiUrl(API_PATHS.MEDIA)}/${imageId}`, { headers: bearer(token) });
      }
    });

    test('a set avatar loads in the menu and on the profile page with no CSP violation or console error', async ({
      page,
      request,
    }) => {
      const token = await ownerApiToken(request);
      const imageId = await upload(request, token, {
        name: `avatar-csp-${RUN_ID}.png`,
        mimeType: IMAGE_MIME,
        buffer: pngOf(SEED_BASE + 2),
      });
      try {
        expect((await setAvatar(request, token, { avatarMediaId: imageId })).ok()).toBe(true);
        const readViolations = await watchCsp(page);
        await signInAsOwner(page);
        const consoleErrors: string[] = [];
        page.on('console', (message) => {
          if (message.type() === 'error') consoleErrors.push(message.text());
        });
        await page.goto(APP_ROUTES.PROFILE);
        await expect(menuButton(page).locator('img')).toBeVisible();
        await page.reload();
        await expect(menuButton(page).locator('img')).toBeVisible();
        await expect(page.getByRole('button', { name: profile.avatar.remove })).toBeVisible();
        await expectNoViolation(readViolations, 'the profile page with an avatar');
        expect(consoleErrors).toEqual([]);
      } finally {
        await setAvatar(request, token, { avatarMediaId: null });
        await request.delete(`${apiUrl(API_PATHS.MEDIA)}/${imageId}`, { headers: bearer(token) });
      }
    });
  },
);
