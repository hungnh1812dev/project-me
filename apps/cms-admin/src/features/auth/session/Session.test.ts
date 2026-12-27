import { API_ENDPOINTS } from '@config/Api.endpoints';
import { API_ERROR_CODES } from '@config/Http.constants';
import { createApiClient } from '@lib/Api.client';
import { createFakeApi, deferred, TEST_API_BASE_URL } from '@test/FakeApi.fixture';
import { fakeBus, fakeLocks } from '@test/FakeTabs.fixture';
import { createTestServices, TEST_USER } from '@test/RenderApp.fixture';

import { createAuthApi } from '../login/Auth.api';
import { createSession } from './Session';
import { createAuthTestStore } from './store/AuthStore.fixture';

const { LOGIN, REFRESH, LOGOUT, ME } = API_ENDPOINTS.AUTH;
const { PASS_TOKEN, PASS } = API_ENDPOINTS.REVIEWER;
const { VERIFY } = API_ENDPOINTS.TWO_FACTOR;

const meOk = () => ({ status: 200, data: TEST_USER });

describe('session', () => {
  it('restores a session from the refresh cookie on start', async () => {
    const { api, services } = createTestServices({
      [`POST ${REFRESH}`]: () => ({ status: 200, data: { accessToken: 't1' } }),
      [`GET ${ME}`]: meOk,
    });
    await services.session.restore();
    expect(services.store.getState().auth).toEqual({
      status: 'authenticated',
      sessionKind: 'account',
      readableSubjects: [],
      accessToken: 't1',
      user: TEST_USER,
      endNotice: null,
      endNoticeIdleSeconds: null,
    });
    expect(api.callsTo(`GET ${ME}`)[0]?.headers.get('Authorization')).toBe('Bearer t1');
  });

  it('replaces the current user with the answer to setAvatar and keeps it when the call fails', async () => {
    const avatar = { id: 'media-1', url: '/full.png', thumbnailUrl: null };
    let shouldFail = false;
    const { services } = createTestServices({
      [`POST ${REFRESH}`]: () => ({ status: 200, data: { accessToken: 't1' } }),
      [`GET ${ME}`]: meOk,
      [`PATCH ${ME}`]: () =>
        shouldFail ? { status: 500 } : { status: 200, data: { ...TEST_USER, avatar } },
    });
    await services.session.restore();
    await services.session.setAvatar('media-1');
    expect(services.store.getState().auth.user?.avatar).toEqual(avatar);

    shouldFail = true;
    await expect(services.session.setAvatar(null)).rejects.toBeDefined();
    expect(services.store.getState().auth.user?.avatar).toEqual(avatar);
  });

  it('becomes anonymous when there is no valid refresh cookie', async () => {
    const { api, services } = createTestServices({
      [`POST ${REFRESH}`]: () => ({ status: 401 }),
    });
    await services.session.restore();
    expect(services.store.getState().auth.status).toBe('anonymous');
    expect(api.calls.map((call) => call.url)).toEqual([REFRESH, PASS_TOKEN]);
  });

  it('shares one refresh between app start and a protected 401', async () => {
    const gate = deferred<void>();
    const { api, services } = createTestServices({
      [`POST ${REFRESH}`]: async () => {
        await gate.promise;
        return { status: 200, data: { accessToken: 't1' } };
      },
      [`GET ${ME}`]: meOk,
    });
    const first = services.session.restore();
    const second = services.session.refreshAccessToken();
    gate.resolve();
    await Promise.all([first, second]);
    expect(api.callsTo(`POST ${REFRESH}`)).toHaveLength(1);
  });

  it('signs in: token in memory, user from /me', async () => {
    const { services } = createTestServices({
      [`POST ${LOGIN}`]: () => ({ status: 200, data: { accessToken: 't2' } }),
      [`GET ${ME}`]: meOk,
    });
    const outcome = await services.session.signIn({
      email: TEST_USER.email,
      password: 'pw',
      rememberMe: false,
      turnstileToken: 'check-token',
    });
    expect(outcome).toEqual({ kind: 'signed-in', accessToken: 't2' });
    expect(services.store.getState().auth.status).toBe('authenticated');
  });

  it('stores nothing when login asks for 2FA', async () => {
    const { api, services } = createTestServices({
      [`POST ${LOGIN}`]: () => ({
        status: 200,
        data: { requires2FA: true, tempToken: 'temp', methods: ['totp'] },
      }),
    });
    const outcome = await services.session.signIn({
      email: TEST_USER.email,
      password: 'pw',
      rememberMe: false,
      turnstileToken: 'check-token',
    });
    expect(outcome).toEqual({
      kind: 'two-factor-required',
      tempToken: 'temp',
      methods: ['totp'],
    });
    // The temp token stays with the caller, never in the store.
    expect(JSON.stringify(services.store.getState())).not.toContain('temp');
    expect(services.store.getState().auth.accessToken).toBeNull();
    expect(api.callsTo(`GET ${ME}`)).toHaveLength(0);
  });

  it('completes a 2FA sign-in with the code, then loads /me', async () => {
    const { api, services } = createTestServices({
      [`POST ${VERIFY}`]: () => ({ status: 200, data: { accessToken: 't3' } }),
      [`GET ${ME}`]: meOk,
    });
    await services.session.completeTwoFactor({
      tempToken: 'temp',
      code: '123456',
      turnstileToken: 'check-token',
    });
    expect(services.store.getState().auth).toMatchObject({
      status: 'authenticated',
      accessToken: 't3',
    });
    expect(api.callsTo(`POST ${VERIFY}`)[0]?.data).toBe(
      JSON.stringify({ tempToken: 'temp', code: '123456', turnstileToken: 'check-token' }),
    );
  });

  it('signs out and clears the session even when logout fails', async () => {
    const { api, services } = createTestServices({
      [`POST ${REFRESH}`]: () => ({ status: 200, data: { accessToken: 't1' } }),
      [`GET ${ME}`]: meOk,
      [`POST ${LOGOUT}`]: () => 'network-error',
    });
    await services.session.restore();
    const clear = vi.spyOn(services.queryClient, 'clear');
    await services.session.signOut();
    expect(api.callsTo(`POST ${LOGOUT}`)).toHaveLength(1);
    expect(services.store.getState().auth.status).toBe('anonymous');
    expect(services.store.getState().auth.accessToken).toBeNull();
    expect(clear).toHaveBeenCalled();
  });

  it('ends the session when a protected call cannot be renewed', async () => {
    const { api, client, services } = createTestServices({
      [`POST ${REFRESH}`]: () => ({ status: 200, data: { accessToken: 't1' } }),
      [`GET ${ME}`]: meOk,
    });
    await services.session.restore();
    // Server-side revocation: the token and the refresh cookie are both dead.
    api.handlers[`GET ${ME}`] = () => ({ status: 401 });
    api.handlers[`POST ${REFRESH}`] = () => ({ status: 401 });

    await expect(client.get(ME)).rejects.toMatchObject({
      response: { status: 401 },
    });
    expect(services.store.getState().auth).toEqual({
      status: 'anonymous',
      sessionKind: 'account',
      readableSubjects: [],
      accessToken: null,
      user: null,
      endNotice: null,
      endNoticeIdleSeconds: null,
    });
  });
});

