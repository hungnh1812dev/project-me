import { APP_ROUTES } from '@config/App.routes';
import {
  ACCOUNTS,
  accountsBody,
  adminUser,
  copy,
  editorRole,
  linh,
  open,
  ROLES,
} from '@test/AccountsPage.fixture';
import type { FakeHandler } from '@test/FakeApi.fixture';
import {
  createTestServices,
  findToast,
  renderApp,
  reviewerPassHandlers,
  startReviewerSession,
  TEST_USER,
} from '@test/RenderApp.fixture';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

describe('AccountsPage', () => {
  const listHandler: FakeHandler = () => ({
    status: 200,
    data: accountsBody([linh]),
  });

  it('lists accounts for the owner with invite and disable actions', async () => {
    await open(APP_ROUTES.ACCOUNTS, TEST_USER, {
      [`GET ${ACCOUNTS.LIST}`]: listHandler,
    });
    expect(await screen.findByText('Linh Pham')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: copy.accounts.invite })).toBeVisible();
    expect(
      screen.getByRole('button', {
        name: copy.accounts.disableLabel('Linh Pham'),
      }),
    ).toBeVisible();
  });

  it('shows an empty state that points to the first action', async () => {
    await open(APP_ROUTES.ACCOUNTS, TEST_USER, {
      [`GET ${ACCOUNTS.LIST}`]: () => ({ status: 200, data: accountsBody([]) }),
    });
    expect(await screen.findByText(copy.accounts.empty)).toBeInTheDocument();
    expect(screen.getByText(copy.accounts.emptyHint)).toBeInTheDocument();
  });

  it('shows an error with a retry that reloads', async () => {
    let calls = 0;
    await open(APP_ROUTES.ACCOUNTS, TEST_USER, {
      [`GET ${ACCOUNTS.LIST}`]: () => {
        calls += 1;
        return calls === 1 ? { status: 500 } : { status: 200, data: accountsBody([linh]) };
      },
    });
    const user = userEvent.setup();
    expect(await screen.findByText(copy.accounts.loadFailed)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: copy.errors.retry }));
    expect(await screen.findByText('Linh Pham')).toBeInTheDocument();
  });

  it('hides invite and disable when the role cannot create or update accounts', async () => {
    await open(APP_ROUTES.ACCOUNTS, adminUser, {
      [`GET ${ACCOUNTS.LIST}`]: listHandler,
    });
    expect(await screen.findByText('Linh Pham')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: copy.accounts.invite })).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', {
        name: copy.accounts.disableLabel('Linh Pham'),
      }),
    ).not.toBeInTheDocument();
  });

  it('shows no disable action for accounts the caller cannot manage', async () => {
    await open(APP_ROUTES.ACCOUNTS, TEST_USER, {
      [`GET ${ACCOUNTS.LIST}`]: () => ({
        status: 200,
        data: accountsBody([{ ...linh, manageable: false }]),
      }),
    });
    expect(await screen.findByText('Linh Pham')).toBeInTheDocument();
    expect(
      screen.queryByRole('button', {
        name: copy.accounts.disableLabel('Linh Pham'),
      }),
    ).not.toBeInTheDocument();
  });

  it('shows a calm message when the server answers 403', async () => {
    await open(APP_ROUTES.ACCOUNTS, adminUser, {
      [`GET ${ACCOUNTS.LIST}`]: () => ({ status: 403 }),
    });
    expect(await screen.findByText(copy.accounts.forbidden)).toBeInTheDocument();
  });

  it('invites an account: validates, offers only assignable roles, then confirms', async () => {
    const { api } = await open(APP_ROUTES.ACCOUNTS, TEST_USER, {
      [`GET ${ACCOUNTS.LIST}`]: listHandler,
      [`POST ${ACCOUNTS.LIST}`]: () => ({
        status: 201,
        data: { ...linh, id: 'acc_new', invitationSent: true },
      }),
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: copy.accounts.invite }));
    const dialog = await screen.findByRole('dialog', {
      name: copy.invite.title,
    });

    await user.click(within(dialog).getByRole('button', { name: copy.invite.submit }));
    expect(
      await within(dialog).findByText(copy.invite.validation.emailRequired),
    ).toBeInTheDocument();
    expect(api.callsTo(`POST ${ACCOUNTS.LIST}`)).toHaveLength(0);

    const roleSelect = within(dialog).getByLabelText(new RegExp(copy.invite.roleLabel));
    const optionNames = within(roleSelect)
      .getAllByRole('option')
      .map((option) => option.textContent);
    expect(optionNames).toEqual([copy.invite.rolePlaceholder, 'Admin', 'Editor']);

    await user.type(
      within(dialog).getByLabelText(new RegExp(copy.invite.emailLabel)),
      'new@domain.localhost',
    );
    await user.type(
      within(dialog).getByLabelText(new RegExp(copy.invite.displayNameLabel)),
      'New Person',
    );
    await user.selectOptions(roleSelect, 'Editor');
    await user.click(within(dialog).getByRole('button', { name: copy.invite.submit }));

    expect(await findToast(copy.accounts.invited)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    const [call] = api.callsTo(`POST ${ACCOUNTS.LIST}`);
    expect(JSON.parse(call?.data as string)).toEqual({
      email: 'new@domain.localhost',
      displayName: 'New Person',
      roleId: editorRole.id,
    });
  });

  it('returns focus to the Invite button after Escape and Cancel', async () => {
    await open(APP_ROUTES.ACCOUNTS, TEST_USER, {
      [`GET ${ACCOUNTS.LIST}`]: listHandler,
    });
    const user = userEvent.setup();
    const trigger = await screen.findByRole('button', {
      name: copy.accounts.invite,
    });
    await user.click(trigger);
    await screen.findByRole('dialog');
    await user.keyboard('{Escape}');
    await waitFor(() => expect(trigger).toHaveFocus());
    await user.click(trigger);
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: copy.invite.cancel,
      }),
    );
    await waitFor(() => expect(trigger).toHaveFocus());
  });

  it('warns when the invitation email could not be sent', async () => {
    await open(APP_ROUTES.ACCOUNTS, TEST_USER, {
      [`GET ${ACCOUNTS.LIST}`]: listHandler,
      [`POST ${ACCOUNTS.LIST}`]: () => ({
        status: 201,
        data: { ...linh, invitationSent: false },
      }),
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: copy.accounts.invite }));
    const dialog = await screen.findByRole('dialog');
    await user.type(
      within(dialog).getByLabelText(new RegExp(copy.invite.emailLabel)),
      'linh@domain.localhost',
    );
    await user.type(
      within(dialog).getByLabelText(new RegExp(copy.invite.displayNameLabel)),
      'Linh Pham',
    );
    await user.selectOptions(
      within(dialog).getByLabelText(new RegExp(copy.invite.roleLabel)),
      'Editor',
    );
    await user.click(within(dialog).getByRole('button', { name: copy.invite.submit }));
    expect(await findToast(copy.accounts.invitedNoEmail)).toBeInTheDocument();
  });

  it('keeps the dialog open and marks the email when it is already taken', async () => {
    await open(APP_ROUTES.ACCOUNTS, TEST_USER, {
      [`GET ${ACCOUNTS.LIST}`]: listHandler,
      [`POST ${ACCOUNTS.LIST}`]: () => ({
        status: 409,
        data: { errorCode: 'ACCOUNT_EMAIL_TAKEN', message: 'taken' },
      }),
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: copy.accounts.invite }));
    const dialog = await screen.findByRole('dialog');
    await user.type(
      within(dialog).getByLabelText(new RegExp(copy.invite.emailLabel)),
      'linh@domain.localhost',
    );
    await user.type(
      within(dialog).getByLabelText(new RegExp(copy.invite.displayNameLabel)),
      'Linh Pham',
    );
    await user.selectOptions(
      within(dialog).getByLabelText(new RegExp(copy.invite.roleLabel)),
      'Editor',
    );
    await user.click(within(dialog).getByRole('button', { name: copy.invite.submit }));
    expect(await within(dialog).findByText(copy.invite.errors.emailTaken)).toBeInTheDocument();
    expect(within(dialog).getByLabelText(new RegExp(copy.invite.emailLabel))).toHaveValue(
      'linh@domain.localhost',
    );
  });

  it('disables an account after a confirmation that names it', async () => {
    const { api } = await open(APP_ROUTES.ACCOUNTS, TEST_USER, {
      [`GET ${ACCOUNTS.LIST}`]: listHandler,
      [`POST ${ACCOUNTS.DISABLE('acc_linh')}`]: () => ({ status: 204 }),
    });
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', {
        name: copy.accounts.disableLabel('Linh Pham'),
      }),
    );
    const dialog = await screen.findByRole('dialog');
    expect(api.callsTo(`POST ${ACCOUNTS.DISABLE('acc_linh')}`)).toHaveLength(0);
    await user.click(
      within(dialog).getByRole('button', {
        name: copy.disable.submit('Linh Pham'),
      }),
    );
    expect(await findToast(copy.accounts.disabled('Linh Pham'))).toBeInTheDocument();
    expect(api.callsTo(`POST ${ACCOUNTS.DISABLE('acc_linh')}`)).toHaveLength(1);
  });

  it('closes the confirmation with Cancel without calling the API', async () => {
    const { api } = await open(APP_ROUTES.ACCOUNTS, TEST_USER, {
      [`GET ${ACCOUNTS.LIST}`]: listHandler,
    });
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', {
        name: copy.accounts.disableLabel('Linh Pham'),
      }),
    );
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: copy.disable.cancel,
      }),
    );
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.callsTo(`POST ${ACCOUNTS.DISABLE('acc_linh')}`)).toHaveLength(0);
  });

  it('shows a rank error from the server inside the confirmation', async () => {
    await open(APP_ROUTES.ACCOUNTS, TEST_USER, {
      [`GET ${ACCOUNTS.LIST}`]: listHandler,
      [`POST ${ACCOUNTS.DISABLE('acc_linh')}`]: () => ({
        status: 403,
        data: { errorCode: 'ACCESS_RANK_FORBIDDEN', message: 'no' },
      }),
    });
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', {
        name: copy.accounts.disableLabel('Linh Pham'),
      }),
    );
    const dialog = await screen.findByRole('dialog');
    await user.click(
      within(dialog).getByRole('button', {
        name: copy.disable.submit('Linh Pham'),
      }),
    );
    expect(await within(dialog).findByText(copy.errors.rankForbidden)).toBeInTheDocument();
  });
});

