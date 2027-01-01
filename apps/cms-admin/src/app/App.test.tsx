import { useToast } from '@abyss/form-commons';
import { API_ENDPOINTS } from '@config/Api.endpoints';
import { EN_TEXT } from '@config/locales/en';
import { healthUrl } from '@features/status/Health.api';
import { deferred, type FakeHandler, type FakeReply } from '@test/FakeApi.fixture';
import { createTestServices, renderApp, TEST_USER } from '@test/RenderApp.fixture';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { AppProviders } from './AppProviders';

const { REFRESH, LOGOUT, ME } = API_ENDPOINTS.AUTH;
const HEALTH_REQUEST = `GET ${healthUrl}`;

const NO_SIGN_INS = {
  range: '24h',
  bucket: 'hour',
  storedFrom: null,
  buckets: [],
  totals: { succeeded: 0, failed: 0, blocked: 0 },
  signals: { failedSources: 0, unknownEmails: 0, wrongCodes: 0 },
  alerts: [],
};
const NO_DOCUMENTS = {
  counts: { draft: 0, modified: 0, published: 0 },
  countedAt: '2027-01-08T00:00:00.000Z',
};
const NO_ACTIVITY = {
  days: 7,
  from: '2027-01-01',
  to: '2027-01-07',
  dataFrom: null,
  daily: [],
  groups: [],
};

function signedInServices(extraHandlers: Record<string, FakeHandler> = {}) {
  return createTestServices({
    [`POST ${REFRESH}`]: () => ({ status: 200, data: { accessToken: 't1' } }),
    [`GET ${ME}`]: () => ({ status: 200, data: TEST_USER }),
    [`POST ${LOGOUT}`]: () => ({ status: 204 }),
    [`GET ${API_ENDPOINTS.ACTIVITY_STATS}`]: () => ({ status: 200, data: NO_ACTIVITY }),
    [`GET ${API_ENDPOINTS.AUDIT_LOGS.SIGN_IN_STATS}`]: () => ({ status: 200, data: NO_SIGN_INS }),
    [`GET ${API_ENDPOINTS.DOCUMENT_STATS}`]: () => ({ status: 200, data: NO_DOCUMENTS }),
    ...extraHandlers,
  });
}

const loginHeading = () => screen.findByRole('heading', { level: 1, name: EN_TEXT.login.title });

describe('App', () => {
  it('shows a loading state, not the login page, while the session restores', async () => {
    const gate = deferred<FakeReply>();
    const { services } = createTestServices({
      [`POST ${REFRESH}`]: () => gate.promise,
      [`GET ${ME}`]: () => ({ status: 200, data: TEST_USER }),
    });
    const restoring = services.session.restore();
    renderApp(services);

    expect(screen.getByRole('status')).toHaveTextContent(EN_TEXT.session.restoring);
    expect(screen.queryByRole('heading', { name: EN_TEXT.login.title })).not.toBeInTheDocument();

    gate.resolve({ status: 200, data: { accessToken: 't1' } });
    await restoring;
    expect(
      await screen.findByRole('heading', { level: 1, name: EN_TEXT.page.title }),
    ).toBeInTheDocument();
  });

  it('sends an anonymous visitor to the login page', async () => {
    const { services } = createTestServices({
      [`POST ${REFRESH}`]: () => ({ status: 401 }),
    });
    await services.session.restore();
    renderApp(services, '/some/deep/link');
    expect(await loginHeading()).toBeInTheDocument();
  });

  it('shows the signed-in user and signs out to the login page', async () => {
    const { api, services } = signedInServices();
    await services.session.restore();
    renderApp(services);

    expect(
      await screen.findByRole('heading', { level: 1, name: EN_TEXT.page.title }),
    ).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole('button', { name: EN_TEXT.session.accountMenu(TEST_USER.displayName) }),
    );
    expect(screen.getByText(TEST_USER.displayName)).toBeInTheDocument();

    await userEvent.click(screen.getByRole('menuitem', { name: EN_TEXT.session.signOut }));
    expect(await loginHeading()).toBeInTheDocument();
    expect(api.callsTo(`POST ${LOGOUT}`)).toHaveLength(1);
    expect(services.store.getState().auth.accessToken).toBeNull();
  });

  it('renders the status card on the home page (form-commons button)', async () => {
    const { services } = signedInServices();
    await services.session.restore();
    renderApp(services);

    expect(await screen.findByText(EN_TEXT.status.state.ok)).toBeInTheDocument();
    expect(screen.getByText(/^http:\/\/domain\.localhost\/health$/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: EN_TEXT.status.checkAgain })).toHaveAttribute(
      'data-slot',
      'button',
    );
  });

  it('shows the error state and recovers on "check again"', async () => {
    let healthCalls = 0;
    const { services } = signedInServices({
      [HEALTH_REQUEST]: () =>
        ++healthCalls === 1 ? 'network-error' : { status: 200, data: { status: 'ok' } },
    });
    await services.session.restore();
    renderApp(services);

    expect(await screen.findByRole('alert')).toHaveTextContent(EN_TEXT.status.errorHint);
    await userEvent.click(screen.getByRole('button', { name: EN_TEXT.status.checkAgain }));
    expect(await screen.findByText(EN_TEXT.status.state.ok)).toBeInTheDocument();
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('treats an unexpected health body as unreachable', async () => {
    const { services } = signedInServices({
      [HEALTH_REQUEST]: () => ({ status: 200, data: { status: 'error' } }),
    });
    await services.session.restore();
    renderApp(services);
    expect(await screen.findByRole('alert')).toBeInTheDocument();
  });

  it('shows a toast fired from a screen in the notification region', async () => {
    const { services } = createTestServices();
    const toastTitle = 'Role saved';
    function ToastScreen() {
      const { showToast } = useToast();
      return (
        <button type="button" onClick={() => showToast({ tone: 'success', title: toastTitle })}>
          Fire toast
        </button>
      );
    }
    render(
      <AppProviders services={services}>
        <ToastScreen />
      </AppProviders>,
    );

    await userEvent.click(screen.getByRole('button', { name: 'Fire toast' }));

    expect(await screen.findByText(toastTitle)).toBeInTheDocument();
    expect(
      screen.getByRole('region', { name: new RegExp(EN_TEXT.common.toast.region) }),
    ).toBeInTheDocument();
  });
});
