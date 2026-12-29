import { API_ENDPOINTS } from '@config/Api.endpoints';
import { installAuthInterceptor } from '@features/auth/session/refresh/Auth.interceptor';
import { createApiClient } from '@lib/Api.client';
import { createFakeApi, TEST_API_BASE_URL } from '@test/FakeApi.fixture';

import { createReviewerApi } from './Reviewer.api';

const GRANT = {
  accessToken: 't',
  expiresAt: '2026-12-12T10:00:00Z',
  readableSubjects: ['media'],
  idleTimeoutSeconds: 300,
};

function setup() {
  const api = createFakeApi({
    [`GET ${API_ENDPOINTS.REVIEWER.STATUS}`]: () => ({
      status: 200,
      data: { enabled: true, isOpen: false },
    }),
    [`POST ${API_ENDPOINTS.REVIEWER.SESSIONS}`]: () => ({ status: 201, data: GRANT }),
    [`POST ${API_ENDPOINTS.REVIEWER.PASS_TOKEN}`]: () => ({ status: 401 }),
    [`DELETE ${API_ENDPOINTS.REVIEWER.PASS}`]: () => ({ status: 204 }),
  });
  const client = createApiClient(TEST_API_BASE_URL, { adapter: api.adapter });
  const refreshAccessToken = vi.fn<() => Promise<string>>();
  installAuthInterceptor(client, {
    getAccessToken: () => 'held-token',
    refreshAccessToken,
    onSessionExpired: vi.fn<() => void>(),
  });
  return { api, reviewerApi: createReviewerApi(client), refreshAccessToken };
}

describe('createReviewerApi', () => {
  it('reads the status as { enabled, isOpen }', async () => {
    const { reviewerApi } = setup();
    await expect(reviewerApi.getStatus()).resolves.toEqual({ enabled: true, isOpen: false });
    await expect(reviewerApi.isEnabled()).resolves.toBe(true);
  });

  it('enters with the note and token, no Bearer, and returns the grant', async () => {
    const { api, reviewerApi } = setup();
    await expect(
      reviewerApi.enter({ visitorRole: 'recruiter', note: '<p>hi</p>', turnstileToken: 'tt' }),
    ).resolves.toEqual(GRANT);
    const call = api.calls[0];
    expect(call?.headers.get('Authorization')).toBeUndefined();
    expect(call?.withCredentials).toBe(true);
  });

  it('does not refresh on a refused renewal and sends no Bearer', async () => {
    const { api, reviewerApi, refreshAccessToken } = setup();
    await expect(reviewerApi.renewPass()).rejects.toMatchObject({ response: { status: 401 } });
    expect(api.calls).toHaveLength(1);
    expect(api.calls[0]?.headers.get('Authorization')).toBeUndefined();
    expect(refreshAccessToken).not.toHaveBeenCalled();
  });

  it('leaves through the pass route with credentials and no Bearer', async () => {
    const { api, reviewerApi } = setup();
    await reviewerApi.leave();
    expect(api.calls[0]?.headers.get('Authorization')).toBeUndefined();
    expect(api.calls[0]?.withCredentials).toBe(true);
  });
});
