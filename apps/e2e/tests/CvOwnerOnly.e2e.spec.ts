import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

import { inviteAccount } from '../src/Accounts.fixture';
import { API_PATHS, apiUrl, BFF_PATHS } from '../src/Api.endpoints';
import { WEB_COPY } from '../src/Apps.contract';
import {
  BFF_ERROR_CODES,
  CV_CACHE_CONTROL,
  CV_NO_INDEX_HEADER,
  CV_NOT_FOUND_HEADING,
  HTTP,
  MALFORMED_DOCUMENT_ID,
  PAGE_CV_A_SLUG,
  RUN_ID,
  UNKNOWN_DOCUMENT_ID,
} from '../src/E2e.constants';
import { e2eEnv } from '../src/E2e.env';
import {
  signInAs,
  signInOnWebAsOwner,
  signInOnWebAsReader,
  submitWebSignIn,
  webAccountMenuTrigger,
  webSignInButton,
  webSignOut,
  withHumanCheck,
} from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });

const OWNER_ONLY_TEST_TIMEOUT_MS = 180_000;
const PRIVILEGED_EMAIL = `e2e-cv-owner-only-${RUN_ID}@domain.localhost`;
const PRIVILEGED_NAME = `CV owner only ${RUN_ID}`;
const PRIVILEGED_PASSWORD = `${e2eEnv.ownerPassword.slice(0, 40)}-cvonly`;
const PRIVILEGED_ROLE = 'Admin';
const ACCOUNT_LIST_PAGE_SIZE = 100;
const ROBOTS_META = 'meta[name="robots"]';

/**
 * apps/web `/cv/<documentId>` is for the signed-in owner only (public-site PS-10, PS-5): a signed-out
 * visitor, a reader and a malformed id get the same 404 page with the PS-5 headers; the BFF read
 * answers 401 signed out and 404 as the reader; signing in as the owner on the 404 page shows the
 * CV and a sign-out shows the 404 page; another privileged account is refused on the web. The spec
 * publishes one CV and removes it afterwards.
 */
