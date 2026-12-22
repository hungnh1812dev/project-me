import { APP_ROUTES } from '@config/App.routes';
import { EN_TEXT } from '@config/locales/en';
import type { Account } from '@features/access/api/Access.api';
import {
  account,
  ACCOUNTS,
  accountsBody,
  adminUser,
  copy,
  linh,
  open,
} from '@test/AccountsPage.fixture';
import type { FakeHandler } from '@test/FakeApi.fixture';
import { findToast, TEST_USER, toastToneOf } from '@test/RenderApp.fixture';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

describe('AccountsPage enable, resend and paging', () => {
  const disabledLinh = account({ ...linh, status: 'disabled' });
  const invitedMai = account({
    id: 'acc_mai',
    email: 'mai@domain.localhost',
    displayName: 'Mai Tran',
    status: 'invited',
  });
  const list =
    (accountRows: Account[]): FakeHandler =>
    () => ({
      status: 200,
      data: accountsBody(accountRows),
    });
  const enableName = copy.accounts.enableLabel('Linh Pham');
  const resendName = copy.accounts.resendLabel('Mai Tran');

  it('shows Enable only on disabled rows and Resend only on invited rows', async () => {
    await open(APP_ROUTES.ACCOUNTS, TEST_USER, {
      [`GET ${ACCOUNTS.LIST}`]: list([disabledLinh, invitedMai]),
    });
    expect(await screen.findByRole('button', { name: enableName })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: resendName })).toBeInTheDocument();
    expect(
      screen.queryByRole('button', {
        name: copy.accounts.enableLabel('Mai Tran'),
      }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', {
        name: copy.accounts.resendLabel('Linh Pham'),
      }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', {
        name: copy.accounts.disableLabel('Mai Tran'),
      }),
    ).toBeInTheDocument();
  });

  it('hides both actions for rows the caller cannot manage', async () => {
    await open(APP_ROUTES.ACCOUNTS, TEST_USER, {
      [`GET ${ACCOUNTS.LIST}`]: list([
        { ...disabledLinh, manageable: false },
        { ...invitedMai, manageable: false },
      ]),
    });
    expect(await screen.findByText('Linh Pham')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: enableName })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: resendName })).not.toBeInTheDocument();
  });

  it('hides both actions when the role holds neither permission', async () => {
    await open(APP_ROUTES.ACCOUNTS, adminUser, {
      [`GET ${ACCOUNTS.LIST}`]: list([disabledLinh, invitedMai]),
    });
    expect(await screen.findByText('Linh Pham')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: enableName })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: resendName })).not.toBeInTheDocument();
  });

  it('enables an account without a confirmation and refreshes the list', async () => {
    let enabled = false;
    const { api } = await open(APP_ROUTES.ACCOUNTS, TEST_USER, {
      [`GET ${ACCOUNTS.LIST}`]: () => ({
        status: 200,
        data: accountsBody([enabled ? linh : disabledLinh]),
      }),
      [`POST ${ACCOUNTS.ENABLE('acc_linh')}`]: () => {
        enabled = true;
        return { status: 204 };
      },
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: enableName }));
    expect(await findToast(copy.accounts.enabled('Linh Pham'))).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(api.callsTo(`POST ${ACCOUNTS.ENABLE('acc_linh')}`)).toHaveLength(1);
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: enableName })).not.toBeInTheDocument(),
    );
  });

  it('explains an enable that lost a race', async () => {
    await open(APP_ROUTES.ACCOUNTS, TEST_USER, {
      [`GET ${ACCOUNTS.LIST}`]: list([disabledLinh]),
      [`POST ${ACCOUNTS.ENABLE('acc_linh')}`]: () => ({
        status: 409,
        data: { errorCode: 'ACCOUNT_NOT_DISABLED', message: 'x' },
      }),
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: enableName }));
    expect(await findToast(copy.accounts.alreadyEnabled)).toBeInTheDocument();
  });

  it('shows a rank error from the server when enabling', async () => {
    await open(APP_ROUTES.ACCOUNTS, TEST_USER, {
      [`GET ${ACCOUNTS.LIST}`]: list([disabledLinh]),
      [`POST ${ACCOUNTS.ENABLE('acc_linh')}`]: () => ({
        status: 403,
        data: { errorCode: 'ACCESS_RANK_FORBIDDEN', message: 'no' },
      }),
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: enableName }));
    await findToast(copy.errors.rankForbidden);
    expect(toastToneOf(copy.errors.rankForbidden)).toBe('error');
  });

  it('resends an invite and says it was sent', async () => {
    const { api } = await open(APP_ROUTES.ACCOUNTS, TEST_USER, {
      [`GET ${ACCOUNTS.LIST}`]: list([invitedMai]),
      [`POST ${ACCOUNTS.RESEND_INVITE('acc_mai')}`]: () => ({
        status: 200,
        data: { invitationSent: true },
      }),
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: resendName }));
    await findToast(copy.accounts.resent);
    expect(toastToneOf(copy.accounts.resent)).toBe('success');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(api.callsTo(`POST ${ACCOUNTS.RESEND_INVITE('acc_mai')}`)).toHaveLength(1);
  });

  it('says the mail failed when invitationSent is false', async () => {
    await open(APP_ROUTES.ACCOUNTS, TEST_USER, {
      [`GET ${ACCOUNTS.LIST}`]: list([invitedMai]),
      [`POST ${ACCOUNTS.RESEND_INVITE('acc_mai')}`]: () => ({
        status: 200,
        data: { invitationSent: false },
      }),
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: resendName }));
    expect(await findToast(copy.accounts.resentNoEmail)).toBeInTheDocument();
  });

  it('shows a wait message from Retry-After when resend is throttled', async () => {
    await open(APP_ROUTES.ACCOUNTS, TEST_USER, {
      [`GET ${ACCOUNTS.LIST}`]: list([invitedMai]),
      [`POST ${ACCOUNTS.RESEND_INVITE('acc_mai')}`]: () => ({
        status: 429,
        headers: { 'retry-after': '90' },
      }),
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: resendName }));
    expect(
      await screen.findByText(EN_TEXT.password.errors.rateLimitedMinutes(2)),
    ).toBeInTheDocument();
  });

  it('pages through accounts and shows the range', async () => {
    const second = account({
      id: 'acc_two',
      displayName: 'Second Person',
      email: 'two@domain.localhost',
    });
    const { api } = await open(APP_ROUTES.ACCOUNTS, TEST_USER, {
      [`GET ${ACCOUNTS.LIST}`]: (config) => {
        const page = Number((config.params as { page: number }).page);
        return {
          status: 200,
          data: accountsBody([page === 1 ? linh : second], page, 21),
        };
      },
    });
    const user = userEvent.setup();
    expect(await screen.findByText('Linh Pham')).toBeInTheDocument();
    expect(screen.getByText(EN_TEXT.common.pagination.range(1, 1, 21))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: EN_TEXT.common.pagination.previous })).toBeDisabled();
    await user.click(screen.getByRole('button', { name: EN_TEXT.common.pagination.next }));
    expect(await screen.findByText('Second Person')).toBeInTheDocument();
    expect(screen.getByText(EN_TEXT.common.pagination.range(21, 21, 21))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: EN_TEXT.common.pagination.next })).toBeDisabled();
    expect(api.callsTo(`GET ${ACCOUNTS.LIST}`).at(-1)?.params).toMatchObject({
      page: 2,
    });
    await user.click(screen.getByRole('button', { name: EN_TEXT.common.pagination.previous }));
    expect(await screen.findByText('Linh Pham')).toBeInTheDocument();
  });

  it('keeps the page after an action and steps back when the last row goes away', async () => {
    const second = account({
      id: 'acc_two',
      displayName: 'Second Person',
      email: 'two@domain.localhost',
    });
    let gone = false;
    await open(APP_ROUTES.ACCOUNTS, TEST_USER, {
      [`GET ${ACCOUNTS.LIST}`]: (config) => {
        const page = Number((config.params as { page: number }).page);
        if (page === 1) return { status: 200, data: accountsBody([linh], 1, gone ? 1 : 21) };
        return {
          status: 200,
          data: accountsBody(gone ? [] : [second], page, gone ? 1 : 21),
        };
      },
      [`POST ${ACCOUNTS.DISABLE('acc_two')}`]: () => {
        gone = true;
        return { status: 204 };
      },
    });
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', {
        name: EN_TEXT.common.pagination.next,
      }),
    );
    await screen.findByText('Second Person');
    await user.click(
      screen.getByRole('button', {
        name: copy.accounts.disableLabel('Second Person'),
      }),
    );
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: copy.disable.submit('Second Person'),
      }),
    );
    expect(await screen.findByText('Linh Pham')).toBeInTheDocument();
    expect(screen.queryByText(copy.accounts.empty)).not.toBeInTheDocument();
  });

  it('shows rows per page, asks for the chosen size and goes back to page 1', async () => {
    const { api } = await open(APP_ROUTES.ACCOUNTS, TEST_USER, {
      [`GET ${ACCOUNTS.LIST}`]: (config) => {
        const { page, pageSize } = config.params as { page: number; pageSize: number };
        return {
          status: 200,
          data: { data: [linh], meta: { page, pageSize, total: 75 } },
        };
      },
    });
    const user = userEvent.setup();
    expect(await screen.findByText('Linh Pham')).toBeInTheDocument();
    expect(screen.getByLabelText(EN_TEXT.common.pagination.rowsPerPage)).toHaveValue('20');
    await user.click(screen.getByRole('button', { name: EN_TEXT.common.pagination.next }));
    await waitFor(() =>
      expect(api.callsTo(`GET ${ACCOUNTS.LIST}`).at(-1)?.params).toMatchObject({
        page: 2,
        pageSize: 20,
      }),
    );
    await user.selectOptions(screen.getByLabelText(EN_TEXT.common.pagination.rowsPerPage), '50');
    await waitFor(() =>
      expect(api.callsTo(`GET ${ACCOUNTS.LIST}`).at(-1)?.params).toMatchObject({
        page: 1,
        pageSize: 50,
      }),
    );
  });
});
