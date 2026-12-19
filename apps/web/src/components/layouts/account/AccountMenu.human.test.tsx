import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { SIGN_IN_MOCK } from '@/apis/server/graphql/mocks/SignIn.mock';
import { SITE_HEADER_MOCK } from '@/apis/server/graphql/mocks/SiteHeader.mock';

import { LAST_RESORT_TEXT } from '../../../config/fallback/LastResort.constants';
import { humanCheckFake, resetHumanCheckFake } from '../../../features/auth/HumanCheck.fixture';
import { bffError, fakeApi, TEST_USER, Wrapper } from '../../../features/session/Session.fixture';
import { PrivilegedAccessError, type AuthApi } from '../../../features/session/sign-in/Auth.api';
import { formatText } from '../../../lib/text/TextTemplate.rules';
import { AccountMenu } from './AccountMenu';

const humanCheck = vi.hoisted(() => ({ siteKey: 'site-key' }));

vi.mock('../../../config/env/Browser.env', () => ({
  appEnv: {
    get turnstileSiteKey() {
      return humanCheck.siteKey || undefined;
    },
  },
}));
vi.mock('@abyss/form-commons/human-check', async (importOriginal) =>
  (await import('../../../features/auth/HumanCheck.fixture')).fakeHumanCheckKit(
    await importOriginal<object>(),
  ),
);

beforeEach(() => {
  resetHumanCheckFake();
  humanCheck.siteKey = 'site-key';
});

const login = SIGN_IN_MOCK.signInText;
const { author } = SITE_HEADER_MOCK.header;
const MENU_PROPS = { author, signInText: login };
const signedInAs = (name: string) => formatText(login.signedInAs, { name });

async function openDialog(api = fakeApi()) {
  const user = userEvent.setup();
  render(
    <Wrapper api={api}>
      <AccountMenu {...MENU_PROPS} />
    </Wrapper>,
  );
  await user.click(await screen.findByRole('button', { name: author.btnLoginText }));
  return { user, api };
}

async function fillCredentials(user: ReturnType<typeof userEvent.setup>) {
  await user.type(screen.getByLabelText(new RegExp(login.emailLabel)), 'owner@example.com');
  await user.type(screen.getByLabelText(new RegExp(login.passwordLabel)), 'correct horse');
  await user.click(screen.getByRole('button', { name: login.submit }));
}

describe('human check', () => {
  it('renders a login widget and blocks the call until it passes', async () => {
    humanCheckFake.solves = false;
    const { user, api } = await openDialog();
    expect(screen.getByTestId('turnstile-login')).toBeInTheDocument();
    await fillCredentials(user);
    expect(await screen.findByText(login.humanCheck.required)).toBeInTheDocument();
    expect(api.login).not.toHaveBeenCalled();
  });

  it('resets the login challenge once the sign-in request answers, and not before', async () => {
    const api = fakeApi({
      login: vi.fn<AuthApi['login']>().mockResolvedValue({ kind: 'signed-in', user: TEST_USER }),
    });
    const { user } = await openDialog(api);
    expect(humanCheckFake.resetFormIds).toEqual([]);
    await fillCredentials(user);
    await waitFor(() => expect(humanCheckFake.resetFormIds).toEqual(['login']));
  });

  it('shows the required line, sends nothing and resets the challenge on an empty token', async () => {
    humanCheckFake.solves = false;
    const { user, api } = await openDialog();
    await fillCredentials(user);
    expect(await screen.findByText(login.humanCheck.required)).toBeInTheDocument();
    expect(api.login).not.toHaveBeenCalled();
    expect(humanCheckFake.resetFormIds).toEqual(['login']);
  });

  it('blocks the code check until its own challenge passes', async () => {
    const api = fakeApi({
      login: vi.fn<AuthApi['login']>().mockImplementation(() => {
        humanCheckFake.solves = false;
        return Promise.resolve({ kind: 'two-factor-required', methods: ['totp'] });
      }),
    });
    const { user } = await openDialog(api);
    await fillCredentials(user);
    await user.type(await screen.findByLabelText(new RegExp(login.twoFactor.totpLabel)), '123456');
    await user.click(screen.getByRole('button', { name: login.twoFactor.submit }));
    expect(await screen.findByText(login.humanCheck.required)).toBeInTheDocument();
    expect(api.verifyTwoFactor).not.toHaveBeenCalled();
    expect(humanCheckFake.resetFormIds).toContain('two-factor');
  });

  it('resets the two-factor challenge after the emailed code and after the verify', async () => {
    const api = fakeApi({
      login: vi.fn<AuthApi['login']>().mockResolvedValue({
        kind: 'two-factor-required',
        methods: ['email'],
      }),
      verifyTwoFactor: vi.fn<AuthApi['verifyTwoFactor']>().mockResolvedValue(TEST_USER),
    });
    const { user } = await openDialog(api);
    await fillCredentials(user);
    await waitFor(() => expect(api.sendLoginEmailCode).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(humanCheckFake.resetFormIds.filter((id) => id === 'two-factor')).toHaveLength(1),
    );
    await user.type(screen.getByLabelText(new RegExp(login.twoFactor.emailLabel)), '123456');
    await user.click(screen.getByRole('button', { name: login.twoFactor.submit }));
    await waitFor(() => expect(api.verifyTwoFactor).toHaveBeenCalledTimes(1));
    await waitFor(() =>
      expect(humanCheckFake.resetFormIds.filter((id) => id === 'two-factor')).toHaveLength(2),
    );
  });

  it('asks for a fresh check after a failed sign-in', async () => {
    const api = fakeApi({
      login: vi
        .fn<AuthApi['login']>()
        .mockRejectedValueOnce(bffError(403, { errorCode: 'BFF_HUMAN_CHECK_FAILED' }))
        .mockResolvedValue({ kind: 'signed-in', user: TEST_USER }),
    });
    const { user } = await openDialog(api);
    await fillCredentials(user);
    expect(await screen.findByRole('alert')).toHaveTextContent(login.errors.humanCheckFailed);
    await user.type(screen.getByLabelText(new RegExp(login.passwordLabel)), 'correct horse');
    await user.click(screen.getByRole('button', { name: login.submit }));
    await waitFor(() => expect(api.login).toHaveBeenCalledTimes(2));
    const tokens = vi.mocked(api.login).mock.calls.map(([input]) => input.turnstileToken);
    expect(new Set(tokens).size).toBe(2);
  });

  it('says sign-in is unavailable when no site key is configured', async () => {
    humanCheck.siteKey = '';
    await openDialog();
    expect(screen.getByText(login.humanCheck.unavailable)).toBeInTheDocument();
    expect(screen.queryByLabelText(new RegExp(login.emailLabel))).not.toBeInTheDocument();
  });

  it('shows no reviewer entry', async () => {
    render(
      <Wrapper api={fakeApi()}>
        <AccountMenu {...MENU_PROPS} />
      </Wrapper>,
    );
    await screen.findByRole('button', { name: author.btnLoginText });
    expect(screen.queryByRole('button', { name: /reviewer/i })).not.toBeInTheDocument();
  });
});

