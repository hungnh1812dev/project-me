import { API_ENDPOINTS } from '@config/Api.endpoints';
import { APP_ROUTES } from '@config/App.routes';
import { EN_TEXT } from '@config/locales/en';
import type { AuditLogsPage } from '@features/audit-logs/AuditLogs.api';
import type { CurrentUser } from '@features/auth/session/store/Auth.slice';
import type { FakeHandler } from '@test/FakeApi.fixture';
import { createTestServices, renderApp, TEST_USER } from '@test/RenderApp.fixture';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const { REFRESH, ME } = API_ENDPOINTS.AUTH;
const { LIST, PURGE } = API_ENDPOINTS.AUDIT_LOGS;
const LIST_CALL = `GET ${LIST}`;
const PURGE_CALL = `POST ${PURGE}`;
const copy = EN_TEXT.auditLogs;
const PASSWORD = 'correct horse battery staple';
const OLDEST_AT = '2026-12-01T08:30:45.000Z';
const NOW = new Date('2026-12-16T10:20:35.000Z');
const RANGE_TOTAL = 42;
const totpOwner: CurrentUser = { ...TEST_USER, twoFactorEnabled: true, twoFactorMethod: 'totp' };

/** The local `YYYY-MM-DDTHH:mm` a `datetime-local` input holds for an instant. */
function localMinute(instant: Date): string {
  const pad = (value: number) => String(value).padStart(2, '0');
  return `${instant.getFullYear()}-${pad(instant.getMonth() + 1)}-${pad(instant.getDate())}T${pad(instant.getHours())}:${pad(instant.getMinutes())}`;
}

const listAnswer = (
  oldestAt: string | null,
  total: number,
): { status: number; data: AuditLogsPage } => ({
  status: 200,
  data: { data: [], meta: { page: 1, pageSize: 20, total, oldestAt } },
});

const defaultList: FakeHandler = ({ params }) =>
  listAnswer(OLDEST_AT, (params as { pageSize?: number }).pageSize === 1 ? RANGE_TOTAL : 0);

async function openDialog(
  user: CurrentUser = totpOwner,
  handlers: Record<string, FakeHandler> = {},
  list: FakeHandler = defaultList,
) {
  const { api, services } = createTestServices({
    [`POST ${REFRESH}`]: () => ({ status: 200, data: { accessToken: 't1' } }),
    [`GET ${ME}`]: () => ({ status: 200, data: user }),
    [LIST_CALL]: list,
    ...handlers,
  });
  await services.session.restore();
  renderApp(services, APP_ROUTES.AUDIT_LOGS);
  const button = await screen.findByRole('button', { name: copy.purge.button });
  await waitFor(() => expect(button).toBeEnabled());
  await userEvent.click(button);
  const dialog = await screen.findByRole('dialog', { name: copy.purge.title });
  return { api, dialog, button };
}

async function fillAndSubmit(dialog: HTMLElement, code: string) {
  await userEvent.type(within(dialog).getByLabelText(/^Authenticator code/), code);
  await userEvent.type(within(dialog).getByLabelText(/^Current password/), `${PASSWORD}{Enter}`);
}