describe('own role rows', () => {
  const rows = [{ subject: 'article', action: 'update', writableFields: null }];
  const editor = { ...TEST_USER, id: 'acc_editor', role: 'editor', rolePermissions: rows };

  it('reads /me once after a renewal and keeps the new rows', async () => {
    const { api, services } = createTestServices({
      [`POST ${REFRESH}`]: () => ({ status: 200, data: { accessToken: 't1' } }),
      [`GET ${ME}`]: () => ({ status: 200, data: editor }),
    });
    await services.session.restore();
    api.handlers[`GET ${ME}`] = () => ({ status: 200, data: { ...editor, rolePermissions: [] } });

    await services.session.refreshAccessToken();
    await vi.waitFor(() => expect(api.callsTo(`GET ${ME}`)).toHaveLength(2));
    await vi.waitFor(() =>
      expect(services.store.getState().auth.user?.rolePermissions).toEqual([]),
    );
    expect(api.callsTo(`GET ${ME}`)).toHaveLength(2);
  });

  it('shares one re-read between simultaneous renewals', async () => {
    const { api, services } = createTestServices({
      [`POST ${REFRESH}`]: () => ({ status: 200, data: { accessToken: 't1' } }),
      [`GET ${ME}`]: () => ({ status: 200, data: editor }),
    });
    await services.session.restore();
    await Promise.all([
      services.session.refreshAccessToken(),
      services.session.refreshAccessToken(),
    ]);
    await vi.waitFor(() => expect(api.callsTo(`GET ${ME}`)).toHaveLength(2));
  });

  it('reads nothing after a failed renewal', async () => {
    const { api, services } = createTestServices({
      [`POST ${REFRESH}`]: () => ({ status: 200, data: { accessToken: 't1' } }),
      [`GET ${ME}`]: () => ({ status: 200, data: editor }),
    });
    await services.session.restore();
    api.handlers[`POST ${REFRESH}`] = () => ({ status: 401 });
    await expect(services.session.refreshAccessToken()).rejects.toBeDefined();
    expect(api.callsTo(`GET ${ME}`)).toHaveLength(1);
  });

  it('keeps the held rows and does not loop when the re-read fails', async () => {
    const { api, services } = createTestServices({
      [`POST ${REFRESH}`]: () => ({ status: 200, data: { accessToken: 't1' } }),
      [`GET ${ME}`]: () => ({ status: 200, data: editor }),
    });
    await services.session.restore();
    api.handlers[`GET ${ME}`] = () => ({ status: 500 });
    await services.session.refreshAccessToken();
    await vi.waitFor(() => expect(api.callsTo(`GET ${ME}`)).toHaveLength(2));
    expect(services.store.getState().auth.user?.rolePermissions).toEqual(rows);
    expect(api.callsTo(`POST ${REFRESH}`)).toHaveLength(2);
  });

  it('reads nothing during a reviewer session', async () => {
    const { api, services } = createTestServices({
      [`POST ${PASS_TOKEN}`]: () => ({
        status: 200,
        data: { accessToken: 'r2', readableSubjects: ['article'] },
      }),
    });
    services.session.startReviewerSession({ accessToken: 'r1', readableSubjects: ['article'] });
    await services.session.refreshAccessToken();
    expect(api.callsTo(`GET ${ME}`)).toHaveLength(0);
  });

  it('refreshCurrentUser replaces the user with the answer', async () => {
    const { services } = createTestServices({
      [`POST ${REFRESH}`]: () => ({ status: 200, data: { accessToken: 't1' } }),
      [`GET ${ME}`]: () => ({ status: 200, data: editor }),
    });
    await services.session.restore();
    await services.session.refreshCurrentUser();
    expect(services.store.getState().auth.user?.rolePermissions).toEqual(rows);
  });

  it('drops the rows on sign-out and ignores a late answer after it', async () => {
    const gate = deferred<void>();
    const { api, services } = createTestServices({
      [`POST ${REFRESH}`]: () => ({ status: 200, data: { accessToken: 't1' } }),
      [`POST ${LOGOUT}`]: () => ({ status: 204 }),
      [`GET ${ME}`]: () => ({ status: 200, data: editor }),
    });
    await services.session.restore();
    api.handlers[`GET ${ME}`] = async () => {
      await gate.promise;
      return { status: 200, data: editor };
    };
    const reading = services.session.refreshCurrentUser();
    await services.session.signOut();
    gate.resolve();
    await reading;
    expect(services.store.getState().auth.user).toBeNull();
    expect(services.store.getState().auth.status).toBe('anonymous');
  });

  it('ignores a late answer for another account', async () => {
    const gate = deferred<void>();
    const { api, services } = createTestServices({
      [`POST ${REFRESH}`]: () => ({ status: 200, data: { accessToken: 't1' } }),
      [`GET ${ME}`]: () => ({ status: 200, data: TEST_USER }),
    });
    await services.session.restore();
    api.handlers[`GET ${ME}`] = async () => {
      await gate.promise;
      return { status: 200, data: editor };
    };
    const reading = services.session.refreshCurrentUser();
    gate.resolve();
    await reading;
    expect(services.store.getState().auth.user).toEqual(TEST_USER);
  });
});

