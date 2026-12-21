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
    ip: '203.0.113.7',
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
  it('shows a row with its action label, actor, subject, target and IP', async () => {
    await open(TEST_USER);
    const table = await screen.findByRole('table', { name: copy.tableLabel });
    expect(within(table).getByText(copy.actions['role.created'] ?? '')).toBeVisible();
    expect(within(table).getByText('Mai Tran (Owner)')).toBeVisible();
    expect(within(table).getByText('roles')).toBeVisible();
    expect(within(table).getByText('role_editor')).toBeVisible();
    expect(within(table).getByText('203.0.113.7')).toBeVisible();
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
    [{ type: 'deleted_account' }, copy.actor.deletedAccount],
    [{ type: 'unknown_email' }, copy.actor.unknownEmail],
    [{ type: 'anonymous' }, copy.actor.anonymous],
    [{ type: 'api_token', name: 'CI deploy' }, copy.actor.apiToken('CI deploy')],
    [{ type: 'api_token', name: null }, copy.actor.deletedToken],
    [{ type: 'system' }, copy.actor.system],
  ] as [AuditLogRow['actor'], string][])('names the actor %j', async (actor, text) => {
    await open(TEST_USER, () => pageOf([row({ actor })]));
    expect(await screen.findByText(text)).toBeVisible();
  });

  it('asks for the newest page of 20 with no filter', async () => {
    const { api } = await open(TEST_USER);
    await screen.findByRole('table');
    expect(lastParams(api)).toEqual({ page: 1, pageSize: 20 });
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

  it('reads the filters and page from the URL, so a reload keeps them', async () => {
    const { api } = await open(
      TEST_USER,
      () => pageOf([row()], 45),
      `${APP_ROUTES.AUDIT_LOGS}?page=2&action=auth.logout&reviewer=1`,
    );
    await screen.findByRole('table');
    expect(lastParams(api)).toEqual({
      page: 2,
      pageSize: 20,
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
