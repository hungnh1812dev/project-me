// @vitest-environment node

import { bffErrorOf } from '../bff/Bff.errors';
import { cmsApiClient } from './CmsApi.client';
import { serverApi } from './ServerApi.client';

vi.mock('../../../config/env/Server.env', () => ({
  getServerEnv: () => ({
    appApiUrl: 'http://api.internal/api/v1',
    appApiOrigin: 'http://api.internal',
    webOrigin: 'https://site.test',
    clientIpHeader: 'cf-connecting-ip',
    revalidateOverrideSeconds: undefined,
  }),
}));

const fetchMock = vi.fn<typeof fetch>();
const IP = '203.0.113.9';
const VISITOR = { ip: IP, userAgent: undefined };

function answer(status: number, body?: unknown, headers: HeadersInit = {}) {
  fetchMock.mockResolvedValue(
    new Response(body === undefined ? null : JSON.stringify(body), { status, headers }),
  );
}

/** The call as it reaches `fetch` through `serverApi` (axios hands it a `Request` plus init). */
function lastCall(): { url: string; request: Request; init: RequestInit; headers: Headers } {
  const [request, init] = fetchMock.mock.calls[0] as [Request, RequestInit];
  return { url: request.url, request, init, headers: request.headers };
}

/** The code the BFF answers with for the failure the call raised. */
async function errorCodeOf(promise: Promise<unknown>): Promise<string | undefined> {
  return promise.then(
    () => undefined,
    (error: unknown) => bffErrorOf(error).errorCode,
  );
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('human check answers of cms-api', () => {
  const credentials = { email: 'e', password: 'p', rememberMe: false, turnstileToken: 'tt' };
  const calls = [
    ['login', () => cmsApiClient.logIn(credentials, VISITOR)],
    [
      'email challenge',
      () => cmsApiClient.sendEmailChallenge({ tempToken: 't', turnstileToken: 'tt' }, VISITOR),
    ],
    [
      'verify',
      () =>
        cmsApiClient.verifyTwoFactor({ tempToken: 't', code: '1', turnstileToken: 'tt' }, VISITOR),
    ],
  ] as const;

  it.each(calls)(
    'maps 400 HUMAN_CHECK_FAILED of %s to BFF_HUMAN_CHECK_FAILED',
    async (_name, call) => {
      answer(400, { errorCode: 'HUMAN_CHECK_FAILED' });
      expect(await errorCodeOf(call())).toBe('BFF_HUMAN_CHECK_FAILED');
    },
  );

  it.each(calls)(
    'maps 503 HUMAN_CHECK_UNAVAILABLE of %s to BFF_HUMAN_CHECK_UNAVAILABLE',
    async (_name, call) => {
      answer(503, { errorCode: 'HUMAN_CHECK_UNAVAILABLE' });
      expect(await errorCodeOf(call())).toBe('BFF_HUMAN_CHECK_UNAVAILABLE');
    },
  );

  it('keeps any other 400 or 503 an upstream failure', async () => {
    answer(400, { errorCode: 'AUTH_INVALID_REQUEST' });
    expect(await errorCodeOf(cmsApiClient.logIn(credentials, VISITOR))).toBe('BFF_UPSTREAM_FAILED');
    answer(503, { errorCode: 'SOMETHING_ELSE' });
    expect(await errorCodeOf(cmsApiClient.logIn(credentials, VISITOR))).toBe('BFF_UPSTREAM_FAILED');
  });
});

describe('refreshSession and logOut', () => {
  it('sends the refresh cookie and Origin, and returns no new token during grace', async () => {
    answer(200, { accessToken: 'at2' });
    expect(await cmsApiClient.refreshSession('rt-1', VISITOR)).toEqual({
      accessToken: 'at2',
      refreshToken: undefined,
    });
    const { headers } = lastCall();
    expect(headers.get('cookie')).toBe('__Secure-abyss_rt=rt-1');
    expect(headers.get('origin')).toBe('https://site.test');
  });

  it('returns null when the refresh token is refused', async () => {
    answer(401, { errorCode: 'AUTH_INVALID_REFRESH_TOKEN' });
    expect(await cmsApiClient.refreshSession('rt-1', VISITOR)).toBeNull();
  });

  it('logs out with the cookie and Origin and expects 204', async () => {
    answer(204);
    await cmsApiClient.logOut('rt-1', VISITOR);
    expect(lastCall().headers.get('cookie')).toBe('__Secure-abyss_rt=rt-1');
    answer(200, {});
    expect(await errorCodeOf(cmsApiClient.logOut('rt-1', VISITOR))).toBe('BFF_UPSTREAM_FAILED');
  });
});

describe('readCurrentAccount', () => {
  it('sends the Bearer token and keeps only the allowlisted fields', async () => {
    answer(200, {
      id: '1',
      email: 'a@b.c',
      displayName: 'A',
      role: 'reader',
      avatar: { url: '/m/a.webp', thumbnailUrl: '/m/a-t.webp', mediaId: 'dropped' },
      permissions: ['article:read'],
      totpSecret: 'dropped',
    });
    expect(await cmsApiClient.readCurrentAccount('at', VISITOR)).toEqual({
      id: '1',
      email: 'a@b.c',
      displayName: 'A',
      role: 'reader',
      avatar: { url: '/m/a.webp', thumbnailUrl: '/m/a-t.webp' },
      permissions: ['article:read'],
    });
    expect(lastCall().headers.get('authorization')).toBe('Bearer at');
  });

  it('reads an avatar that is missing or not { url, thumbnailUrl } as null', async () => {
    const base = { id: '1', email: 'a@b.c', displayName: 'A', role: 'reader', permissions: [] };
    for (const avatar of [undefined, null, { url: '/m/a.webp' }, '/m/a.webp']) {
      answer(200, { ...base, avatar });
      expect((await cmsApiClient.readCurrentAccount('at', VISITOR))?.avatar).toBeNull();
    }
  });

  it('returns null on 401 and fails on a malformed answer', async () => {
    answer(401, {});
    expect(await cmsApiClient.readCurrentAccount('at', VISITOR)).toBeNull();
    answer(200, { id: '1' });
    expect(await errorCodeOf(cmsApiClient.readCurrentAccount('at', VISITOR))).toBe(
      'BFF_UPSTREAM_FAILED',
    );
  });
});

describe('readLiveHealth', () => {
  it('is true only for an ok answer', async () => {
    answer(200, { status: 'ok' });
    expect(await cmsApiClient.readLiveHealth()).toBe(true);
    expect(lastCall().url).toBe('http://api.internal/health/live');
    answer(200, { status: 'degraded' });
    expect(await cmsApiClient.readLiveHealth()).toBe(false);
    answer(503, {});
    expect(await cmsApiClient.readLiveHealth()).toBe(false);
    fetchMock.mockRejectedValue(new TypeError('down'));
    expect(await cmsApiClient.readLiveHealth()).toBe(false);
  });

  it('passes timeoutMs through to serverApi only when given', async () => {
    const request = vi.spyOn(serverApi, 'request').mockResolvedValue({
      status: 200,
      headers: new Headers(),
      body: { status: 'ok' },
    });
    await cmsApiClient.readLiveHealth({ timeoutMs: 2_000 });
    expect(request.mock.calls[0]?.[2]).toMatchObject({ timeoutMs: 2_000 });
    await cmsApiClient.readLiveHealth();
    expect(request.mock.calls[1]?.[2]).not.toHaveProperty('timeoutMs');
  });
});
