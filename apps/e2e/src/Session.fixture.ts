import { expect, type APIRequestContext, type Locator, type Page } from '@playwright/test';

import { API_PATHS, apiUrl } from './Api.endpoints';
import { ADMIN_COPY, API_ENDPOINTS, WEB_COPY } from './Apps.contract';
import {
  E2E_HUMAN_CHECK_TOKEN,
  E2E_VISITOR_ROLE,
  HTTP,
  HUMAN_CHECK_TOKEN_FIELD,
} from './E2e.constants';
import { e2eEnv } from './E2e.env';

/** Opens the login page and submits the form; does not wait for the result. */
export async function submitLogin(page: Page, email: string, password: string): Promise<void> {
  await page.goto('/login');
  await page.getByRole('textbox', { name: ADMIN_COPY.login.emailLabel }).fill(email);
  await page.getByLabel(ADMIN_COPY.login.passwordLabel).fill(password);
  await clickAfterHumanCheck(page.getByRole('button', { name: ADMIN_COPY.login.submit }));
}

const ACCOUNT_MENU_NAME = /^Account menu for /;
const WEB_SIGNED_IN_NAME = /^Signed in as /;

/** The avatar button in the top bar that opens the account menu. */
export const accountMenuTrigger = (page: Page): Locator =>
  page.getByRole('button', { name: ACCOUNT_MENU_NAME });

/** Waits for the signed-in shell (the account menu button in the top bar). */
export async function expectSignedIn(page: Page): Promise<void> {
  await expect(accountMenuTrigger(page)).toBeVisible();
}

/** Opens the account menu from the top bar. */
export async function openUserMenu(page: Page): Promise<Locator> {
  await accountMenuTrigger(page).click();
  const menu = page.getByRole('menu');
  await expect(menu).toBeVisible();
  return menu;
}

/** Picks an item of the open account menu by its name. */
export async function chooseUserMenuItem(page: Page, name: string): Promise<void> {
  const menu = await openUserMenu(page);
  await menu.getByRole('menuitem', { name, exact: true }).click();
}

/** Opens the account menu, signs out and waits for the sign-in page. */
export async function signOutFromUserMenu(page: Page): Promise<void> {
  await chooseUserMenuItem(page, ADMIN_COPY.session.signOut);
  await expect(page.getByRole('heading', { level: 1, name: ADMIN_COPY.login.title })).toBeVisible();
}

/** Signs in through the admin login form and waits for the shell. */
export async function signInAs(page: Page, email: string, password: string): Promise<void> {
  await submitLogin(page, email, password);
  await expectSignedIn(page);
}

export const signInAsOwner = (page: Page): Promise<void> =>
  signInAs(page, e2eEnv.ownerEmail, e2eEnv.ownerPassword);

/** Access token of the owner, from the login API. */
export async function ownerApiToken(request: APIRequestContext): Promise<string> {
  const response = await request.post(apiUrl(API_PATHS.AUTH.LOGIN), {
    data: withHumanCheck({ email: e2eEnv.ownerEmail, password: e2eEnv.ownerPassword }),
  });
  expect(response.status()).toBe(HTTP.OK);
  return ((await response.json()) as { accessToken: string }).accessToken;
}

export const bearer = (token: string): { Authorization: string } => ({
  Authorization: `Bearer ${token}`,
});

/**
 * Signs in as the owner, but answers `GET /auth/me` with the owner's profile
 * under another seeded role (`showOwnerAsRole`). A reviewer account cannot
 * sign in through the form.
 */
export async function signInAsOwnerWithRole(
  page: Page,
  role: string,
  rows?: readonly OwnRoleRow[],
): Promise<void> {
  await showOwnerAsRole(page, role, rows);
  await signInAsOwner(page);
}

