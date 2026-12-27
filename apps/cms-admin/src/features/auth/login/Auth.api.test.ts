import { API_ENDPOINTS } from '@config/Api.endpoints';
import { createApiClient } from '@lib/Api.client';
import { createFakeApi, TEST_API_BASE_URL } from '@test/FakeApi.fixture';

import { installAuthInterceptor } from '../session/refresh/Auth.interceptor';
import { createAuthApi } from './Auth.api';

function setup() {
  const api = createFakeApi({
    [`POST ${API_ENDPOINTS.AUTH.LOGIN}`]: () => ({ status: 401 }),
    [`POST ${API_ENDPOINTS.TWO_FACTOR.VERIFY}`]: () => ({
      status: 200,
      data: { accessToken: 't' },
    }),
    [`POST ${API_ENDPOINTS.TWO_FACTOR.EMAIL_CHALLENGE}`]: () => ({ status: 202 }),
  });
  const client = createApiClient(TEST_API_BASE_URL, { adapter: api.adapter });
  const refreshAccessToken = vi.fn<() => Promise<string>>();
  const onSessionExpired = vi.fn<() => void>();
  installAuthInterceptor(client, {
    getAccessToken: () => 'held-token',
    refreshAccessToken,
    onSessionExpired,
  });
  return { api, authApi: createAuthApi(client), refreshAccessToken };
}

describe('createAuthApi', () => {
  it('sends login without a Bearer header and does not refresh on a 401', async () => {
    const { api, authApi, refreshAccessToken } = setup();
    await expect(
      authApi.login({
        email: 'a@example.com',
        password: 'wrong',
        rememberMe: false,
        turnstileToken: 'check-token',
      }),
    ).rejects.toMatchObject({ response: { status: 401 } });
    expect(api.calls).toHaveLength(1);
    expect(api.calls[0]?.headers.get('Authorization')).toBeUndefined();
    expect(refreshAccessToken).not.toHaveBeenCalled();
  });

  it('sends the human check token in the login, verify and email challenge bodies', async () => {
    const { api, authApi } = setup();
    await authApi
      .login({ email: 'a@example.com', password: 'pw', rememberMe: true, turnstileToken: 'one' })
      .catch(() => undefined);
    await authApi.verifyTwoFactor({ tempToken: 'temp', code: '123456', turnstileToken: 'two' });
    await authApi.sendLoginEmailCode({ tempToken: 'temp', turnstileToken: 'three' });

    expect(api.callsTo(`POST ${API_ENDPOINTS.AUTH.LOGIN}`)[0]?.data).toBe(
      JSON.stringify({
        email: 'a@example.com',
        password: 'pw',
        rememberMe: true,
        turnstileToken: 'one',
      }),
    );
    expect(api.callsTo(`POST ${API_ENDPOINTS.TWO_FACTOR.VERIFY}`)[0]?.data).toBe(
      JSON.stringify({ tempToken: 'temp', code: '123456', turnstileToken: 'two' }),
    );
    expect(api.callsTo(`POST ${API_ENDPOINTS.TWO_FACTOR.EMAIL_CHALLENGE}`)[0]?.data).toBe(
      JSON.stringify({ tempToken: 'temp', turnstileToken: 'three' }),
    );
  });

  describe('current user', () => {
    const avatar = { id: 'media-1', url: '/media/a.png', thumbnailUrl: '/media/a-thumb.png' };
    const account = {
      id: 'acc_owner',
      email: 'owner@domain.localhost',
      displayName: 'Mai Tran',
      role: 'owner',
      twoFactorEnabled: false,
      twoFactorMethod: null,
    };

    function setupMe(answer: object) {
      const api = createFakeApi({
        [`GET ${API_ENDPOINTS.AUTH.ME}`]: () => ({ status: 200, data: answer }),
        [`PATCH ${API_ENDPOINTS.AUTH.ME}`]: () => ({ status: 200, data: answer }),
      });
      const client = createApiClient(TEST_API_BASE_URL, { adapter: api.adapter });
      return { api, authApi: createAuthApi(client) };
    }

    it('keeps the own role rows of an answer', async () => {
      const rolePermissions = [
        { subject: 'article', action: 'update', writableFields: ['title'] },
        { subject: 'media', action: 'read', writableFields: null },
      ];
      const { authApi } = setupMe({ ...account, rolePermissions });
      await expect(authApi.me()).resolves.toMatchObject({ rolePermissions });
    });

    it('reads an answer without avatar as no avatar', async () => {
      const { authApi } = setupMe(account);
      await expect(authApi.me()).resolves.toEqual({
        ...account,
        avatar: null,
        permissions: [],
        rolePermissions: [],
      });
    });

    it('reads the avatar of the answer', async () => {
      const { authApi } = setupMe({ ...account, avatar });
      await expect(authApi.me()).resolves.toMatchObject({ avatar });
    });

    it('patches the media id and returns the user', async () => {
      const { api, authApi } = setupMe({ ...account, avatar });
      const user = await authApi.setAvatar('0b8f3c1e-6f1c-4d57-9a53-2a6f6a0c7a11');
      expect(user.avatar).toEqual(avatar);
      expect(api.calls).toHaveLength(1);
      expect(api.callsTo(`PATCH ${API_ENDPOINTS.AUTH.ME}`)).toHaveLength(1);
      expect(JSON.parse(String(api.calls[0]?.data))).toEqual({
        avatarMediaId: '0b8f3c1e-6f1c-4d57-9a53-2a6f6a0c7a11',
      });
    });

    it('removes the avatar by sending null', async () => {
      const { api, authApi } = setupMe(account);
      const user = await authApi.setAvatar(null);
      expect(user.avatar).toBeNull();
      expect(JSON.parse(String(api.calls[0]?.data))).toEqual({ avatarMediaId: null });
    });
  });
});
