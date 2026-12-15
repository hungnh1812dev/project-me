import { expect, test, type APIRequestContext, type APIResponse } from '@playwright/test';

import {
  API_PATHS,
  apiUrl,
  BFF_PATHS,
  isCmsApiRequest,
  REMOVED_BFF_PATHS,
} from '../src/Api.endpoints';
import { WEB_COPY } from '../src/Apps.contract';
import { HTTP, PAGE_CV_A_SLUG, PROFILE_SLUG, SLOW_STATE_TIMEOUT_MS } from '../src/E2e.constants';
import { e2eEnv } from '../src/E2e.env';
import { openWebAsOwner, webAccountMenuTrigger, withHumanCheck } from '../src/Session.fixture';

/**
 * apps/web `/cv/<documentId>` (CV page, PS-10) and `/` and `/status` (module status). The CV is
 * read once through the BFF with the signed-in owner's session, every value unmasked, and never
 * rendered on the server. The spec publishes its own main page-cv-a and profile (newest wins) and
 * removes both afterwards; signed-out, reader and other-account cases are in `CvOwnerOnly`.
 */
test.describe(
  'cv page',
  { tag: ['@web', '@cms-api', '@public-site', '@smoke', '@group-published-cv'] },
  () => {
    test.describe.configure({ mode: 'serial', retries: 0 });

    const CV_NAME = `E2E CV ${Date.now()}`;
    const CV_POSITION = 'E2E Position';
    const SECRET_COMPANY = `E2E Secret Co ${Date.now()}`;
    const PROFILE_NAME = `E2E Profile ${Date.now()}`;
    const PROFILE_LINKEDIN = 'https://www.linkedin.com/in/e2e-profile';
    const SECRET_PHONE = '+1 555 0142';
    const SECRET_EMAIL = 'e2e-secret@example.com';

    let cvUrl = '';
    let bffCvPath = '';

    const isGraphqlRequest = (url: string): boolean =>
      new URL(url).pathname.endsWith(API_PATHS.GRAPHQL);

    let ownerToken = '';
    let cvId = '';
    let profileId = '';

    const ownerHeaders = () => ({ authorization: `Bearer ${ownerToken}` });

    const publishDraft = async (
      request: APIRequestContext,
      slug: string,
      created: APIResponse,
    ): Promise<string> => {
      const draft = (await created.json()) as { documentId: string; version: number };
      await request.post(apiUrl(`${API_PATHS.document(slug, draft.documentId)}/publish`), {
        headers: ownerHeaders(),
        data: { expectedVersion: draft.version },
      });
      return draft.documentId;
    };

    test.beforeAll(async ({ request }) => {
      const login = await request.post(apiUrl(API_PATHS.AUTH.LOGIN), {
        data: withHumanCheck({ email: e2eEnv.ownerEmail, password: e2eEnv.ownerPassword }),
      });
      ownerToken = ((await login.json()) as { accessToken: string }).accessToken;
      const created = await request.post(apiUrl(API_PATHS.documents(PAGE_CV_A_SLUG)), {
        headers: ownerHeaders(),
        data: {
          values: {
            name: CV_NAME,
            position: CV_POSITION,
            isMain: true,
            summary: '<p>Safe <b>text</b></p><img src=x onerror="window.e2ePwned=1">',
          },
          components: {
            experiences: [{ values: { company: SECRET_COMPANY, period: '2020' } }],
          },
        },
      });
      cvId = await publishDraft(request, PAGE_CV_A_SLUG, created);
      cvUrl = `${e2eEnv.webUrl}/cv/${cvId}`;
      bffCvPath = `${BFF_PATHS.CV}/${cvId}`;
      const profile = await request.post(apiUrl(API_PATHS.documents(PROFILE_SLUG)), {
        headers: ownerHeaders(),
        data: {
          values: {
            name: PROFILE_NAME,
            phone: SECRET_PHONE,
            email: SECRET_EMAIL,
            linkedin: PROFILE_LINKEDIN,
          },
        },
      });
      profileId = await publishDraft(request, PROFILE_SLUG, profile);
    });

    test.afterAll(async ({ request }) => {
      const created: [string, string][] = [
        [PAGE_CV_A_SLUG, cvId],
        [PROFILE_SLUG, profileId],
      ];
      for (const [slug, documentId] of created) {
        const removed = await request.delete(apiUrl(API_PATHS.document(slug, documentId)), {
          headers: ownerHeaders(),
        });
        expect(removed.status()).toBe(HTTP.NO_CONTENT);
      }
    });

    test('the owner sees the CV with every value unmasked, the title and no richtext handler', async ({
      page,
    }) => {
      await openWebAsOwner(page);
      await page.goto(cvUrl);
      await expect(page.getByRole('heading', { level: 1, name: CV_NAME })).toBeVisible();
      await expect(page.getByText(CV_POSITION)).toBeVisible();
      await expect(page).toHaveTitle(`${CV_NAME} - ${CV_POSITION}`);
      await expect(page.getByText(SECRET_COMPANY)).toBeVisible();
      await expect(page.getByText(SECRET_PHONE)).toBeVisible();
      await expect(page.getByText(SECRET_EMAIL)).toBeVisible();
      await expect(page.getByText('***', { exact: false })).toHaveCount(0);
      await expect(page.getByRole('link', { name: PROFILE_LINKEDIN })).toBeVisible();
      expect(await page.evaluate(() => (window as { e2ePwned?: number }).e2ePwned)).toBeUndefined();
    });

    test('the owner render holds no CV or profile data in its HTML and the browser reads the CV once through the BFF', async ({
      page,
    }) => {
      await openWebAsOwner(page);
      const html = await (await page.context().request.get(cvUrl)).text();
      for (const value of [CV_NAME, CV_POSITION, SECRET_COMPANY, SECRET_PHONE, SECRET_EMAIL]) {
        expect(html, value).not.toContain(value);
      }
      expect(html).not.toContain('onerror');

      const cvCalls: string[] = [];
      const strayCalls: string[] = [];
      page.on('request', (req) => {
        const { pathname } = new URL(req.url());
        if (pathname === bffCvPath) cvCalls.push(pathname);
        // The shell may load the owner's avatar from the media origin; images carry no CV data.
        if (req.resourceType() === 'image') return;
        if (isCmsApiRequest(req.url()) || isGraphqlRequest(req.url())) strayCalls.push(pathname);
      });
      await page.goto(cvUrl);
      await expect(page.getByRole('heading', { level: 1, name: CV_NAME })).toBeVisible();
      expect(cvCalls).toHaveLength(1);
      expect(strayCalls).toEqual([]);
    });

    test('a failed owner read shows no CV and keeps the shell intact', async ({ page }) => {
      await openWebAsOwner(page);
      await page.route(`**${bffCvPath}`, (route) =>
        route.fulfill({ status: HTTP.BAD_GATEWAY, body: '' }),
      );
      await page.goto(cvUrl);
      await expect(webAccountMenuTrigger(page)).toBeVisible();
      await expect(page.getByRole('heading', { level: 1, name: CV_NAME })).toHaveCount(0);
      await expect(page.getByText(SECRET_COMPANY)).toHaveCount(0);
      await expect(page.getByText(CV_POSITION)).toHaveCount(0);
    });

    test('the home page and /status show the status card', async ({ page, request }) => {
      await page.goto(e2eEnv.webUrl);
      await expect(page.getByText(WEB_COPY.status.state.ok)).toBeVisible({
        timeout: SLOW_STATE_TIMEOUT_MS,
      });
      await page.getByRole('button', { name: WEB_COPY.status.checkAgain }).click();
      await expect(page.getByText(WEB_COPY.status.state.ok)).toBeVisible({
        timeout: SLOW_STATE_TIMEOUT_MS,
      });

      expect((await request.get(`${e2eEnv.webUrl}/status`)).status()).toBe(HTTP.OK);
      await page.goto(`${e2eEnv.webUrl}/status`);
      await expect(page.getByText(WEB_COPY.status.state.ok)).toBeVisible({
        timeout: SLOW_STATE_TIMEOUT_MS,
      });
    });

    test('the removed /bff/v1 path answers 404 on the web origin', async ({ request }) => {
      for (const path of [
        REMOVED_BFF_PATHS.HEALTH,
        REMOVED_BFF_PATHS.SESSION,
        REMOVED_BFF_PATHS.CV,
      ]) {
        expect((await request.get(`${e2eEnv.webUrl}${path}`)).status(), path).toBe(HTTP.NOT_FOUND);
      }
      const login = await request.post(`${e2eEnv.webUrl}${REMOVED_BFF_PATHS.LOGIN}`, { data: {} });
      expect(login.status(), REMOVED_BFF_PATHS.LOGIN).toBe(HTTP.NOT_FOUND);
    });
  },
);