/**
 * Answers `GET /auth/me` of an owner session with the owner's profile under
 * another seeded role and that role's own rows (`rolePermissions`, read from
 * `GET /roles` with the owner's token), so the shell is drawn for that role's
 * real rows, or with `rows` when a test needs other ones. For a page already
 * signed in; the caller unroutes `API_ENDPOINTS.AUTH.ME` when done.
 */
export async function showOwnerAsRole(
  page: Page,
  role: string,
  rows?: readonly OwnRoleRow[],
): Promise<void> {
  await page.route(`**${API_ENDPOINTS.AUTH.ME}`, async (route) => {
    const response = await route.fetch();
    const user = (await response.json()) as Record<string, unknown>;
    const authorization = route.request().headers().authorization ?? '';
    const listed = await page.request.get(apiUrl(API_PATHS.ROLES), {
      headers: { authorization },
    });
    const roles = ((await listed.json()) as { data: { slug: string; permissions: OwnRoleRow[] }[] })
      .data;
    const rolePermissions = (rows ?? roles.find((row) => row.slug === role)?.permissions ?? []).map(
      ({ action, subject, writableFields }) => ({
        action,
        subject,
        writableFields: writableFields ?? null,
      }),
    );
    await route.fulfill({ response, json: { ...user, role, rolePermissions } });
  });
}

export interface OwnRoleRow {
  action: string;
  subject: string;
  writableFields?: string[] | null;
}

const REVIEWER_ROLE_SLUG = 'reviewer';
const DEFAULT_REVIEWER_NOTE = 'End-to-end visit';

/** Switches reviewer access on or off through the owner API; switching off ends every session and frees the seats. */
export async function setReviewerAccess(
  request: APIRequestContext,
  enabled: boolean,
): Promise<void> {
  const token = await ownerApiToken(request);
  const response = await request.put(apiUrl(API_PATHS.REVIEWER.SETTINGS), {
    headers: bearer(token),
    data: { enabled },
  });
  expect(response.status()).toBe(HTTP.OK);
}

/** Replaces the permission rows of the seeded reviewer role through the owner API (`[]` restores the seed). */
export async function setReviewerRoleRows(
  request: APIRequestContext,
  rows: readonly Record<string, unknown>[],
): Promise<void> {
  const token = await ownerApiToken(request);
  const listed = await request.get(apiUrl(API_PATHS.ROLES), { headers: bearer(token) });
  expect(listed.status()).toBe(HTTP.OK);
  const roles = ((await listed.json()) as { data: { id: string; slug: string }[] }).data;
  const reviewer = roles.find((role) => role.slug === REVIEWER_ROLE_SLUG);
  expect(reviewer).toBeDefined();
  const replaced = await request.put(apiUrl(`${API_PATHS.ROLES}/${reviewer!.id}/permissions`), {
    headers: bearer(token),
    data: { permissions: rows },
  });
  expect(replaced.status()).toBe(HTTP.OK);
}

/** Opens the reviewer entry dialog on the sign-in page and submits the role and the note (empty: none). */
export async function startReviewerSession(page: Page, note: string): Promise<void> {
  const entry = ADMIN_COPY.reviewer.entry;
  await page.goto('/login');
  await page.getByRole('button', { name: entry.open }).click();
  const dialog = page.getByRole('dialog', { name: entry.title });
  await dialog
    .getByRole('combobox', { name: entry.visitorRoleLabel })
    .selectOption(E2E_VISITOR_ROLE);
  if (note !== '') await dialog.getByRole('textbox', { name: entry.noteLabel }).fill(note);
  await clickAfterHumanCheck(dialog.getByRole('button', { name: entry.submit }));
  await expect(reviewerMenuTrigger(page)).toBeVisible();
}

/**
 * Enters the console as a reviewer through the sign-in page: the owner switches
 * reviewer access on through the API, then the entry dialog starts a reviewer
 * session. End it with `endReview` so the next test finds a free seat.
 */
export async function enterAsReviewer(
  page: Page,
  request: APIRequestContext,
  note = DEFAULT_REVIEWER_NOTE,
): Promise<void> {
  await setReviewerAccess(request, true);
  await startReviewerSession(page, note);
}