describe('privileged accounts', () => {
  it('tells an admin to use the admin console and stays signed out', async () => {
    const api = fakeApi({
      login: vi.fn<AuthApi['login']>().mockRejectedValue(new PrivilegedAccessError()),
    });
    const { user } = await openDialog(api);
    await fillCredentials(user);
    expect(await screen.findByRole('alert')).toHaveTextContent(login.errors.privileged);
    expect(
      screen.queryByRole('button', { name: signedInAs(TEST_USER.displayName) }),
    ).not.toBeInTheDocument();
  });

  it('refuses a privileged account at the 2FA step too', async () => {
    const api = fakeApi({
      login: vi.fn<AuthApi['login']>().mockResolvedValue({
        kind: 'two-factor-required',
        methods: ['totp'],
      }),
      verifyTwoFactor: vi
        .fn<AuthApi['verifyTwoFactor']>()
        .mockRejectedValue(new PrivilegedAccessError()),
    });
    const { user } = await openDialog(api);
    await fillCredentials(user);
    await user.type(await screen.findByLabelText(new RegExp(login.twoFactor.totpLabel)), '123456');
    await user.click(screen.getByRole('button', { name: login.twoFactor.submit }));
    expect(await screen.findByRole('alert')).toHaveTextContent(login.errors.privileged);
  });
});

describe('account menu without the sign-in text (Q-PS1b)', () => {
  it('renders no sign-in button and no dialog for an anonymous visitor', async () => {
    const api = fakeApi();
    render(
      <Wrapper api={api}>
        <AccountMenu {...MENU_PROPS} signInText={null} />
      </Wrapper>,
    );
    await waitFor(() => expect(api.readSession).toHaveBeenCalled());
    await waitFor(() => expect(document.querySelector('[aria-hidden="true"]')).toBeNull());
    expect(screen.queryByRole('button', { name: author.btnLoginText })).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('keeps the account button, named by the built-in text, for a signed-in visitor', async () => {
    const api = fakeApi({
      readSession: vi.fn<AuthApi['readSession']>().mockResolvedValue(TEST_USER),
    });
    render(
      <Wrapper api={api}>
        <AccountMenu {...MENU_PROPS} signInText={null} />
      </Wrapper>,
    );
    expect(
      await screen.findByRole('button', { name: LAST_RESORT_TEXT.accountMenu }),
    ).toBeInTheDocument();
  });
});
