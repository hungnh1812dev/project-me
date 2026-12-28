import { API_ENDPOINTS } from '@config/Api.endpoints';
import { APP_ROUTES } from '@config/App.routes';
import { EN_TEXT } from '@config/locales/en';
import { deferred, type FakeReply } from '@test/FakeApi.fixture';
import { humanCheckFake } from '@test/HumanCheck.fixture';
import { createTestServices, renderApp, TEST_USER } from '@test/RenderApp.fixture';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const { LOGIN, REFRESH, ME } = API_ENDPOINTS.AUTH;
const PASSWORD = 'correct horse battery staple';

async function openLogin(loginReply: () => FakeReply | Promise<FakeReply>) {
  const { api, services } = createTestServices({
    [`POST ${REFRESH}`]: () => ({ status: 401 }),
    [`POST ${LOGIN}`]: loginReply,
    [`GET ${ME}`]: () => ({ status: 200, data: TEST_USER }),
  });
  await services.session.restore();
  renderApp(services, APP_ROUTES.LOGIN);
  return { api, services };
}

const email = () => screen.getByLabelText(/^Email/);
const password = () => screen.getByLabelText(/^Password/);
const submit = () => screen.getByRole('button', { name: EN_TEXT.login.submit });

async function fillAndSubmit(pw = PASSWORD) {
  await userEvent.type(email(), TEST_USER.email);
  await userEvent.type(password(), pw);
  await userEvent.click(submit());
}