test.describe('cv owner only', { tag: ['@web', '@cms-api', '@public-site'] }, () => {
  test.describe.configure({ mode: 'serial', retries: 0 });

  const CV_NAME = `E2E Owner Only ${Date.now()}`;
  const CV_POSITION = 'E2E Owner Only Position';
  let ownerToken = '';
  let cvId = '';

  const webUrl = (path: string): string => `${e2eEnv.webUrl}${path}`;
  const cvUrl = (): string => webUrl(`/cv/${cvId}`);
  const ownerHeaders = () => ({ authorization: `Bearer ${ownerToken}` });

  test.beforeAll(async ({ request }: { request: APIRequestContext }) => {
    const login = await request.post(apiUrl(API_PATHS.AUTH.LOGIN), {
      data: withHumanCheck({ email: e2eEnv.ownerEmail, password: e2eEnv.ownerPassword }),
    });
    ownerToken = ((await login.json()) as { accessToken: string }).accessToken;
    const created = await request.post(apiUrl(API_PATHS.collectionDocuments(PAGE_CV_A_SLUG)), {
      headers: ownerHeaders(),
      data: { values: { name: CV_NAME, position: CV_POSITION, isMain: false } },
    });
    const draft = (await created.json()) as { documentId: string; version: number };
    cvId = draft.documentId;
    await request.post(apiUrl(`${API_PATHS.collectionDocument(PAGE_CV_A_SLUG, cvId)}/publish`), {
      headers: ownerHeaders(),
      data: { expectedVersion: draft.version },
    });
  });

  const disablePrivilegedAccount = async (request: APIRequestContext): Promise<void> => {
    // An account cannot be deleted; the privileged one the test invites is disabled so none stays active.
    const listed = await request.get(
      apiUrl(`${API_PATHS.ACCOUNTS}?page=1&pageSize=${ACCOUNT_LIST_PAGE_SIZE}`),
      { headers: ownerHeaders() },
    );
    const { data } = (await listed.json()) as { data: { id: string; email: string }[] };
    const invited = data.find((account) => account.email === PRIVILEGED_EMAIL);
    if (invited === undefined) return;
    const disabled = await request.post(apiUrl(`${API_PATHS.ACCOUNTS}/${invited.id}/disable`), {
      headers: ownerHeaders(),
    });
    expect(disabled.status()).toBe(HTTP.NO_CONTENT);
  };

  test.afterAll(async ({ request }: { request: APIRequestContext }) => {
    await disablePrivilegedAccount(request);
    const removed = await request.delete(
      apiUrl(API_PATHS.collectionDocument(PAGE_CV_A_SLUG, cvId)),
      {
        headers: ownerHeaders(),
      },
    );
    expect(removed.status()).toBe(HTTP.NO_CONTENT);
  });

  const expectNotFoundPage = async (page: Page, path: string): Promise<string> => {
    const response = await page.context().request.get(webUrl(path));
    const headers = response.headers();
    expect(response.status(), path).toBe(HTTP.NOT_FOUND);
    expect(headers['x-robots-tag'], path).toBe(CV_NO_INDEX_HEADER);
    // `next dev` rewrites Cache-Control to `no-store`; the exact PS-5 value is checked on the full stack.
    if (e2eEnv.isDevStack) expect(headers['cache-control'], path).toContain('no-store');
    else expect(headers['cache-control'], path).toBe(CV_CACHE_CONTROL);
    await page.goto(webUrl(path));
    await expect(page.getByRole('heading', { level: 1, name: CV_NOT_FOUND_HEADING })).toBeVisible();
    // Next adds its own `noindex` robots tag on a not-found page next to the PS-5 one.
    await expect(page.locator(ROBOTS_META).first()).toHaveAttribute('content', CV_NO_INDEX_HEADER);
    await expect(page.getByText(CV_NAME)).toHaveCount(0);
    return response.text();
  };

  test('signed out, the CV link, a malformed id and an unknown id are the same 404 page', async ({
    page,
  }) => {
    const bodies: string[] = [];
    for (const path of [
      `/cv/${cvId}`,
      `/cv/${MALFORMED_DOCUMENT_ID}`,
      `/cv/${UNKNOWN_DOCUMENT_ID}`,
    ]) {
      bodies.push(await expectNotFoundPage(page, path));
    }
    for (const body of bodies) {
      expect(body).not.toContain(CV_NAME);
      expect(body).not.toContain(CV_POSITION);
    }
    await expect(webSignInButton(page)).toBeVisible();
  });

  test('signed out, the BFF answers 401 for every id and 404 without an id', async ({
    request,
  }) => {
    for (const id of [cvId, UNKNOWN_DOCUMENT_ID, MALFORMED_DOCUMENT_ID]) {
      const response = await request.get(webUrl(`${BFF_PATHS.CV}/${id}`));
      expect(response.status(), id).toBe(HTTP.UNAUTHORIZED);
      expect(((await response.json()) as { errorCode: string }).errorCode).toBe(
        BFF_ERROR_CODES.SESSION_REQUIRED,
      );
    }
    expect((await request.get(webUrl(BFF_PATHS.CV))).status()).toBe(HTTP.NOT_FOUND);
  });

  test('a reader session gets the same 404 page and one BFF 404 body for every id', async ({
    page,
  }) => {
    await page.goto(cvUrl());
    await signInOnWebAsReader(page);
    await expect(page.getByRole('heading', { level: 1, name: CV_NOT_FOUND_HEADING })).toBeVisible();
    await expect(page.getByText(CV_NAME)).toHaveCount(0);
    await expectNotFoundPage(page, `/cv/${cvId}`);

    const api = page.context().request;
    const bodies: string[] = [];
    for (const id of [cvId, MALFORMED_DOCUMENT_ID, UNKNOWN_DOCUMENT_ID]) {
      const response = await api.get(webUrl(`${BFF_PATHS.CV}/${id}`));
      expect(response.status(), id).toBe(HTTP.NOT_FOUND);
      const text = await response.text();
      expect(text).toContain(BFF_ERROR_CODES.NOT_FOUND);
      expect(text).not.toContain(CV_NAME);
      bodies.push(text.replaceAll(id, '<id>'));
    }
    expect(new Set(bodies).size).toBe(1);
  });

  test('signing in as the owner on the 404 page shows the CV; a sign-out shows the 404 page again', async ({
    page,
  }) => {
    await page.goto(cvUrl());
    await expect(page.getByRole('heading', { level: 1, name: CV_NOT_FOUND_HEADING })).toBeVisible();
    await signInOnWebAsOwner(page);
    await expect(page.getByRole('heading', { level: 1, name: CV_NAME })).toBeVisible();
    await expect(page).toHaveTitle(`${CV_NAME} - ${CV_POSITION}`);
    expect(page.url()).toBe(cvUrl());
    expect((await page.context().request.get(webUrl(`${BFF_PATHS.CV}/${cvId}`))).status()).toBe(
      HTTP.OK,
    );

    await webSignOut(page);
    await expect(page.getByRole('heading', { level: 1, name: CV_NOT_FOUND_HEADING })).toBeVisible();
    await expect(page.getByRole('heading', { level: 1, name: CV_NAME })).toHaveCount(0);
    await expect(webSignInButton(page)).toBeVisible();
    expect((await page.context().request.get(webUrl(`${BFF_PATHS.CV}/${cvId}`))).status()).toBe(
      HTTP.UNAUTHORIZED,
    );
  });

  test('another privileged account is refused on the web and sees no CV', async ({
    browser,
    page,
  }) => {
    test.setTimeout(OWNER_ONLY_TEST_TIMEOUT_MS);
    const adminContext = await browser.newContext();
    const adminPage = await adminContext.newPage();
    let invitedPage: Page | undefined;
    try {
      await signInAs(adminPage, e2eEnv.ownerEmail, e2eEnv.ownerPassword);
      invitedPage = await inviteAccount(adminPage, browser, {
        email: PRIVILEGED_EMAIL,
        name: PRIVILEGED_NAME,
        role: PRIVILEGED_ROLE,
        password: PRIVILEGED_PASSWORD,
      });
    } finally {
      await invitedPage?.context().close();
      await adminContext.close();
    }

    await page.goto(cvUrl());
    await submitWebSignIn(page, PRIVILEGED_EMAIL, PRIVILEGED_PASSWORD);
    await expect(
      page.getByRole('dialog').getByText(WEB_COPY.login.errors.privileged),
    ).toBeVisible();
    await expect(webAccountMenuTrigger(page)).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole('heading', { level: 1, name: CV_NOT_FOUND_HEADING })).toBeVisible();
    expect((await page.context().request.get(webUrl(`${BFF_PATHS.CV}/${cvId}`))).status()).toBe(
      HTTP.UNAUTHORIZED,
    );
  });
});
