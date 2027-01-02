import { API_ENDPOINTS } from '@config/Api.endpoints';
import { APP_ROUTES } from '@config/App.routes';
import { EN_TEXT } from '@config/locales/en';
import type { Role } from '@features/access/api/Access.api';
import type { AuditLogRow, AuditLogsPage } from '@features/audit-logs/AuditLogs.api';
import type { CurrentUser } from '@features/auth/session/store/Auth.slice';
import type { FakeHandler } from '@test/FakeApi.fixture';
import { createTestServices, renderApp, TEST_USER } from '@test/RenderApp.fixture';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const { REFRESH, ME } = API_ENDPOINTS.AUTH;
const LIST = `GET ${API_ENDPOINTS.AUDIT_LOGS.LIST}`;
const copy = EN_TEXT.auditLogs;

const adminRole: Role = {
  id: 'role_admin',
  slug: 'admin',
  name: 'Admin',
  rank: 80,
  isSystem: true,
  accountCount: 1,
  manageable: true,
  permissions: [],
};
const admin: CurrentUser = { ...TEST_USER, id: 'acc_a', role: 'admin' };

function row(overrides: Partial<AuditLogRow> = {}): AuditLogRow {
  return {
    id: '1',
    createdAt: '2026-12-01T08:30:00.000Z',
    action: 'role.created',
    actor: { type: 'account', displayName: 'Mai Tran', roleName: 'Owner' },
    subject: 'roles',
    targetId: 'role_editor',
    requestId: 'req-abc.1',
    origin: 'admin',
    authMethod: null,
    failureReason: null,
    userAgent: null,
    browser: null,
    ipHash: null,
    changes: null,
    metadata: { fields: ['name'] },
    ...overrides,
  };
}

const pageOf = (
  rows: AuditLogRow[],
  total = rows.length,
): { status: number; data: AuditLogsPage } => ({
  status: 200,
  data: { data: rows, meta: { page: 1, pageSize: 20, total, oldestAt: null } },
});

async function open(
  user: CurrentUser,
  list: FakeHandler = () => pageOf([row()]),
  route: string = APP_ROUTES.AUDIT_LOGS,
) {
  const { api, services } = createTestServices({
    [`POST ${REFRESH}`]: () => ({ status: 200, data: { accessToken: 't1' } }),
    [`GET ${ME}`]: () => ({ status: 200, data: user }),
    [`GET ${API_ENDPOINTS.ROLES.LIST}`]: () => ({ status: 200, data: { data: [adminRole] } }),
    [LIST]: list,
  });
  await services.session.restore();
  renderApp(services, route);
  return { api };
}

const lastParams = (api: Awaited<ReturnType<typeof open>>['api']) =>
  api.callsTo(LIST).at(-1)?.params as Record<string, unknown>;