describe('LoginPage', () => {
  it('labels its fields and focuses the first invalid one on submit', async () => {
    const { api } = await openLogin(() => ({ status: 500 }));
    expect(
      screen.getByRole('heading', { level: 1, name: EN_TEXT.login.title }),
    ).toBeInTheDocument();
    await userEvent.click(submit());

    expect(email()).toHaveFocus();
    expect(email()).toHaveAccessibleDescription(EN_TEXT.login.validation.emailRequired);
    expect(password()).toHaveAccessibleDescription(EN_TEXT.login.validation.passwordRequired);
    expect(api.callsTo(`POST ${LOGIN}`)).toHaveLength(0);
  });

  it('offers an unticked, described "Keep me signed in" box after the password', async () => {
    await openLogin(() => ({ status: 500 }));
    const box = screen.getByRole('checkbox', { name: EN_TEXT.login.rememberMe });
    expect(box).not.toBeChecked();
    expect(box).toHaveAccessibleDescription(EN_TEXT.login.rememberMeHint);
    await userEvent.click(password());
    await userEvent.tab();
    expect(box).toHaveFocus();
    await userEvent.keyboard(' ');
    expect(box).toBeChecked();
    await userEvent.tab();
    expect(submit()).toHaveFocus();
  });

  it('sends rememberMe true when the box is ticked', async () => {
    const { api } = await openLogin(() => ({ status: 200, data: { accessToken: 't1' } }));
    await userEvent.click(screen.getByRole('checkbox', { name: EN_TEXT.login.rememberMe }));
    await fillAndSubmit();
    await waitFor(() => expect(api.callsTo(`POST ${LOGIN}`)).toHaveLength(1));
    expect(api.callsTo(`POST ${LOGIN}`)[0]?.data).toBe(
      JSON.stringify({
        email: TEST_USER.email,
        password: PASSWORD,
        rememberMe: true,
        turnstileToken: 'login-token-1',
      }),
    );
  });

  it('validates the email format after blur', async () => {
    await openLogin(() => ({ status: 500 }));
    await userEvent.type(email(), 'not-an-email');
    await userEvent.tab();
    expect(email()).toHaveAttribute('aria-invalid', 'true');
    expect(email()).toHaveAccessibleDescription(EN_TEXT.login.validation.emailInvalid);
  });

  it('shows loading on the submit button, then signs in and leaves the page', async () => {
    const gate = deferred<FakeReply>();
    const { api, services } = await openLogin(() => gate.promise);
    await fillAndSubmit();

    expect(submit()).toHaveAttribute('aria-busy', 'true');
    expect(submit()).toBeDisabled();
    gate.resolve({ status: 200, data: { accessToken: 't1' } });

    expect(
      await screen.findByRole('heading', { level: 1, name: EN_TEXT.page.title }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: EN_TEXT.session.accountMenu(TEST_USER.displayName) }),
    ).toBeInTheDocument();
    expect(api.callsTo(`POST ${LOGIN}`)[0]?.data).toBe(
      JSON.stringify({
        email: TEST_USER.email,
        password: PASSWORD,
        rememberMe: false,
        turnstileToken: 'login-token-1',
      }),
    );
    expect(services.store.getState().auth.accessToken).toBe('t1');
  });

  it('shows one generic message for wrong credentials and refocuses the password', async () => {
    await openLogin(() => ({
      status: 401,
      data: { errorCode: 'AUTH_INVALID_CREDENTIALS' },
    }));
    await fillAndSubmit('wrong');

    expect(await screen.findByRole('alert')).toHaveTextContent(
      EN_TEXT.login.errors.invalidCredentials,
    );
    expect(password()).toHaveValue('');
    expect(password()).toHaveFocus();
    expect(email()).toHaveValue(TEST_USER.email);
  });

  it('unticks the keep-signed-in box after a failed sign-in', async () => {
    await openLogin(() => ({
      status: 401,
      data: { errorCode: 'AUTH_INVALID_CREDENTIALS' },
    }));
    const box = screen.getByRole('checkbox', { name: EN_TEXT.login.rememberMe });
    await userEvent.click(box);
    await fillAndSubmit('wrong');

    await screen.findByRole('alert');
    expect(box).not.toBeChecked();
  });

  it('tells a rate-limited user how long to wait', async () => {
    await openLogin(() => ({
      status: 429,
      headers: { 'retry-after': '840' },
    }));
    await fillAndSubmit();
    expect(await screen.findByRole('alert')).toHaveTextContent(
      EN_TEXT.login.errors.rateLimitedMinutes(14),
    );
  });

  it('reports a network error', async () => {
    await openLogin(() => 'network-error');
    await fillAndSubmit();
    expect(await screen.findByRole('alert')).toHaveTextContent(EN_TEXT.login.errors.network);
  });

  describe('human check', () => {
    it('renders the challenge slot of the login form', async () => {
      await openLogin(() => ({ status: 500 }));
      expect(screen.getByTestId('turnstile-login')).toBeInTheDocument();
    });

    it('sends nothing and says the check is required while no token is ready', async () => {
      humanCheckFake.solves = false;
      const { api } = await openLogin(() => ({ status: 500 }));
      await fillAndSubmit();

      expect(await screen.findByRole('alert')).toHaveTextContent(EN_TEXT.login.humanCheck.required);
      expect(api.callsTo(`POST ${LOGIN}`)).toHaveLength(0);
      expect(humanCheckFake.resetFormIds).toEqual(['login']);
    });

    it('starts a fresh check after every request that sent a token', async () => {
      const { api } = await openLogin(() => ({
        status: 401,
        data: { errorCode: 'AUTH_INVALID_CREDENTIALS' },
      }));
      await fillAndSubmit('wrong');
      await screen.findByRole('alert');
      expect(humanCheckFake.resetFormIds).toEqual(['login']);

      await userEvent.type(password(), PASSWORD);
      await userEvent.click(submit());
      await waitFor(() => expect(api.callsTo(`POST ${LOGIN}`)).toHaveLength(2));
      expect(JSON.parse(api.callsTo(`POST ${LOGIN}`)[1]?.data as string)).toMatchObject({
        turnstileToken: 'login-token-2',
      });
    });

    it.each([
      ['HUMAN_CHECK_FAILED', EN_TEXT.login.humanCheck.errors.failed],
      ['HUMAN_CHECK_UNAVAILABLE', EN_TEXT.login.humanCheck.errors.unavailable],
    ])('shows its own text for %s', async (errorCode, message) => {
      await openLogin(() => ({ status: 403, data: { errorCode } }));
      await fillAndSubmit();
      expect(await screen.findByRole('alert')).toHaveTextContent(message);
    });
  });

  it('sends an already signed-in user home', async () => {
    const { services } = createTestServices({
      [`POST ${REFRESH}`]: () => ({ status: 200, data: { accessToken: 't1' } }),
      [`GET ${ME}`]: () => ({ status: 200, data: TEST_USER }),
    });
    await services.session.restore();
    renderApp(services, APP_ROUTES.LOGIN);
    await waitFor(() => {
      expect(
        screen.getByRole('heading', { level: 1, name: EN_TEXT.page.title }),
      ).toBeInTheDocument();
    });
  });

  it('links to the password reset page', async () => {
    await openLogin(() => ({ status: 500 }));
    await userEvent.click(screen.getByRole('link', { name: EN_TEXT.login.forgotPassword }));
    expect(
      screen.getByRole('heading', {
        level: 1,
        name: EN_TEXT.password.reset.requestTitle,
      }),
    ).toBeInTheDocument();
  });

  describe('owner setup prompt', () => {
    const SETUP_STATUS = `GET ${API_ENDPOINTS.SETUP.STATUS}`;

    async function openLoginWithStatus(statusReply: () => FakeReply) {
      const { services } = createTestServices({
        [`POST ${REFRESH}`]: () => ({ status: 401 }),
        [SETUP_STATUS]: statusReply,
      });
      await services.session.restore();
      renderApp(services, APP_ROUTES.LOGIN);
    }

    it('offers the owner setup while it is open', async () => {
      await openLoginWithStatus(() => ({ status: 200, data: { open: true } }));
      expect(await screen.findByText(EN_TEXT.login.setupPrompt.message)).toBeInTheDocument();
      expect(screen.getByRole('link', { name: EN_TEXT.login.setupPrompt.action })).toHaveAttribute(
        'href',
        APP_ROUTES.SETUP,
      );
    });

    it('shows nothing extra when the setup is closed', async () => {
      await openLoginWithStatus(() => ({ status: 200, data: { open: false } }));
      await waitFor(() => {
        expect(screen.queryByText(EN_TEXT.login.setupPrompt.message)).not.toBeInTheDocument();
      });
    });

    it('shows nothing extra when the status call fails', async () => {
      await openLoginWithStatus(() => ({ status: 500 }));
      await waitFor(() => {
        expect(screen.queryByText(EN_TEXT.login.setupPrompt.message)).not.toBeInTheDocument();
      });
      expect(
        screen.getByRole('heading', { level: 1, name: EN_TEXT.login.title }),
      ).toBeInTheDocument();
    });
  });

  describe('reviewer entry', () => {
    const { STATUS } = API_ENDPOINTS.REVIEWER;
    const openButton = () => screen.queryByRole('button', { name: EN_TEXT.reviewer.entry.open });

    async function openLoginWithReviewerStatus(statusReply: () => FakeReply) {
      const { services } = createTestServices({
        [`POST ${REFRESH}`]: () => ({ status: 401 }),
        [`GET ${STATUS}`]: statusReply,
      });
      await services.session.restore();
      renderApp(services, APP_ROUTES.LOGIN);
    }

    it('offers "Explore as a reviewer" while an entry can succeed', async () => {
      await openLoginWithReviewerStatus(() => ({
        status: 200,
        data: { enabled: true, isOpen: true },
      }));
      expect(
        await screen.findByRole('button', { name: EN_TEXT.reviewer.entry.open }),
      ).toBeVisible();
    });

    it('puts the entry button before the email field so a short screen shows it first', async () => {
      await openLoginWithReviewerStatus(() => ({
        status: 200,
        data: { enabled: true, isOpen: true },
      }));
      const button = await screen.findByRole('button', { name: EN_TEXT.reviewer.entry.open });
      const emailField = screen.getByLabelText(new RegExp(EN_TEXT.login.emailLabel));
      expect(
        button.compareDocumentPosition(emailField) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
    });

    it.each([
      ['closed', () => ({ status: 200, data: { enabled: true, isOpen: false } })],
      ['off', () => ({ status: 404 })],
      ['failing', () => ({ status: 500 })],
    ])('hides it while the status is %s and keeps the sign-in form', async (_name, reply) => {
      await openLoginWithReviewerStatus(reply);
      await screen.findByRole('heading', { level: 1, name: EN_TEXT.login.title });
      await waitFor(() => expect(openButton()).not.toBeInTheDocument());
      expect(submit()).toBeInTheDocument();
    });
  });

  describe('reviewer idle notice (RV-16)', () => {
    const GRANT = { accessToken: 'r1', readableSubjects: ['media'] };

    it('says how many minutes of no activity ended the review, from the granted length', async () => {
      const { services } = createTestServices();
      services.session.startReviewerSession({ ...GRANT, idleTimeoutSeconds: 300 });
      services.session.expire('reviewer-session-idle');
      renderApp(services, APP_ROUTES.LOGIN);
      expect(await screen.findByText(EN_TEXT.login.notices.reviewerSessionIdle(5))).toBeVisible();
    });

    it('says it without a length when the length is unknown', async () => {
      const { services } = createTestServices();
      services.session.expire('reviewer-session-idle');
      renderApp(services, APP_ROUTES.LOGIN);
      expect(
        await screen.findByText(EN_TEXT.login.notices.reviewerSessionIdle(undefined)),
      ).toBeVisible();
    });
  });
});