describe('session across tabs', () => {
  it('sends one network refresh when several tabs refresh at once', async () => {
    const gate = deferred<void>();
    let issued = 0;
    const api = createFakeApi({
      [`POST ${REFRESH}`]: async () => {
        issued += 1;
        await gate.promise;
        return { status: 200, data: { accessToken: `t${issued}` } };
      },
    });
    const client = createApiClient(TEST_API_BASE_URL, {
      adapter: api.adapter,
      withCredentials: true,
    });
    const locks = fakeLocks();
    const bus = fakeBus();
    const tabs = [1, 2, 3].map(() => {
      const store = createAuthTestStore();
      const session = createSession({
        dispatch: store.dispatch,
        authApi: createAuthApi(client),
        getSessionKind: () => 'account',
        crossTab: { locks, channel: bus.channel(), lockName: 'test:refresh' },
      });
      return { store, session };
    });

    const refreshed = Promise.all(tabs.map(({ session }) => session.refreshAccessToken()));
    gate.resolve();
    expect(await refreshed).toEqual(['t1', 't1', 't1']);
    expect(api.callsTo(`POST ${REFRESH}`)).toHaveLength(1);
    for (const { store } of tabs) {
      expect(store.getState().auth.accessToken).toBe('t1');
    }
  });
});