describe('AccountsPage for a reviewer', () => {
  it('lists name, role, status and date with no e-mail and no action, and never asks for roles', async () => {
    const { services, api } = createTestServices({
      ...reviewerPassHandlers(['accounts']),
      [`GET ${ACCOUNTS.LIST}`]: () => ({
        status: 200,
        data: {
          data: [
            {
              displayName: 'Linh Pham',
              roleName: 'Editor',
              status: 'active',
              createdAt: '2026-09-01T08:00:00.000Z',
            },
            {
              displayName: 'Minh Tran',
              roleName: 'Admin',
              status: 'disabled',
              createdAt: '2026-09-02T08:00:00.000Z',
            },
          ],
          meta: { page: 1, pageSize: 20, total: 2 },
        },
      }),
    });
    startReviewerSession(services, ['accounts']);
    renderApp(services, APP_ROUTES.ACCOUNTS);

    const table = await screen.findByRole('table', { name: copy.accounts.tableLabel });
    expect(within(table).getByText('Linh Pham')).toBeInTheDocument();
    expect(within(table).getByText('Editor')).toBeInTheDocument();
    expect(within(table).getByText(copy.accounts.status.disabled)).toBeInTheDocument();
    expect(
      within(table).queryByRole('columnheader', { name: copy.accounts.columns.twoFactor }),
    ).not.toBeInTheDocument();
    expect(within(table).queryByRole('button')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: copy.accounts.invite })).not.toBeInTheDocument();
    expect(api.callsTo(`GET ${ROLES.LIST}`)).toHaveLength(0);
  });
});