describe('PurgeAuditLogsDialog', () => {
  beforeEach(() => vi.useFakeTimers({ toFake: ['Date'], now: NOW }));
  afterEach(() => vi.useRealTimers());

  it('defaults the range to the oldest event and the current minute', async () => {
    const { dialog } = await openDialog();
    expect(within(dialog).getByLabelText(copy.purge.from)).toHaveValue(
      localMinute(new Date(OLDEST_AT)),
    );
    expect(within(dialog).getByLabelText(copy.purge.to)).toHaveValue(localMinute(NOW));
  });

  it('shows how many events the range holds and counts again when the range changes', async () => {
    const { api, dialog } = await openDialog();
    expect(await within(dialog).findByText(copy.purge.count(RANGE_TOTAL))).toBeVisible();
    expect(
      within(dialog).getByRole('button', { name: copy.purge.submit(RANGE_TOTAL) }),
    ).toBeVisible();
    const before = api.callsTo(LIST_CALL).length;
    const from = within(dialog).getByLabelText(copy.purge.from);
    await userEvent.clear(from);
    await userEvent.type(from, '2026-12-05T00:00');
    await waitFor(() => expect(api.callsTo(LIST_CALL).length).toBeGreaterThan(before));
    const lastParams = api.callsTo(LIST_CALL).at(-1)?.params as Record<string, unknown>;
    expect(lastParams).toMatchObject({
      pageSize: 1,
      from: new Date('2026-12-05T00:00').toISOString(),
    });
  });

  it('marks the code field when the code is wrong and deletes nothing', async () => {
    const { dialog } = await openDialog(totpOwner, {
      [PURGE_CALL]: () => ({ status: 403, data: { errorCode: 'AUTH_INVALID_2FA_CODE' } }),
    });
    await fillAndSubmit(dialog, '123456');
    expect(await within(dialog).findByText(EN_TEXT.security.errors.invalidCode)).toBeVisible();
    expect(screen.getByRole('dialog', { name: copy.purge.title })).toBeVisible();
  });

  it('marks the password field when the password is wrong', async () => {
    const { dialog } = await openDialog(totpOwner, {
      [PURGE_CALL]: () => ({ status: 403, data: { errorCode: 'AUTH_INVALID_CREDENTIALS' } }),
    });
    await fillAndSubmit(dialog, '123456');
    expect(await within(dialog).findByText(EN_TEXT.security.errors.wrongPassword)).toBeVisible();
  });

  it('names the range field a 400 refuses and keeps the dialog open', async () => {
    const { dialog } = await openDialog(totpOwner, {
      [PURGE_CALL]: () => ({
        status: 400,
        data: {
          errorCode: 'ACCESS_INVALID_REQUEST',
          details: { issues: [{ path: ['to'], message: 'in the future' }] },
        },
      }),
    });
    await fillAndSubmit(dialog, '123456');
    expect(await within(dialog).findByText(copy.purge.rangeInvalid.to)).toBeVisible();
    expect(screen.getByRole('dialog', { name: copy.purge.title })).toBeVisible();
  });

  it('sends the ISO range with the password and code, closes, toasts the count and refreshes', async () => {
    const { api, dialog } = await openDialog(totpOwner, {
      [PURGE_CALL]: () => ({ status: 200, data: { deletedCount: RANGE_TOTAL } }),
    });
    await within(dialog).findByText(copy.purge.count(RANGE_TOTAL));
    const listCalls = api.callsTo(LIST_CALL).length;
    await fillAndSubmit(dialog, '123456');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(JSON.parse(String(api.callsTo(PURGE_CALL)[0]?.data))).toEqual({
      from: new Date(localMinute(new Date(OLDEST_AT))).toISOString(),
      to: new Date(localMinute(NOW)).toISOString(),
      password: PASSWORD,
      code: '123456',
    });
    expect(await screen.findByText(copy.purge.done(RANGE_TOTAL))).toBeVisible();
    await waitFor(() => expect(api.callsTo(LIST_CALL).length).toBeGreaterThan(listCalls));
  });

  it('clears the password and code when the dialog is closed and opened again', async () => {
    const { dialog, button } = await openDialog();
    await userEvent.type(within(dialog).getByLabelText(/^Authenticator code/), '123456');
    await userEvent.type(within(dialog).getByLabelText(/^Current password/), PASSWORD);
    await userEvent.click(within(dialog).getByRole('button', { name: copy.purge.cancel }));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    await userEvent.click(button);
    const again = await screen.findByRole('dialog', { name: copy.purge.title });
    expect(within(again).getByLabelText(/^Authenticator code/)).toHaveValue('');
    expect(within(again).getByLabelText(/^Current password/)).toHaveValue('');
  });

  it('points to the security settings when 2FA is off', async () => {
    const { dialog } = await openDialog(TEST_USER);
    expect(within(dialog).getByText(copy.purge.twoFactorOff)).toBeVisible();
    expect(within(dialog).queryByLabelText(/^Current password/)).toBeNull();
  });
});