/** The avatar button of a reviewer session; it opens the menu that holds "End review". */
export const reviewerMenuTrigger = (page: Page): Locator =>
  page.getByRole('button', { name: ADMIN_COPY.session.reviewerMenu, exact: true });

/** Ends the reviewer session from the banner and waits for the sign-in page. */
export async function endReview(page: Page): Promise<void> {
  await page.getByRole('button', { name: ADMIN_COPY.session.endReview, exact: true }).click();
  await expect(page.getByRole('heading', { level: 1, name: ADMIN_COPY.login.title })).toBeVisible();
}

/** Waits until every human-check widget on the page holds a token, then clicks; the widget fills its token a moment after load. */
export async function clickAfterHumanCheck(button: Locator): Promise<void> {
  const tokens = button.page().locator('input[name="cf-turnstile-response"]');
  await expect
    .poll(async () => {
      const values = await tokens.evaluateAll((inputs) =>
        inputs.map((input) => (input as HTMLInputElement).value),
      );
      return values.length > 0 && values.every((value) => value !== '');
    })
    .toBe(true);
  await button.click();
}

/** Adds the human-check token a direct call to a protected cms-api route needs. */
export function withHumanCheck<T extends object>(body: T): T & Record<string, string> {
  return { ...body, [HUMAN_CHECK_TOKEN_FIELD]: E2E_HUMAN_CHECK_TOKEN };
}

/** The site header's sign-in button, on any page of apps/web. */
export const webSignInButton = (page: Page): Locator =>
  page.getByRole('button', { name: WEB_COPY.session.signIn, exact: true });

/** The site header's avatar button, named "Signed in as <name>", shown while a web session is open. */
export const webAccountMenuTrigger = (page: Page): Locator =>
  page.getByRole('button', { name: WEB_SIGNED_IN_NAME });

/** Opens the header's account dropdown and returns it. */
export async function openWebAccountMenu(page: Page): Promise<Locator> {
  await webAccountMenuTrigger(page).click();
  const menu = page.getByRole('menu');
  await expect(menu).toBeVisible();
  return menu;
}

/** Signs out through the header's account dropdown. */
export async function webSignOut(page: Page): Promise<void> {
  const menu = await openWebAccountMenu(page);
  await menu.getByRole('menuitem', { name: WEB_COPY.session.signOut, exact: true }).click();
}

/** Opens the site header's sign-in dialog on the current page and submits it; does not wait for the result. */
export async function submitWebSignIn(page: Page, email: string, password: string): Promise<void> {
  await webSignInButton(page).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: WEB_COPY.login.emailLabel }).fill(email);
  await dialog.getByLabel(WEB_COPY.login.passwordLabel).fill(password);
  await clickAfterHumanCheck(dialog.getByRole('button', { name: WEB_COPY.login.submit }));
}

/** Signs in on the open page of apps/web as the reader account and waits for the signed-in header. */
export async function signInOnWebAsReader(page: Page): Promise<void> {
  await submitWebSignIn(page, e2eEnv.readerEmail, e2eEnv.readerPassword);
  await expect(webAccountMenuTrigger(page)).toBeVisible();
}

/** Signs in on the open page of apps/web as the owner and waits for the signed-in header. The stack owner has no 2FA. */
export async function signInOnWebAsOwner(page: Page): Promise<void> {
  await submitWebSignIn(page, e2eEnv.ownerEmail, e2eEnv.ownerPassword);
  await expect(webAccountMenuTrigger(page)).toBeVisible();
}

/**
 * Opens the site home and signs in there as the owner, so the next `goto` of a CV link is the
 * owner's render. Each test runs in its own browser context: no owner web session outlives it.
 */
export async function openWebAsOwner(page: Page): Promise<void> {
  await page.goto(e2eEnv.webUrl);
  await signInOnWebAsOwner(page);
}
