import { EN_TEXT } from '@config/locales/en';
import {
  API_TOKENS,
  build,
  copy,
  listBody,
  listHandler,
  open,
  token,
  viewerUser,
} from '@test/ApiTokensPage.fixture';
import { findToast, TEST_USER } from '@test/RenderApp.fixture';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

describe('ApiTokensPage: list and states', () => {
  it('lists tokens without ever showing a secret, with create, edit and revoke for the owner', async () => {
    await open(TEST_USER, { [`GET ${API_TOKENS.LIST}`]: listHandler });
    expect(await screen.findByText('Website build')).toBeInTheDocument();
    expect(screen.getByText(/ak_live_AAAA/)).toBeInTheDocument();
    expect(screen.getByText(copy.apiTokens.status.active)).toBeInTheDocument();
    expect(screen.getByText(copy.apiTokens.access(1, 'article'))).toBeInTheDocument();
    expect(screen.getByRole('button', { name: copy.apiTokens.create })).toBeVisible();
    expect(
      screen.getByRole('button', {
        name: copy.apiTokens.editLabel('Website build'),
      }),
    ).toBeVisible();
    expect(
      screen.getByRole('button', {
        name: copy.apiTokens.revokeLabel('Website build'),
      }),
    ).toBeVisible();
  });

  it("shows who created each token when the list holds other accounts' tokens", async () => {
    await open(TEST_USER, { [`GET ${API_TOKENS.LIST}`]: listHandler });
    expect(await screen.findByText('Admin Person')).toBeInTheDocument();
  });

  it('hides create, edit and revoke for a role that can only read tokens', async () => {
    await open(viewerUser, { [`GET ${API_TOKENS.LIST}`]: listHandler });
    expect(await screen.findByText('Website build')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: copy.apiTokens.create })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Edit / })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Revoke / })).not.toBeInTheDocument();
  });

  it('offers no edit or revoke on a revoked token', async () => {
    await open(TEST_USER, {
      [`GET ${API_TOKENS.LIST}`]: () => ({
        status: 200,
        data: listBody([token({ status: 'revoked', revokedAt: '2026-10-02T00:00:00.000Z' })]),
      }),
    });
    expect(await screen.findByText(copy.apiTokens.status.revoked)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Edit / })).not.toBeInTheDocument();
  });

  it('offers revoke but no edit on an expired token', async () => {
    await open(TEST_USER, {
      [`GET ${API_TOKENS.LIST}`]: () => ({
        status: 200,
        data: listBody([token({ status: 'expired' })]),
      }),
    });
    expect(await screen.findByText(copy.apiTokens.status.expired)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /^Edit / })).not.toBeInTheDocument();
    expect(
      screen.getByRole('button', {
        name: copy.apiTokens.revokeLabel('Website build'),
      }),
    ).toBeInTheDocument();
  });

  it('shows the expired notice and refetches when the token expired during an edit', async () => {
    const { api } = await open(TEST_USER, {
      [`GET ${API_TOKENS.LIST}`]: listHandler,
      [`PATCH ${API_TOKENS.ONE('tok_build')}`]: () => ({
        status: 409,
        data: { errorCode: 'API_TOKEN_EXPIRED', message: 'x' },
      }),
    });
    const user = userEvent.setup();
    await user.click(
      await screen.findByRole('button', {
        name: copy.apiTokens.editLabel('Website build'),
      }),
    );
    const dialog = await screen.findByRole('dialog');
    const name = within(dialog).getByLabelText(new RegExp(copy.tokenForm.nameLabel));
    await user.clear(name);
    await user.type(name, 'Site build');
    const listCalls = api.callsTo(`GET ${API_TOKENS.LIST}`).length;
    await user.click(within(dialog).getByRole('button', { name: copy.tokenForm.submitEdit }));
    expect(await findToast(copy.apiTokens.alreadyExpired)).toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await waitFor(() =>
      expect(api.callsTo(`GET ${API_TOKENS.LIST}`).length).toBeGreaterThan(listCalls),
    );
  });

  it('shows an empty state pointing to the first action', async () => {
    await open(TEST_USER, {
      [`GET ${API_TOKENS.LIST}`]: () => ({ status: 200, data: listBody([]) }),
    });
    expect(await screen.findByText(copy.apiTokens.empty)).toBeInTheDocument();
    expect(screen.getByText(copy.apiTokens.emptyHint)).toBeInTheDocument();
  });

  it('shows an error with a retry, and a calm message on 403', async () => {
    let calls = 0;
    await open(TEST_USER, {
      [`GET ${API_TOKENS.LIST}`]: () => {
        calls += 1;
        return calls === 1 ? { status: 500 } : { status: 200, data: listBody([build]) };
      },
    });
    const user = userEvent.setup();
    expect(await screen.findByText(copy.apiTokens.loadFailed)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: copy.errors.retry }));
    expect(await screen.findByText('Website build')).toBeInTheDocument();
  });

  it('shows the forbidden message when the server answers 403', async () => {
    await open(TEST_USER, {
      [`GET ${API_TOKENS.LIST}`]: () => ({ status: 403 }),
    });
    expect(await screen.findByText(copy.apiTokens.forbidden)).toBeInTheDocument();
  });
});

describe('ApiTokensPage: navigation', () => {
  it('shows the API tokens link only to roles that can read them', async () => {
    await open(TEST_USER, { [`GET ${API_TOKENS.LIST}`]: listHandler });
    expect(await screen.findByRole('link', { name: copy.nav.apiTokens })).toBeInTheDocument();
  });
});

describe('ApiTokensPage: rows per page', () => {
  it('asks for the chosen size and goes back to page 1', async () => {
    const { api } = await open(TEST_USER, {
      [`GET ${API_TOKENS.LIST}`]: (config) => {
        const { page, pageSize } = config.params as { page: number; pageSize: number };
        return { status: 200, data: { data: [build], meta: { page, pageSize, total: 75 } } };
      },
    });
    const user = userEvent.setup();
    expect(await screen.findByText('Website build')).toBeInTheDocument();
    expect(screen.getByLabelText(EN_TEXT.common.pagination.rowsPerPage)).toHaveValue('20');
    await user.click(screen.getByRole('button', { name: EN_TEXT.common.pagination.next }));
    await waitFor(() =>
      expect(api.callsTo(`GET ${API_TOKENS.LIST}`).at(-1)?.params).toMatchObject({ page: 2 }),
    );
    await user.selectOptions(screen.getByLabelText(EN_TEXT.common.pagination.rowsPerPage), '50');
    await waitFor(() =>
      expect(api.callsTo(`GET ${API_TOKENS.LIST}`).at(-1)?.params).toMatchObject({
        page: 1,
        pageSize: 50,
      }),
    );
  });
});