describe('reviewer session', () => {
  const grant = {
    accessToken: 'r1',
    expiresAt: '2026-12-12T10:00:00Z',
    readableSubjects: ['media'],
  };
  const renewOk = () => ({ status: 200, data: { ...grant, accessToken: 'r2' } });

  it('starts from an entry answer without calling /auth/me', () => {
    const { api, services } = createTestServices();
    services.session.startReviewerSession(grant);
    expect(services.store.getState().auth).toEqual({
      status: 'authenticated',
      sessionKind: 'reviewer',
      readableSubjects: ['media'],
      accessToken: 'r1',
      user: null,
      endNotice: null,
      endNoticeIdleSeconds: null,
    });
    expect(api.callsTo(`GET ${ME}`)).toHaveLength(0);
  });

  it('restores from the pass after the account refresh is refused', async () => {
    const { api, services } = createTestServices({
      [`POST ${REFRESH}`]: () => ({ status: 401 }),
      [`POST ${PASS_TOKEN}`]: renewOk,
    });
    await services.session.restore();
    const state = services.store.getState().auth;
    expect([state.status, state.sessionKind, state.accessToken]).toEqual([
      'authenticated',
      'reviewer',
      'r2',
    ]);
    expect(api.callsTo(`POST ${REFRESH}`)).toHaveLength(1);
  });

  it('stays anonymous without a notice when neither the refresh cookie nor the pass is valid', async () => {
    const { services } = createTestServices({
      [`POST ${REFRESH}`]: () => ({ status: 401 }),
      [`POST ${PASS_TOKEN}`]: () => ({ status: 401 }),
    });
    await services.session.restore();
    const state = services.store.getState().auth;
    expect([state.status, state.endNotice]).toEqual(['anonymous', null]);
  });

  it('renews on a 401 through the pass with one request and never calls /auth/refresh', async () => {
    const gate = deferred<void>();
    const { api, client, services } = createTestServices({
      [`POST ${PASS_TOKEN}`]: async () => {
        await gate.promise;
        return renewOk();
      },
      'GET /documents': (config) =>
        config.headers.get('Authorization') === 'Bearer r2'
          ? { status: 200, data: { ok: true } }
          : { status: 401 },
    });
    services.session.startReviewerSession(grant);
    const calls = Promise.all([client.get('/documents'), client.get('/documents')]);
    gate.resolve();
    await calls;
    expect(api.callsTo(`POST ${PASS_TOKEN}`)).toHaveLength(1);
    expect(api.callsTo(`POST ${REFRESH}`)).toHaveLength(0);
    expect(services.store.getState().auth.accessToken).toBe('r2');
  });

  it('ends with the reviewer notice when the pass renewal is refused', async () => {
    const { client, services } = createTestServices({
      [`POST ${PASS_TOKEN}`]: () => ({ status: 401 }),
      'GET /documents': () => ({ status: 401 }),
    });
    services.session.startReviewerSession(grant);
    await expect(client.get('/documents')).rejects.toBeDefined();
    const state = services.store.getState().auth;
    expect([state.status, state.endNotice]).toEqual(['anonymous', 'reviewer-session-ended']);
  });

  it('makes no further pass request after a refused renewal and leaves no retry timer', async () => {
    vi.useFakeTimers();
    try {
      const { api, client, services } = createTestServices({
        [`POST ${PASS_TOKEN}`]: () => ({ status: 401 }),
        'GET /documents': () => ({ status: 401 }),
      });
      services.session.startReviewerSession(grant);
      await expect(client.get('/documents')).rejects.toBeDefined();
      expect(vi.getTimerCount()).toBe(0);
      await vi.advanceTimersByTimeAsync(10 * 60 * 1000);
      expect(api.callsTo(`POST ${PASS_TOKEN}`)).toHaveLength(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('shares one pass request between two simultaneous refused calls', async () => {
    const { api, client, services } = createTestServices({
      [`POST ${PASS_TOKEN}`]: () => ({ status: 401 }),
      'GET /documents': () => ({ status: 401 }),
    });
    services.session.startReviewerSession(grant);
    await Promise.allSettled([client.get('/documents'), client.get('/documents')]);
    expect(api.callsTo(`POST ${PASS_TOKEN}`)).toHaveLength(1);
  });

  it('keeps a still-valid pass signed in when the renewal has no answer, without retrying', async () => {
    const { api, client, services } = createTestServices({
      [`POST ${PASS_TOKEN}`]: () => 'network-error',
      'GET /documents': () => ({ status: 401 }),
    });
    services.session.startReviewerSession(grant);
    await expect(client.get('/documents')).rejects.toBeDefined();
    expect(services.store.getState().auth.status).toBe('authenticated');
    expect(api.callsTo(`POST ${PASS_TOKEN}`)).toHaveLength(1);
  });

  it('leaves through the pass only on sign-out, never through /auth/logout', async () => {
    const { api, services } = createTestServices({
      [`DELETE ${PASS}`]: () => ({ status: 204 }),
    });
    services.session.startReviewerSession(grant);
    await services.session.signOut();
    expect(api.callsTo(`DELETE ${PASS}`)).toHaveLength(1);
    expect(api.callsTo(`POST ${LOGOUT}`)).toHaveLength(0);
    expect(services.store.getState().auth.status).toBe('anonymous');
  });

  it('still ends the local session when leaving fails', async () => {
    const { services } = createTestServices({ [`DELETE ${PASS}`]: () => ({ status: 500 }) });
    services.session.startReviewerSession(grant);
    await services.session.signOut();
    expect(services.store.getState().auth.status).toBe('anonymous');
  });
  describe('idle end (RV-16)', () => {
    const IDLE_SECONDS = 300;
    const IDLE_MS = IDLE_SECONDS * 1000;
    /** A readable far-future expiry, so no call renews the token before it is sent. */
    const LONG_LIVED_TOKEN = `h.${btoa(JSON.stringify({ exp: 4_102_444_800 }))}.s`;
    const idleGrant = {
      ...grant,
      accessToken: LONG_LIVED_TOKEN,
      idleTimeoutSeconds: IDLE_SECONDS,
    };
    const idleAnswer = () => ({
      status: 401,
      data: { errorCode: API_ERROR_CODES.REVIEWER_SESSION_IDLE },
    });
    const authState = (services: ReturnType<typeof createTestServices>['services']) =>
      services.store.getState().auth;

    beforeEach(() => {
      vi.useFakeTimers();
    });
    afterEach(() => {
      vi.useRealTimers();
    });

    it('ends with the idle notice and the length when any call answers REVIEWER_SESSION_IDLE', async () => {
      const { client, services } = createTestServices({ 'GET /documents': idleAnswer });
      services.session.startReviewerSession(idleGrant);
      await expect(client.get('/documents')).rejects.toBeDefined();
      const state = authState(services);
      expect([state.status, state.endNotice, state.endNoticeIdleSeconds]).toEqual([
        'anonymous',
        'reviewer-session-idle',
        IDLE_SECONDS,
      ]);
    });

    it('ends with the idle notice when the pass check after the idle length answers idle', async () => {
      const { api, services } = createTestServices({ [`POST ${PASS_TOKEN}`]: idleAnswer });
      services.session.startReviewerSession(idleGrant);
      await vi.advanceTimersByTimeAsync(IDLE_MS);
      expect(api.callsTo(`POST ${PASS_TOKEN}`)).toHaveLength(1);
      const state = authState(services);
      expect([state.status, state.endNotice, state.endNoticeIdleSeconds]).toEqual([
        'anonymous',
        'reviewer-session-idle',
        IDLE_SECONDS,
      ]);
    });

    it('keeps the console when the pass is still valid, and checks again after another idle length', async () => {
      const { api, services } = createTestServices({
        [`POST ${PASS_TOKEN}`]: () => ({ status: 200, data: { ...idleGrant, accessToken: 'r2' } }),
      });
      services.session.startReviewerSession(idleGrant);
      await vi.advanceTimersByTimeAsync(IDLE_MS);
      expect(authState(services).status).toBe('authenticated');
      expect(authState(services).accessToken).toBe('r2');
      await vi.advanceTimersByTimeAsync(IDLE_MS);
      expect(api.callsTo(`POST ${PASS_TOKEN}`)).toHaveLength(2);
    });

    it('does not check the pass while requests keep going, and a pass renewal is not a request', async () => {
      const { api, client, services } = createTestServices({
        'GET /documents': () => ({ status: 200, data: {} }),
        [`POST ${PASS_TOKEN}`]: idleAnswer,
      });
      services.session.startReviewerSession(idleGrant);
      await vi.advanceTimersByTimeAsync(IDLE_MS - 1000);
      await client.get('/documents');
      await vi.advanceTimersByTimeAsync(IDLE_MS - 1000);
      expect(api.callsTo(`POST ${PASS_TOKEN}`)).toHaveLength(0);
      await vi.advanceTimersByTimeAsync(1000);
      expect(api.callsTo(`POST ${PASS_TOKEN}`)).toHaveLength(1);
    });

    it('ends with the reviewer-ended notice when the check finds the pass refused', async () => {
      const { services } = createTestServices({ [`POST ${PASS_TOKEN}`]: () => ({ status: 401 }) });
      services.session.startReviewerSession(idleGrant);
      await vi.advanceTimersByTimeAsync(IDLE_MS);
      expect(authState(services).endNotice).toBe('reviewer-session-ended');
    });

    it('keeps the session and tries again when the check has no answer', async () => {
      const { api, services } = createTestServices({
        [`POST ${PASS_TOKEN}`]: () => 'network-error',
      });
      services.session.startReviewerSession(idleGrant);
      await vi.advanceTimersByTimeAsync(IDLE_MS);
      expect(authState(services).status).toBe('authenticated');
      await vi.advanceTimersByTimeAsync(IDLE_MS);
      expect(api.callsTo(`POST ${PASS_TOKEN}`)).toHaveLength(2);
    });

    it('runs no timer for a grant without an idle length, and none after sign-out', async () => {
      const { api, services } = createTestServices({
        [`POST ${PASS_TOKEN}`]: idleAnswer,
        [`DELETE ${PASS}`]: () => ({ status: 204 }),
      });
      services.session.startReviewerSession(grant);
      await vi.advanceTimersByTimeAsync(IDLE_MS);
      services.session.startReviewerSession(idleGrant);
      await services.session.signOut();
      await vi.advanceTimersByTimeAsync(IDLE_MS);
      expect(api.callsTo(`POST ${PASS_TOKEN}`)).toHaveLength(0);
    });

    it('tells a reload with an idle pass, with no length known', async () => {
      const { services } = createTestServices({
        [`POST ${REFRESH}`]: () => ({ status: 401 }),
        [`POST ${PASS_TOKEN}`]: idleAnswer,
      });
      await services.session.restore();
      const state = authState(services);
      expect([state.endNotice, state.endNoticeIdleSeconds]).toEqual([
        'reviewer-session-idle',
        null,
      ]);
    });
  });
});
