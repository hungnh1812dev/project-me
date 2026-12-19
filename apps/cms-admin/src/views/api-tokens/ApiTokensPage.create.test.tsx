import {
  adminUser,
  API_TOKENS,
  build,
  copy,
  listBody,
  listHandler,
  open,
  RAW_TOKEN,
} from '@test/ApiTokensPage.fixture';
import { findToast, TEST_USER } from '@test/RenderApp.fixture';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

describe('ApiTokensPage: create', () => {
  it('shows no error while the name is only left empty; the first submit shows the name and permission errors together', async () => {
    // A blur error would shift the Create button before the click lands, so
    // the click would be lost and the permission message never shown.
    const { api } = await open(TEST_USER, {
      [`GET ${API_TOKENS.LIST}`]: () => ({ status: 200, data: listBody([]) }),
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: copy.apiTokens.create }));
    const dialog = await screen.findByRole('dialog', { name: copy.tokenForm.createTitle });
    const nameInput = within(dialog).getByLabelText(new RegExp(copy.tokenForm.nameLabel));

    await user.click(nameInput);
    await user.tab();
    expect(
      within(dialog).queryByText(copy.tokenForm.validation.nameRequired),
    ).not.toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: copy.tokenForm.submitCreate }));
    expect(
      await within(dialog).findByText(copy.tokenForm.validation.nameRequired),
    ).toBeInTheDocument();
    expect(within(dialog).getByText(copy.tokenForm.validation.scopeRequired)).toBeInTheDocument();

    await user.click(within(dialog).getByRole('checkbox', { name: 'Read article' }));
    expect(
      within(dialog).queryByText(copy.tokenForm.validation.scopeRequired),
    ).not.toBeInTheDocument();
    await user.click(within(dialog).getByRole('button', { name: copy.tokenForm.submitCreate }));
    expect(
      await within(dialog).findByText(copy.tokenForm.validation.nameRequired),
    ).toBeInTheDocument();
    expect(api.callsTo(`POST ${API_TOKENS.LIST}`)).toHaveLength(0);
  });

  it('creates a token: validates, shows the raw token once, copies it, then never again', async () => {
    let created = false;
    const { api } = await open(TEST_USER, {
      [`GET ${API_TOKENS.LIST}`]: () => ({
        status: 200,
        data: listBody(created ? [build] : []),
      }),
      [`POST ${API_TOKENS.LIST}`]: () => {
        created = true;
        return { status: 201, data: { ...build, token: RAW_TOKEN } };
      },
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: copy.apiTokens.create }));
    const dialog = await screen.findByRole('dialog', {
      name: copy.tokenForm.createTitle,
    });

    await user.click(within(dialog).getByRole('button', { name: copy.tokenForm.submitCreate }));
    expect(
      await within(dialog).findByText(copy.tokenForm.validation.nameRequired),
    ).toBeInTheDocument();
    expect(within(dialog).getByText(copy.tokenForm.validation.scopeRequired)).toBeInTheDocument();
    expect(api.callsTo(`POST ${API_TOKENS.LIST}`)).toHaveLength(0);

    await user.type(
      within(dialog).getByLabelText(new RegExp(copy.tokenForm.nameLabel)),
      'Website build',
    );
    await user.click(within(dialog).getByRole('checkbox', { name: 'Read article' }));
    await user.click(within(dialog).getByRole('button', { name: copy.tokenForm.submitCreate }));

    const reveal = await screen.findByRole('dialog', {
      name: copy.tokenReveal.title('Website build'),
    });
    expect(within(reveal).getByLabelText(copy.tokenReveal.label)).toHaveValue(RAW_TOKEN);
    const [call] = api.callsTo(`POST ${API_TOKENS.LIST}`);
    expect(JSON.parse(call?.data as string)).toEqual({
      name: 'Website build',
      scope: { permissions: [{ subject: 'article', action: 'read' }] },
    });

    // Esc does not dismiss the one-time view.
    await user.keyboard('{Escape}');
    expect(screen.getByRole('dialog')).toBeInTheDocument();

    await user.click(within(reveal).getByRole('button', { name: copy.tokenReveal.copy }));
    expect(await within(reveal).findByText(copy.tokenReveal.copied)).toBeInTheDocument();
    expect(await navigator.clipboard.readText()).toBe(RAW_TOKEN);

    await user.click(within(reveal).getByRole('button', { name: copy.tokenReveal.done }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(await findToast(copy.apiTokens.created('Website build'))).toBeInTheDocument();
    expect(screen.queryByText(RAW_TOKEN)).not.toBeInTheDocument();
    expect(document.body.innerHTML).not.toContain(RAW_TOKEN);

    // Opening the dialog again starts empty: the token is gone.
    await user.click(screen.getByRole('button', { name: copy.apiTokens.create }));
    const again = await screen.findByRole('dialog');
    expect(within(again).queryByDisplayValue(RAW_TOKEN)).not.toBeInTheDocument();
  });

  it('limits fields of a permission and sends the chosen list', async () => {
    const { api } = await open(TEST_USER, {
      [`GET ${API_TOKENS.LIST}`]: listHandler,
      [`POST ${API_TOKENS.LIST}`]: () => ({
        status: 201,
        data: { ...build, token: RAW_TOKEN },
      }),
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: copy.apiTokens.create }));
    const dialog = await screen.findByRole('dialog');
    await user.type(within(dialog).getByLabelText(new RegExp(copy.tokenForm.nameLabel)), 'Feed');
    await user.click(within(dialog).getByRole('checkbox', { name: 'Read article' }));
    await user.click(
      within(dialog).getByRole('button', {
        name: copy.tokenScope.fieldsLabel('article'),
      }),
    );
    await user.click(within(dialog).getByLabelText(copy.fields.some));
    await user.click(within(dialog).getByLabelText('title'));
    await user.click(within(dialog).getByRole('button', { name: copy.tokenForm.submitCreate }));
    await screen.findByRole('dialog', {
      name: copy.tokenReveal.title('Website build'),
    });
    const [call] = api.callsTo(`POST ${API_TOKENS.LIST}`);
    expect(
      (JSON.parse(call?.data as string) as { scope: { permissions: unknown } }).scope.permissions,
    ).toEqual([{ subject: 'article', action: 'read', readableFields: ['title'] }]);
  });

  it('greys out permissions the caller does not hold and marks ones the server refuses', async () => {
    await open(adminUser, {
      [`GET ${API_TOKENS.LIST}`]: listHandler,
      [`POST ${API_TOKENS.LIST}`]: () => ({
        status: 403,
        data: {
          errorCode: 'API_TOKEN_SCOPE_NOT_HELD',
          message: 'x',
          details: { indexes: [0] },
        },
      }),
    });
    const user = userEvent.setup();
    await user.click(await screen.findByRole('button', { name: copy.apiTokens.create }));
    const dialog = await screen.findByRole('dialog');
    expect(within(dialog).getByRole('checkbox', { name: 'Delete article' })).toBeDisabled();
    expect(within(dialog).getByRole('checkbox', { name: 'Update article' })).toBeEnabled();
    // The admin holds no `*` rows.
    expect(within(dialog).getByRole('checkbox', { name: 'Read All content types' })).toBeDisabled();

    await user.type(
      within(dialog).getByLabelText(new RegExp(copy.tokenForm.nameLabel)),
      'Too much',
    );
    await user.click(within(dialog).getByRole('checkbox', { name: 'Read article' }));
    await user.click(within(dialog).getByRole('button', { name: copy.tokenForm.submitCreate }));
    expect(await within(dialog).findByText(copy.errors.scopeNotHeld)).toBeInTheDocument();
    expect(within(dialog).getByRole('checkbox', { name: 'Read article' })).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(screen.getByRole('dialog')).toBeInTheDocument();
  });
});
