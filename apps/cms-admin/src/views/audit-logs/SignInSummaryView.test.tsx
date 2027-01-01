import { API_ENDPOINTS } from '@config/Api.endpoints';
import { APP_ROUTES } from '@config/App.routes';
import { EN_TEXT } from '@config/locales/en';
import type { SignInSummaryEntry, SignInSummaryPage } from '@features/audit-logs/AuditLogs.api';
import type { FakeHandler } from '@test/FakeApi.fixture';
import { createTestServices, renderApp, TEST_USER } from '@test/RenderApp.fixture';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const { REFRESH, ME } = API_ENDPOINTS.AUTH;
const LIST = `GET ${API_ENDPOINTS.AUDIT_LOGS.LIST}`;
const SIGN_INS = `GET ${API_ENDPOINTS.AUDIT_LOGS.SIGN_INS}`;
const copy = EN_TEXT.auditLogs;
const SIGN_INS_ROUTE = `${APP_ROUTES.AUDIT_LOGS}?view=sign-ins`;

function entry(overrides: Partial<SignInSummaryEntry> = {}): SignInSummaryEntry {
  return {
    actor: { type: 'account', displayName: 'Mai Tran', roleName: 'Owner' },
    accountId: 'doc_mai',
    successCount: 4,
    failureCount: 3,
    failuresByReason: { bad_password: 2, bad_code: 1 },
    methods: ['password', 'password_totp'],
    lastSucceededAt: '2026-12-01T08:30:00.000Z',
    lastFailedAt: '2026-12-02T09:00:00.000Z',
    lastOrigin: 'admin',
    ...overrides,
  };
}

const summaryOf = (entries: SignInSummaryEntry[]): { status: number; data: SignInSummaryPage } => ({
  status: 200,
  data: { data: entries, meta: { page: 1, pageSize: 20, total: entries.length } },
});

async function open(summary: FakeHandler, route: string = SIGN_INS_ROUTE) {
  const { api, services } = createTestServices({
    [`POST ${REFRESH}`]: () => ({ status: 200, data: { accessToken: 't1' } }),
    [`GET ${ME}`]: () => ({ status: 200, data: TEST_USER }),
    [LIST]: () => ({
      status: 200,
      data: { data: [], meta: { page: 1, pageSize: 20, total: 0, oldestAt: null } },
    }),
    [SIGN_INS]: summary,
  });
  await services.session.restore();
  renderApp(services, route);
  return { api };
}

describe('SignInSummaryView', () => {
  it('shows counts, reasons, methods, last times and origin per account', async () => {
    await open(() => summaryOf([entry()]));
    const table = await screen.findByRole('table', { name: copy.signIns.tableLabel });
    const cells = within(table).getAllByRole('cell');
    const text = cells.map((cell) => cell.textContent).join('|');
    expect(text).toContain('4');
    expect(text).toContain('Wrong password: 2, Wrong code: 1');
    expect(text).toContain('Password, Password and authenticator code');
    expect(text).toContain('Admin');
  });

  it('opens the log of an account with the range, and its failures with Failures only', async () => {
    await open(() => summaryOf([entry()]), `${SIGN_INS_ROUTE}&from=2026-12-01T00:00`);
    const account = await screen.findByRole('link', {
      name: copy.signIns.openLog('Mai Tran (Owner)'),
    });
    expect(account).toHaveAttribute(
      'href',
      `${APP_ROUTES.AUDIT_LOGS}?from=2026-12-01T00%3A00&account=doc_mai`,
    );
    const failures = screen.getByRole('link', {
      name: copy.signIns.openFailures('Mai Tran (Owner)'),
    });
    expect(failures).toHaveAttribute(
      'href',
      `${APP_ROUTES.AUDIT_LOGS}?from=2026-12-01T00%3A00&failures=1&account=doc_mai`,
    );
  });

  it('shows no link for an entry without an account id', async () => {
    await open(() =>
      summaryOf([
        entry({
          actor: { type: 'unknown_email', emailHashPrefix: 'ab12cd34' },
          accountId: null,
          successCount: 0,
          failureCount: 1,
          failuresByReason: { unknown_account: 1 },
        }),
        entry({ actor: { type: 'deleted_account' }, accountId: null }),
      ]),
    );
    await screen.findByRole('table', { name: copy.signIns.tableLabel });
    expect(screen.getByText('Unknown email (ab12cd34)')).toBeInTheDocument();
    expect(screen.getByText('Deleted account')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Open the/ })).not.toBeInTheDocument();
  });

  it('shows the empty mark for a missing success, method and origin', async () => {
    await open(() =>
      summaryOf([
        entry({
          failuresByReason: {},
          failureCount: 0,
          methods: [],
          lastSucceededAt: null,
          lastFailedAt: null,
          lastOrigin: null,
        }),
      ]),
    );
    const table = await screen.findByRole('table', { name: copy.signIns.tableLabel });
    expect(within(table).getAllByText(copy.noValue).length).toBeGreaterThanOrEqual(5);
    expect(within(table).queryByRole('link', { name: /failed sign-ins/ })).not.toBeInTheDocument();
  });

  it('sends the page and the time range from the URL', async () => {
    const { api } = await open(
      () => summaryOf([entry()]),
      `${SIGN_INS_ROUTE}&from=2026-12-01T00:00&action=auth.logout`,
    );
    await screen.findByRole('table', { name: copy.signIns.tableLabel });
    expect(api.callsTo(SIGN_INS).at(-1)?.params).toEqual({
      page: 1,
      pageSize: 10,
      from: new Date('2026-12-01T00:00').toISOString(),
    });
  });

  it('switches between the events and the sign-ins view', async () => {
    const user = userEvent.setup();
    await open(() => summaryOf([entry()]), APP_ROUTES.AUDIT_LOGS);
    await user.click(await screen.findByRole('button', { name: copy.views.signIns }));
    expect(await screen.findByRole('table', { name: copy.signIns.tableLabel })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: copy.views.log }));
    expect(screen.queryByRole('table', { name: copy.signIns.tableLabel })).not.toBeInTheDocument();
  });

  it('shows the empty state, with a hint for a range', async () => {
    await open(() => summaryOf([]));
    expect(await screen.findByText(copy.signIns.empty)).toBeInTheDocument();
  });

  it('shows the range empty state when a range is set', async () => {
    await open(() => summaryOf([]), `${SIGN_INS_ROUTE}&from=2026-12-01T00:00`);
    expect(await screen.findByText(copy.signIns.emptyRange)).toBeInTheDocument();
  });

  it('shows a retryable error when the summary fails', async () => {
    await open(() => ({ status: 500, data: {} }));
    expect(await screen.findByText(copy.signIns.loadFailed)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /retry|try again/i })).toBeInTheDocument();
  });

  it('shows a loading skeleton before the entries arrive', async () => {
    await open(() => new Promise(() => undefined));
    expect(await screen.findByText(copy.signIns.loading)).toBeInTheDocument();
  });
});
