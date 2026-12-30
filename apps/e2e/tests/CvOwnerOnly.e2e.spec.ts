import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

import { inviteAccount } from '../src/Accounts.fixture';
import { API_PATHS, apiUrl, BFF_PATHS } from '../src/Api.endpoints';
import { WEB_COPY } from '../src/Apps.contract';
import { cvBPayload } from '../src/CvPrint.fixture';
import { CV_NOT_FOUND_HEADING, HTTP, PAGE_CV_B_SLUG, RUN_ID } from '../src/E2e.constants';
import { e2eEnv } from '../src/E2e.env';
import { publishCollectionDocument, type RestoreDocument } from '../src/PublishedDocument.fixture';
import {
  signInAs,
  submitWebSignIn,
  webAccountMenuTrigger,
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

/**
 * apps/web `/cv/b/<documentId>` is for the signed-in owner only (public-site PS-10): another
 * privileged account is refused on the web and sees no CV. What a signed-out visitor, a reader and
 * the owner get is in `CvB`. The spec publishes one CV-B and removes it afterwards.
 */
test.describe('cv owner only', { tag: ['@web', '@cms-api', '@public-site'] }, () => {
  test.describe.configure({ mode: 'serial', retries: 0 });

  const CV_NAME = `E2E Owner Only ${Date.now()}`;
  const CV_POSITION = 'E2E Owner Only Position';
  const SECRET_COMPANY = `E2E Owner Only Co ${Date.now()}`;
  let ownerToken = '';
  let cvId = '';
  let restoreCv: RestoreDocument | undefined;

  const webUrl = (path: string): string => `${e2eEnv.webUrl}${path}`;
  const cvUrl = (): string => webUrl(`/cv/b/${cvId}`);
  const ownerHeaders = () => ({ authorization: `Bearer ${ownerToken}` });

  test.beforeAll(async ({ request }: { request: APIRequestContext }) => {
    const login = await request.post(apiUrl(API_PATHS.AUTH.LOGIN), {
      data: withHumanCheck({ email: e2eEnv.ownerEmail, password: e2eEnv.ownerPassword }),
    });
    ownerToken = ((await login.json()) as { accessToken: string }).accessToken;
    const cv = await publishCollectionDocument(
      request,
      ownerToken,
      PAGE_CV_B_SLUG,
      cvBPayload(CV_NAME, CV_POSITION, SECRET_COMPANY),
    );
    cvId = cv.documentId;
    restoreCv = cv.restore;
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
    await restoreCv?.(request);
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
    expect((await page.context().request.get(webUrl(`${BFF_PATHS.CV}/b/${cvId}`))).status()).toBe(
      HTTP.UNAUTHORIZED,
    );
  });
});