describe('AuditLogsPage', () => {
  it('shows a row with its action label, actor and subject, and keeps the target for the detail', async () => {
    await open(TEST_USER);
    const table = await screen.findByRole('table', { name: copy.tableLabel });
    expect(within(table).getByText(copy.actions['role.created'] ?? '')).toBeVisible();
    expect(within(table).getByText('Mai Tran (Owner)')).toBeVisible();
    expect(within(table).getByText('roles')).toBeVisible();
    expect(within(table).queryByText('role_editor')).not.toBeInTheDocument();
  });

  it.each([
    [200, copy.result.success],
    [403, copy.result.refused],
  ])('shows the request of a reviewer row answered %d and its result', async (status, result) => {
    await open(TEST_USER, () =>
      pageOf([
        row({
          action: 'reviewer.request',
          metadata: { method: 'GET', routePattern: '/documents/collection/:slug', status },
        }),
      ]),
    );
    expect(
      await screen.findByText(copy.request('GET', '/documents/collection/:slug', status)),
    ).toBeVisible();
    expect(screen.getByText(result)).toBeVisible();
  });

  it('shows the raw action when it is unknown and the raw type of an unknown actor', async () => {
    await open(TEST_USER, () =>
      pageOf([
        row({
          action: 'future.event',
          actor: { type: 'robot' } as unknown as AuditLogRow['actor'],
        }),
      ]),
    );
    expect(await screen.findByText('future.event')).toBeVisible();
    expect(screen.getByText('robot')).toBeVisible();
  });

  it.each([
    [{ type: 'reviewer_session', sessionId: 'c0ffee00-1111' }, copy.actor.reviewer('c0ffee00')],
    [{ type: 'deleted_account' }, copy.actor.deletedAccount],
    [{ type: 'unknown_email' }, copy.actor.unknownEmail],
    [{ type: 'anonymous' }, copy.actor.anonymous],
    [{ type: 'api_token', name: 'CI deploy' }, copy.actor.apiToken('CI deploy')],
    [{ type: 'api_token', name: null }, copy.actor.deletedToken],
    [{ type: 'system' }, copy.actor.system],
  ] as [AuditLogRow['actor'], string][])('names the actor %j', async (actor, text) => {
    await open(TEST_USER, () => pageOf([row({ actor })]));
    const table = await screen.findByRole('table');
    expect(await within(table).findByText(text)).toBeVisible();
  });

  it('asks for the newest page of 10 with no filter', async () => {
    const { api } = await open(TEST_USER);
    await screen.findByRole('table');
    expect(lastParams(api)).toEqual({ page: 1, pageSize: 10 });
  });

  it('filters by action and sends it', async () => {
    const { api } = await open(TEST_USER);
    await screen.findByRole('table');
    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: copy.filters.action }),
      copy.actions['auth.logout'] ?? '',
    );
    await waitFor(() => expect(lastParams(api)).toMatchObject({ action: 'auth.logout' }));
  });

  it('filters by a time range sent as ISO', async () => {
    const { api } = await open(TEST_USER);
    await screen.findByRole('table');
    await userEvent.type(screen.getByLabelText(copy.filters.from), '2026-12-01T08:30');
    await waitFor(() =>
      expect(lastParams(api)).toMatchObject({ from: new Date('2026-12-01T08:30').toISOString() }),
    );
    await userEvent.type(screen.getByLabelText(copy.filters.to), '2026-12-02T17:00');
    await waitFor(() =>
      expect(lastParams(api)).toMatchObject({ to: new Date('2026-12-02T17:00').toISOString() }),
    );
  });

  it('filters reviewer activity with the switch', async () => {
    const { api } = await open(TEST_USER);
    await screen.findByRole('table');
    await userEvent.click(screen.getByRole('switch', { name: copy.filters.reviewerOnly }));
    await waitFor(() => expect(lastParams(api)).toMatchObject({ reviewerOnly: true }));
  });

  it('filters by actor type and by one reviewer session, and refuses a malformed id', async () => {
    const { api } = await open(TEST_USER);
    await screen.findByRole('table');
    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: copy.filters.actorType }),
      copy.actorTypes.api_token,
    );
    await waitFor(() => expect(lastParams(api)).toMatchObject({ actorType: 'api_token' }));
    const input = screen.getByRole('textbox', { name: copy.filters.reviewerSession });
    await userEvent.type(input, 'not an id{Enter}');
    expect(screen.getByText(copy.filters.reviewerSessionInvalid)).toBeVisible();
    expect(lastParams(api)).not.toHaveProperty('reviewerSessionId');
    await userEvent.clear(input);
    await userEvent.type(input, 'c0ffee00-1111{Enter}');
    await waitFor(() =>
      expect(lastParams(api)).toMatchObject({ reviewerSessionId: 'c0ffee00-1111' }),
    );
  });

  it('keeps the actor type and the session from the URL, and drops an unknown actor type', async () => {
    const { api } = await open(
      TEST_USER,
      undefined,
      `${APP_ROUTES.AUDIT_LOGS}?actor=robot&session=c0ffee00-1111`,
    );
    await screen.findByRole('table');
    expect(lastParams(api)).toEqual({
      page: 1,
      pageSize: 10,
      reviewerSessionId: 'c0ffee00-1111',
    });
  });

  it('filters by origin and method with selects', async () => {
    const { api } = await open(TEST_USER);
    await screen.findByRole('table');
    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: copy.filters.origin }),
      copy.origins.web ?? '',
    );
    await waitFor(() => expect(lastParams(api)).toMatchObject({ origin: 'web' }));
    await userEvent.selectOptions(
      screen.getByRole('combobox', { name: copy.filters.method }),
      copy.methods.password_totp ?? '',
    );
    await waitFor(() =>
      expect(lastParams(api)).toMatchObject({ origin: 'web', authMethod: 'password_totp' }),
    );
  });

  it('filters failures with the toggle and goes back to page 1', async () => {
    const { api } = await open(
      TEST_USER,
      () => pageOf([row()], 45),
      `${APP_ROUTES.AUDIT_LOGS}?page=2`,
    );
    await screen.findByRole('table');
    await userEvent.click(screen.getByRole('switch', { name: copy.filters.failuresOnly }));
    await waitFor(() =>
      expect(lastParams(api)).toEqual({ page: 1, pageSize: 10, failuresOnly: true }),
    );
  });

  it('sends the exact request id and IP hash once typed and confirmed', async () => {
    const { api } = await open(TEST_USER);
    await screen.findByRole('table');
    const ipHash = 'ab12'.repeat(16);
    await userEvent.type(screen.getByLabelText(copy.filters.requestId), 'req-abc.1{Enter}');
    await waitFor(() => expect(lastParams(api)).toMatchObject({ requestId: 'req-abc.1' }));
    await userEvent.type(screen.getByLabelText(copy.filters.ipHash), ipHash);
    await userEvent.tab();
    await waitFor(() => expect(lastParams(api)).toMatchObject({ requestId: 'req-abc.1', ipHash }));
  });

  it('sends nothing and says why for a malformed IP hash', async () => {
    const { api } = await open(TEST_USER);
    await screen.findByRole('table');
    const callsBefore = api.callsTo(LIST).length;
    await userEvent.type(screen.getByLabelText(copy.filters.ipHash), 'not-a-hash{Enter}');
    expect(await screen.findByText(copy.filters.ipHashInvalid)).toBeVisible();
    expect(screen.getByLabelText(copy.filters.ipHash)).toBeInvalid();
    expect(api.callsTo(LIST)).toHaveLength(callsBefore);
  });

  it('reads the six filters from the URL and drops malformed ones', async () => {
    const ipHash = 'cd34'.repeat(16);
    const { api } = await open(
      TEST_USER,
      () => pageOf([row()]),
      `${APP_ROUTES.AUDIT_LOGS}?origin=web&method=password&failures=1&request=req-9&ip=${ipHash}&account=acc_5`,
    );
    await screen.findByRole('table');
    expect(lastParams(api)).toEqual({
      page: 1,
      pageSize: 10,
      origin: 'web',
      authMethod: 'password',
      failuresOnly: true,
      requestId: 'req-9',
      ipHash,
      accountId: 'acc_5',
    });
    expect(screen.getByLabelText(copy.filters.requestId)).toHaveValue('req-9');
    expect(screen.getByRole('switch', { name: copy.filters.failuresOnly })).toBeChecked();
  });

  it('ignores a malformed IP hash and an unknown origin in the URL', async () => {
    const { api } = await open(
      TEST_USER,
      () => pageOf([row()]),
      `${APP_ROUTES.AUDIT_LOGS}?origin=mars&ip=zz`,
    );
    await screen.findByRole('table');
    expect(lastParams(api)).toEqual({ page: 1, pageSize: 10 });
  });

  it('clears every filter at once', async () => {
    const { api } = await open(
      TEST_USER,
      () => pageOf([row()]),
      `${APP_ROUTES.AUDIT_LOGS}?origin=web&failures=1&request=req-9`,
    );
    await screen.findByRole('table');
    await userEvent.click(screen.getByRole('button', { name: copy.filters.clear }));
    await waitFor(() => expect(lastParams(api)).toEqual({ page: 1, pageSize: 10 }));
    expect(screen.getByLabelText(copy.filters.requestId)).toHaveValue('');
  });

  it('shows origin, method, browser and result columns', async () => {
    await open(TEST_USER, () =>
      pageOf([
        row({
          action: 'auth.login_succeeded',
          origin: 'web',
          authMethod: 'password_email_otp',
          browser: { name: 'Firefox', version: '131', os: 'Linux' },
        }),
        row({
          id: '2',
          action: 'auth.login_failed',
          origin: 'api',
          authMethod: 'password',
          failureReason: 'bad_password',
        }),
      ]),
    );
    const table = await screen.findByRole('table', { name: copy.tableLabel });
    expect(within(table).getByText(copy.origins.web ?? '')).toBeVisible();
    expect(within(table).getByText(copy.browser('Firefox', 'Linux'))).toBeVisible();
    expect(within(table).getByText(copy.result.success)).toBeVisible();
    expect(within(table).getByText(copy.reasons.bad_password ?? '')).toBeVisible();
  });

  it('shows the empty mark for the fields an older row does not hold', async () => {
    await open(TEST_USER, () => pageOf([row({ origin: null, targetId: null })]));
    const table = await screen.findByRole('table', { name: copy.tableLabel });
    expect(within(table).queryByText('null')).toBeNull();
    expect(within(table).getAllByText(copy.noValue)).toHaveLength(3);
  });

  it('says Failed for an older failure row without a reason', async () => {
    await open(TEST_USER, () => pageOf([row({ action: 'auth.login_failed' })]));
    const table = await screen.findByRole('table', { name: copy.tableLabel });
    expect(within(table).getByText(copy.result.failed)).toBeVisible();
  });

  it('shows an unknown origin, method and reason as stored', async () => {
    await open(TEST_USER, () =>
      pageOf([row({ origin: 'mars', authMethod: 'passkey', failureReason: 'solar_flare' })]),
    );
    const table = await screen.findByRole('table', { name: copy.tableLabel });
    expect(within(table).getByText('mars')).toBeVisible();
    expect(within(table).getByText('solar_flare')).toBeVisible();
    await userEvent.click(screen.getByRole('button', { name: /Details of the event/ }));
    const dialog = await screen.findByRole('dialog', { name: copy.detail.title });
    expect(within(dialog).getByText('passkey')).toBeVisible();
  });

  it('shows the request id, IP hash and user agent in the detail, with a copy button', async () => {
    const ipHash = 'ef56'.repeat(16);
    const writeText = vi.fn<(text: string) => Promise<void>>().mockResolvedValue();
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await open(TEST_USER, () =>
      pageOf([
        row({
          ipHash,
          userAgent: 'Mozilla/5.0 (X11; Linux) Firefox/131.0',
          browser: { name: 'Firefox', version: '131', os: 'Linux' },
        }),
      ]),
    );
    await userEvent.click(await screen.findByRole('button', { name: /Details of the event/ }));
    const dialog = await screen.findByRole('dialog', { name: copy.detail.title });
    expect(within(dialog).getByText('req-abc.1')).toBeVisible();
    expect(within(dialog).getByText(ipHash)).toBeVisible();
    expect(within(dialog).getByText(/Mozilla\/5\.0 \(X11; Linux\) Firefox\/131\.0/)).toBeVisible();
    await userEvent.click(within(dialog).getByRole('button', { name: copy.detail.copyRequestId }));
    expect(writeText).toHaveBeenCalledWith('req-abc.1');
    expect(await within(dialog).findByText(copy.detail.copied)).toBeVisible();
  });

  it('says the copy failed when the clipboard refuses', async () => {
    const writeText = vi.fn<(text: string) => Promise<void>>().mockRejectedValue(new Error('no'));
    Object.defineProperty(navigator, 'clipboard', { value: { writeText }, configurable: true });
    await open(TEST_USER);
    await userEvent.click(await screen.findByRole('button', { name: /Details of the event/ }));
    const dialog = await screen.findByRole('dialog', { name: copy.detail.title });
    await userEvent.click(within(dialog).getByRole('button', { name: copy.detail.copyRequestId }));
    expect(await within(dialog).findByText(copy.detail.copyFailed)).toBeVisible();
  });

  it('shows changes as field, before and after, with redacted as the hidden text', async () => {
    await open(TEST_USER, () =>
      pageOf([
        row({
          changes: [
            { field: 'role', before: 'editor', after: 'admin' },
            { field: 'email', before: 'redacted', after: 'redacted' },
            { field: 'scopes', before: null, after: ['content:read', 'media:read'] },
          ],
        }),
      ]),
    );
    await userEvent.click(await screen.findByRole('button', { name: /Details of the event/ }));
    const dialog = await screen.findByRole('dialog', { name: copy.detail.title });
    const table = within(dialog).getByRole('table', { name: copy.detail.changes });
    for (const header of [
      copy.detail.changeField,
      copy.detail.changeBefore,
      copy.detail.changeAfter,
    ]) {
      expect(within(table).getByRole('columnheader', { name: header })).toBeVisible();
    }
    const roleRow = within(table).getByRole('row', { name: /role editor admin/ });
    expect(roleRow).toBeVisible();
    const emailRow = within(table).getByRole('row', { name: /email/ });
    expect(within(emailRow).getAllByText(copy.detail.hidden)).toHaveLength(2);
    expect(within(table).queryByText('redacted')).toBeNull();
    expect(within(table).getByText('["content:read","media:read"]')).toBeVisible();
  });

  it('says no changes are stored for a row without any', async () => {
    await open(TEST_USER);
    await userEvent.click(await screen.findByRole('button', { name: /Details of the event/ }));
    await screen.findByRole('dialog', { name: copy.detail.title });
    expect(screen.getByText(copy.detail.noChanges)).toBeVisible();
  });

  it('renders a hostile user agent, request id and change value as text', async () => {
    const hostile = '<img src=x onerror=alert(1)>';
    await open(TEST_USER, () =>
      pageOf([
        row({
          requestId: 'req-1',
          userAgent: hostile,
          changes: [{ field: 'role', before: hostile, after: hostile }],
        }),
      ]),
    );
    await userEvent.click(await screen.findByRole('button', { name: /Details of the event/ }));
    const dialog = await screen.findByRole('dialog', { name: copy.detail.title });
    expect(within(dialog).getAllByText(/onerror=alert/).length).toBeGreaterThanOrEqual(3);
    expect(dialog.querySelector('img')).toBeNull();
  });

  it('reads the filters and page from the URL, so a reload keeps them', async () => {
    const { api } = await open(
      TEST_USER,
      () => pageOf([row()], 45),
      `${APP_ROUTES.AUDIT_LOGS}?page=2&action=auth.logout&reviewer=1`,
    );
    await screen.findByRole('table');
    expect(lastParams(api)).toEqual({
      page: 2,
      pageSize: 10,
      action: 'auth.logout',
      reviewerOnly: true,
    });
    expect(screen.getByRole('combobox', { name: copy.filters.action })).toHaveValue('auth.logout');
    expect(screen.getByRole('switch', { name: copy.filters.reviewerOnly })).toBeChecked();
  });

  it('asks for the chosen rows per page and goes back to page 1', async () => {
    const { api } = await open(
      TEST_USER,
      () => pageOf([row()], 90),
      `${APP_ROUTES.AUDIT_LOGS}?page=2`,
    );
    await screen.findByRole('table');
    await userEvent.selectOptions(
      screen.getByLabelText(EN_TEXT.common.pagination.rowsPerPage),
      '50',
    );
    await waitFor(() => expect(lastParams(api)).toEqual({ page: 1, pageSize: 50 }));
  });

  it('pages forward', async () => {
    const { api } = await open(TEST_USER, () => pageOf([row()], 45));
    await screen.findByRole('table');
    await userEvent.click(screen.getByRole('button', { name: EN_TEXT.common.pagination.next }));
    await waitFor(() => expect(lastParams(api)).toMatchObject({ page: 2 }));
  });

  it('opens the detail with the metadata as text, never as markup', async () => {
    const hostile = '<img src=x onerror=alert(1)>';
    await open(TEST_USER, () => pageOf([row({ metadata: { note: hostile } })]));
    await userEvent.click(await screen.findByRole('button', { name: /Details of the event/ }));
    const dialog = await screen.findByRole('dialog', { name: copy.detail.title });
    expect(within(dialog).getByText(/onerror=alert/)).toBeVisible();
    expect(dialog.querySelector('img')).toBeNull();
  });

  it('returns focus to the Details button when the detail closes', async () => {
    await open(TEST_USER, () => pageOf([row({})]));
    const opener = await screen.findByRole('button', { name: /Details of the event/ });
    await userEvent.click(opener);
    await screen.findByRole('dialog', { name: copy.detail.title });
    await userEvent.keyboard('{Escape}');
    await waitFor(() => expect(opener).toHaveFocus());
  });

  it('links a reviewer row to its session in the reviewer log for the owner', async () => {
    await open(TEST_USER, () =>
      pageOf([
        row({
          action: 'reviewer.request',
          metadata: { reviewerSessionId: 'rev_9', method: 'GET' },
        }),
      ]),
    );
    await userEvent.click(await screen.findByRole('button', { name: /Details of the event/ }));
    const link = await screen.findByRole('link', { name: copy.detail.openReviewerSession });
    expect(link).toHaveAttribute('href', `${APP_ROUTES.REVIEWER_SESSIONS}#session-rev_9`);
  });

  it('shows no reviewer link on a row without a reviewer session', async () => {
    await open(TEST_USER);
    await userEvent.click(await screen.findByRole('button', { name: /Details of the event/ }));
    await screen.findByRole('dialog', { name: copy.detail.title });
    expect(
      screen.queryByRole('link', { name: copy.detail.openReviewerSession }),
    ).not.toBeInTheDocument();
  });

  it('shows the empty state, and a filtered one with a hint to clear', async () => {
    await open(TEST_USER, () => pageOf([]));
    expect(await screen.findByText(copy.empty)).toBeVisible();
  });

  it('says no event matches while a filter is set', async () => {
    await open(TEST_USER, () => pageOf([]), `${APP_ROUTES.AUDIT_LOGS}?reviewer=1`);
    expect(await screen.findByText(copy.emptyFiltered)).toBeVisible();
    expect(screen.getByRole('button', { name: copy.filters.clear })).toBeVisible();
  });

  it('shows a loading skeleton before the rows arrive', async () => {
    await open(TEST_USER, () => new Promise(() => undefined));
    expect(await screen.findByText(copy.loading)).toBeInTheDocument();
  });

  it('shows a retryable error when the list fails', async () => {
    await open(TEST_USER, () => ({ status: 500, data: {} }));
    expect(await screen.findByText(copy.loadFailed)).toBeVisible();
    expect(screen.getByRole('button', { name: EN_TEXT.common.retry })).toBeVisible();
  });

  it('gives the owner the System settings menu item', async () => {
    await open(TEST_USER);
    await screen.findByRole('table');
    expect(screen.getAllByRole('link', { name: EN_TEXT.access.nav.auditLogs })[0]).toHaveAttribute(
      'href',
      APP_ROUTES.AUDIT_LOGS,
    );
  });

  it('shows another account no menu item, the not-allowed state and sends no request', async () => {
    const { api } = await open(admin);
    expect(await screen.findByText(copy.forbidden)).toBeVisible();
    expect(
      screen.queryByRole('link', { name: EN_TEXT.access.nav.auditLogs }),
    ).not.toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(api.callsTo(LIST)).toHaveLength(0);
  });

  it('disables Clean audit logs while the log is empty', async () => {
    await open(TEST_USER);
    expect(await screen.findByRole('button', { name: copy.purge.button })).toBeDisabled();
  });

  it('enables Clean audit logs when the log holds events', async () => {
    await open(TEST_USER, () => ({
      status: 200,
      data: {
        data: [row()],
        meta: { page: 1, pageSize: 20, total: 1, oldestAt: '2026-12-01T08:30:00.000Z' },
      },
    }));
    const button = await screen.findByRole('button', { name: copy.purge.button });
    await waitFor(() => expect(button).toBeEnabled());
  });

  it('shows another account no Clean audit logs button', async () => {
    await open(admin);
    await screen.findByText(copy.forbidden);
    expect(screen.queryByRole('button', { name: copy.purge.button })).toBeNull();
  });
});
