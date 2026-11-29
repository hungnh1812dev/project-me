import { expect, type APIRequestContext, type Browser, type Page } from '@playwright/test';

import { API_PATHS, apiUrl } from './Api.endpoints';
import { ADMIN_COPY } from './Apps.contract';
import { HTTP } from './E2e.constants';
import { labelStartingWith } from './Locators.fixture';
import { mailIdsFor, waitForCode } from './Mailpit.client';

interface InvitedAccount {
  email: string;
  name: string;
  role: string;
  password: string;
}

/**
 * Invites an account from the owner's `/accounts` page, sets its password on
 * `/set-password` in a fresh context, and returns that page (not signed in).
 * For specs that need a second account; the invite flow itself is tested in
 * `AccessAdmin.e2e.spec.ts`.
 */
export async function inviteAccount(
  ownerPage: Page,
  browser: Browser,
  account: InvitedAccount,
  onPageError?: (message: string) => void,
): Promise<Page> {
  const access = ADMIN_COPY.access;
  const password = ADMIN_COPY.password;
  const ownerContext = ownerPage.context();

  await ownerPage.goto('/accounts');
  const seen = await mailIdsFor(ownerContext, account.email);
  await ownerPage.getByRole('button', { name: access.accounts.invite }).click();
  const dialog = ownerPage.getByRole('dialog', { name: access.invite.title });
  await dialog.getByLabel(labelStartingWith(access.invite.emailLabel)).fill(account.email);
  await dialog.getByLabel(labelStartingWith(access.invite.displayNameLabel)).fill(account.name);
  await dialog.getByLabel(labelStartingWith(access.invite.roleLabel)).selectOption(account.role);
  await dialog.getByRole('button', { name: access.invite.submit }).click();
  await expect(dialog).toBeHidden();
  const code = await waitForCode(ownerContext, account.email, seen);

  const page = await (await browser.newContext()).newPage();
  if (onPageError !== undefined) {
    page.on('pageerror', (error) => onPageError(error.message));
  }
  await page.goto('/set-password');
  await page.getByLabel(labelStartingWith(password.emailLabel)).fill(account.email);
  await page.getByLabel(labelStartingWith(password.codeLabel)).fill(code);
  await page.getByLabel(labelStartingWith(password.newPasswordLabel)).fill(account.password);
  await page.getByLabel(labelStartingWith(password.confirmPasswordLabel)).fill(account.password);
  await page.getByRole('button', { name: password.set.submit }).click();
  await expect(
    page.getByRole('status').filter({ hasText: ADMIN_COPY.login.notices.passwordSet }),
  ).toHaveText(ADMIN_COPY.login.notices.passwordSet);
  return page;
}

interface CustomRole {
  slug: string;
  /** Carries `RUN_ID`, e.g. `E2E <purpose> <RUN_ID>`. */
  name: string;
  /** Custom ranks only (11 to 39). */
  rank: number;
}

/** One permission row of `PUT /roles/:id/permissions`, e.g. `{ subject, action: 'read' }`. */
export type RoleRow = Record<string, unknown>;

const ownerHeaders = (ownerToken: string) => ({ authorization: `Bearer ${ownerToken}` });

/** Creates a custom role holding exactly `rows` through the API; returns its id. */
export async function createRoleWithRows(
  request: APIRequestContext,
  ownerToken: string,
  role: CustomRole,
  rows: readonly RoleRow[],
): Promise<string> {
  const created = await request.post(apiUrl(API_PATHS.ROLES), {
    headers: ownerHeaders(ownerToken),
    data: role,
  });
  expect(created.status()).toBe(HTTP.CREATED);
  const { id } = (await created.json()) as { id: string };
  const filled = await request.put(apiUrl(`${API_PATHS.ROLES}/${id}/permissions`), {
    headers: ownerHeaders(ownerToken),
    data: { permissions: rows },
  });
  expect(filled.status()).toBe(HTTP.OK);
  return id;
}

/** Deletes a custom role (delete its accounts first). */
export async function deleteRole(
  request: APIRequestContext,
  ownerToken: string,
  id: string,
): Promise<void> {
  const removed = await request.delete(apiUrl(`${API_PATHS.ROLES}/${id}`), {
    headers: ownerHeaders(ownerToken),
  });
  expect(removed.status()).toBe(HTTP.NO_CONTENT);
}

const ACCOUNT_PAGE_SIZE = 100;

/** Built-in role a retired account moves to; invitable and without access to owner-only types. */
const RETIRED_ACCOUNT_ROLE_SLUG = 'editor';

interface RoleListItem {
  id: string;
  slug: string;
  accountCount: number;
}

interface AccountListItem {
  id: string;
  role: { id: string };
}

async function accountsHoldingRole(
  request: APIRequestContext,
  ownerToken: string,
  roleId: string,
  expectedCount: number,
): Promise<AccountListItem[]> {
  const held: AccountListItem[] = [];
  for (let page = 1; held.length < expectedCount; page += 1) {
    const response = await request.get(
      apiUrl(`${API_PATHS.ACCOUNTS}?page=${page}&pageSize=${ACCOUNT_PAGE_SIZE}`),
      { headers: ownerHeaders(ownerToken) },
    );
    expect(response.status()).toBe(HTTP.OK);
    const { data } = (await response.json()) as { data: AccountListItem[] };
    held.push(...data.filter((account) => account.role.id === roleId));
    if (data.length < ACCOUNT_PAGE_SIZE) break;
  }
  return held;
}

/**
 * Removes a custom role together with the accounts that hold it. An account
 * cannot be deleted and a role in use cannot be deleted, so each account moves
 * to a built-in role (`editor`) and is disabled first.
 */
export async function deleteRoleAndRetireAccounts(
  request: APIRequestContext,
  ownerToken: string,
  id: string,
): Promise<void> {
  const listed = await request.get(apiUrl(API_PATHS.ROLES), { headers: ownerHeaders(ownerToken) });
  expect(listed.status()).toBe(HTTP.OK);
  const { data: roles } = (await listed.json()) as { data: RoleListItem[] };
  const role = roles.find((candidate) => candidate.id === id);
  const fallback = roles.find((candidate) => candidate.slug === RETIRED_ACCOUNT_ROLE_SLUG);
  if (role === undefined || fallback === undefined) return;
  for (const account of await accountsHoldingRole(request, ownerToken, id, role.accountCount)) {
    const moved = await request.patch(apiUrl(`${API_PATHS.ACCOUNTS}/${account.id}`), {
      headers: ownerHeaders(ownerToken),
      data: { roleId: fallback.id },
    });
    expect(moved.status()).toBe(HTTP.OK);
    const disabled = await request.post(apiUrl(`${API_PATHS.ACCOUNTS}/${account.id}/disable`), {
      headers: ownerHeaders(ownerToken),
    });
    expect(disabled.status()).toBe(HTTP.NO_CONTENT);
  }
  await deleteRole(request, ownerToken, id);
}
