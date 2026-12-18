import { API_TOKENS, build, copy, listHandler, open } from '@test/ApiTokensPage.fixture';
import { findToast, TEST_USER } from '@test/RenderApp.fixture';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

describe('ApiTokensPage: edit and revoke', () => {
  it('edits a token and sends only what changed', async () => {
    const { api } = await open(TEST_USER, {
      [`GET ${API_TOKENS.LIST}`]: listHandler,
      [`PATCH ${API_TOKENS.ONE('tok_build')}`]: () => ({
        status: 200,
        data: { ...build, name: 'Site build' },
      }),
    });
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', {
        name: copy.apiTokens.editLabel('Website build'),
      }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: copy.tokenForm.editTitle('Website build'),
    });
    const name = within(dialog).getByLabelText(new RegExp(copy.tokenForm.nameLabel));
    expect(name).toHaveValue('Website build');
    expect(within(dialog).getByRole('checkbox', { name: 'Read article' })).toBeChecked();
    await user.clear(name);
    await user.type(name, 'Site build');
    await user.click(within(dialog).getByRole('button', { name: copy.tokenForm.submitEdit }));
    expect(await findToast(copy.apiTokens.updated('Site build'))).toBeInTheDocument();
    const [call] = api.callsTo(`PATCH ${API_TOKENS.ONE('tok_build')}`);
    expect(JSON.parse(call?.data as string)).toEqual({ name: 'Site build' });
  });

  it('edits the scope: sends the new scope, and no request when nothing changed', async () => {
    const { api } = await open(TEST_USER, {
      [`GET ${API_TOKENS.LIST}`]: listHandler,
      [`PATCH ${API_TOKENS.ONE('tok_build')}`]: () => ({
        status: 200,
        data: build,
      }),
    });
    const user = userEvent.setup();
    const editButton = await screen.findByRole('button', {
      name: copy.apiTokens.editLabel('Website build'),
    });
    await user.click(editButton);
    let dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: copy.tokenForm.submitEdit }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(api.callsTo(`PATCH ${API_TOKENS.ONE('tok_build')}`)).toHaveLength(0);

    await user.click(editButton);
    dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('checkbox', { name: 'Read page' }));
    await user.click(within(dialog).getByRole('button', { name: copy.tokenForm.submitEdit }));
    await findToast(copy.apiTokens.updated('Website build'));
    const [call] = api.callsTo(`PATCH ${API_TOKENS.ONE('tok_build')}`);
    expect(JSON.parse(call?.data as string)).toEqual({
      scope: {
        permissions: [
          { subject: 'article', action: 'read', readableFields: ['title'] },
          { subject: 'page', action: 'read' },
        ],
      },
    });
  });

  it('revokes only after a confirmation that names the token', async () => {
    const { api } = await open(TEST_USER, {
      [`GET ${API_TOKENS.LIST}`]: listHandler,
      [`POST ${API_TOKENS.REVOKE('tok_build')}`]: () => ({ status: 204 }),
    });
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', {
        name: copy.apiTokens.revokeLabel('Website build'),
      }),
    );
    const dialog = await screen.findByRole('dialog', {
      name: copy.revokeToken.title('Website build'),
    });
    expect(api.callsTo(`POST ${API_TOKENS.REVOKE('tok_build')}`)).toHaveLength(0);
    await user.click(
      within(dialog).getByRole('button', {
        name: copy.revokeToken.submit('Website build'),
      }),
    );
    expect(await findToast(copy.apiTokens.revoked('Website build'))).toBeInTheDocument();
    expect(api.callsTo(`POST ${API_TOKENS.REVOKE('tok_build')}`)).toHaveLength(1);
  });

  it('says so when the token was already revoked elsewhere', async () => {
    await open(TEST_USER, {
      [`GET ${API_TOKENS.LIST}`]: listHandler,
      [`POST ${API_TOKENS.REVOKE('tok_build')}`]: () => ({
        status: 409,
        data: { errorCode: 'API_TOKEN_REVOKED', message: 'x' },
      }),
    });
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', {
        name: copy.apiTokens.revokeLabel('Website build'),
      }),
    );
    await user.click(
      within(await screen.findByRole('dialog')).getByRole('button', {
        name: copy.revokeToken.submit('Website build'),
      }),
    );
    expect(await findToast(copy.apiTokens.alreadyRevoked)).toBeInTheDocument();
  });
});
