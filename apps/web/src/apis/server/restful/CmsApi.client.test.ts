// @vitest-environment node
import { API_ERROR_CODES, API_ERROR_SOURCES, WebApiError } from '@/apis/WebApi.errors';

import { bffErrorOf } from '../bff/Bff.errors';
import { cmsApiClient } from './CmsApi.client';
import { serverApi } from './ServerApi.client';

const PROOF_SECRET = 'p'.repeat(32);
const env = vi.hoisted(() => ({ bffProofSecret: undefined as string | undefined }));

vi.mock('../../../config/env/Server.env', () => ({
  getServerEnv: () => ({
    bffProofSecret: env.bffProofSecret,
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

async function sentBody(): Promise<unknown> {
  return JSON.parse(await lastCall().request.text());
}

/** The code the BFF answers with for the failure the call raised. */
async function errorCodeOf(promise: Promise<unknown>): Promise<string | undefined> {
  return promise.then(
    () => undefined,
    (error: unknown) => bffErrorOf(error).errorCode,
  );
}

async function failureOf(promise: Promise<unknown>): Promise<unknown> {
  return promise.catch((caught: unknown) => caught);
}

beforeEach(() => {
  env.bffProofSecret = undefined;
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('every call', () => {
  it('goes to the internal URL without following redirects, forwarding the IP once', async () => {
    answer(200, { accessToken: 'a' });
    await cmsApiClient.logIn(
      { email: 'e', password: 'p', rememberMe: false, turnstileToken: 'tt' },
      VISITOR,
    );

    const { url, init, headers } = lastCall();
    expect(url).toBe('http://api.internal/api/v1/auth/login');
    expect(lastCall().request.redirect).toBe('manual');
    expect(init).toMatchObject({ cache: 'no-store' });
    expect(headers.get('x-forwarded-for')).toBe(IP);
    expect(headers.get('cf-connecting-ip')).toBe(IP);
    expect(headers.has('cookie')).toBe(false);
  });

  it('sets the user agent, and the proof header only when the secret is set', async () => {
    answer(200, { accessToken: 'a' });
    const credentials = { email: 'e', password: 'p', rememberMe: false, turnstileToken: 'tt' };
    await cmsApiClient.logIn(credentials, { ip: IP, userAgent: 'Agent/1.0' });
    expect(lastCall().headers.get('user-agent')).toBe('Agent/1.0');
    expect(lastCall().headers.has('x-web-bff-proof')).toBe(false);

    fetchMock.mockClear();
    env.bffProofSecret = PROOF_SECRET;
    answer(200, { accessToken: 'a' });
    await cmsApiClient.logIn(credentials, VISITOR);
    expect(lastCall().headers.get('x-web-bff-proof')).toBe(PROOF_SECRET);
  });

  it('sends no forwarding header when no address is trusted', async () => {
    answer(200, { accessToken: 'a' });
    await cmsApiClient.logIn(
      { email: 'e', password: 'p', rememberMe: false, turnstileToken: 'tt' },
      { ip: undefined, userAgent: undefined },
    );
    expect(lastCall().headers.has('x-forwarded-for')).toBe(false);
  });

  it('maps a redirect, a 5xx, a network error and a timeout to fixed codes', async () => {
    answer(302, undefined, { location: 'http://elsewhere' });
    expect(await errorCodeOf(cmsApiClient.logOut('rt', VISITOR))).toBe('BFF_UPSTREAM_FAILED');
    answer(503, { message: 'db password leaked' });
    expect(await errorCodeOf(cmsApiClient.logOut('rt', VISITOR))).toBe('BFF_UPSTREAM_FAILED');
    fetchMock.mockRejectedValue(new TypeError('fetch failed'));
    expect(await errorCodeOf(cmsApiClient.logOut('rt', VISITOR))).toBe('BFF_UPSTREAM_FAILED');
  });

  it.each([
    [API_ERROR_CODES.SERVER_API.NETWORK, 'BFF_UPSTREAM_FAILED'],
    [API_ERROR_CODES.SERVER_API.TIMEOUT, 'BFF_UPSTREAM_TIMEOUT'],
    [API_ERROR_CODES.SERVER_API.REDIRECT, 'BFF_UPSTREAM_FAILED'],
    [API_ERROR_CODES.SERVER_API.INVALID_BODY, 'BFF_UPSTREAM_FAILED'],
  ])('maps the transport failure %s to %s', async (failure, mapped) => {
    vi.spyOn(serverApi, 'request').mockRejectedValue(
      new WebApiError({ source: API_ERROR_SOURCES.CMS_API_REST, errorCode: failure }),
    );
    expect(await errorCodeOf(cmsApiClient.logOut('rt', VISITOR))).toBe(mapped);
  });

  it('sends every call through serverApi.request with its method', async () => {
    const request = vi.spyOn(serverApi, 'request');
    answer(200, { status: 'ok' });
    await cmsApiClient.readLiveHealth();
    answer(204);
    await cmsApiClient.logOut('rt', VISITOR);
    expect(request.mock.calls.map(([method]) => method)).toEqual(['GET', 'POST']);
  });

  it('raises a cms-api-rest WebApiError for a 429 and the BFF answers with its Retry-After', async () => {
    answer(429, { message: 'x' }, { 'retry-after': '42' });
    const error = await failureOf(
      cmsApiClient.logIn(
        { email: 'e', password: 'p', rememberMe: false, turnstileToken: 'tt' },
        VISITOR,
      ),
    );
    expect(error).toBeInstanceOf(WebApiError);
    expect(error).toMatchObject({
      source: API_ERROR_SOURCES.CMS_API_REST,
      errorCode: 'BFF_RATE_LIMITED',
      statusCode: 429,
      retryAfterSeconds: 42,
    });
    expect(bffErrorOf(error)).toMatchObject({
      errorCode: 'BFF_RATE_LIMITED',
      headers: { 'retry-after': '42' },
    });
  });

  it('keeps the cms-api errorCode of an unexpected 4xx as upstreamErrorCode', async () => {
    answer(400, { errorCode: 'AUTH_INVALID_REQUEST' });
    const error = await failureOf(
      cmsApiClient.logIn(
        { email: 'e', password: 'p', rememberMe: false, turnstileToken: 'tt' },
        VISITOR,
      ),
    );
    expect(error).toMatchObject({
      source: API_ERROR_SOURCES.CMS_API_REST,
      statusCode: 400,
      upstreamErrorCode: 'AUTH_INVALID_REQUEST',
    });
  });
});

describe('a token that is not a valid header value', () => {
  it('is a fixed upstream failure and never reaches cms-api', async () => {
    expect(await errorCodeOf(cmsApiClient.refreshSession('bad\r\nvalue', VISITOR))).toBe(
      'BFF_UPSTREAM_FAILED',
    );
    expect(await errorCodeOf(cmsApiClient.readCurrentAccount('bad\r\nvalue', VISITOR))).toBe(
      'BFF_UPSTREAM_FAILED',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('logIn', () => {
  it('returns the access token and the refresh token from Set-Cookie by name only', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ accessToken: 'at', extra: 'dropped' }), {
        status: 200,
        headers: [
          ['set-cookie', 'other=1; Path=/'],
          ['set-cookie', '__Secure-abyss_rt=rt-1; Max-Age=900; HttpOnly; Secure'],
        ],
      }),
    );
    expect(
      await cmsApiClient.logIn(
        { email: 'e', password: 'p', rememberMe: false, turnstileToken: 'tt' },
        VISITOR,
      ),
    ).toEqual({
      kind: 'signed-in',
      accessToken: 'at',
      refreshToken: 'rt-1',
    });
  });

  it('sends rememberMe in the login body', async () => {
    answer(200, { accessToken: 'a' });
    await cmsApiClient.logIn(
      { email: 'e', password: 'p', rememberMe: true, turnstileToken: 'tt' },
      VISITOR,
    );
    expect(await sentBody()).toEqual({
      email: 'e',
      password: 'p',
      rememberMe: true,
      turnstileToken: 'tt',
    });
  });

  it('returns the second step with only the allowlisted fields', async () => {
    answer(200, { requires2FA: true, tempToken: 't', methods: ['totp'], leak: 1 });
    expect(
      await cmsApiClient.logIn(
        { email: 'e', password: 'p', rememberMe: false, turnstileToken: 'tt' },
        VISITOR,
      ),
    ).toEqual({
      kind: 'two-factor-required',
      tempToken: 't',
      methods: ['totp'],
    });
  });

  it('maps any 401 to invalid credentials and an odd answer to upstream failure', async () => {
    answer(401, { errorCode: 'ANYTHING' });
    expect(
      await errorCodeOf(
        cmsApiClient.logIn(
          { email: 'e', password: 'p', rememberMe: false, turnstileToken: 'tt' },
          VISITOR,
        ),
      ),
    ).toBe('BFF_INVALID_CREDENTIALS');
    answer(200, { nothing: true });
    expect(
      await errorCodeOf(
        cmsApiClient.logIn(
          { email: 'e', password: 'p', rememberMe: false, turnstileToken: 'tt' },
          VISITOR,
        ),
      ),
    ).toBe('BFF_UPSTREAM_FAILED');
    answer(400, { errorCode: 'AUTH_INVALID_REQUEST' });
    expect(
      await errorCodeOf(
        cmsApiClient.logIn(
          { email: 'e', password: 'p', rememberMe: false, turnstileToken: 'tt' },
          VISITOR,
        ),
      ),
    ).toBe('BFF_UPSTREAM_FAILED');
  });
});

describe('verifyTwoFactor and sendEmailChallenge', () => {
  it('returns the issued tokens', async () => {
    answer(200, { accessToken: 'at' }, { 'set-cookie': '__Secure-abyss_rt=rt-2; Path=/' });
    expect(
      await cmsApiClient.verifyTwoFactor(
        { tempToken: 't', code: '123456', turnstileToken: 'tt' },
        VISITOR,
      ),
    ).toEqual({
      accessToken: 'at',
      refreshToken: 'rt-2',
    });
  });

  it.each([
    ['AUTH_INVALID_2FA_CODE', 'BFF_INVALID_TWO_FACTOR_CODE'],
    ['AUTH_INVALID_TEMP_TOKEN', 'BFF_TWO_FACTOR_EXPIRED'],
    ['SOMETHING_ELSE', 'BFF_UPSTREAM_FAILED'],
  ])('maps the 401 code %s to %s', async (upstream, mapped) => {
    answer(401, { errorCode: upstream });
    expect(
      await errorCodeOf(
        cmsApiClient.verifyTwoFactor({ tempToken: 't', code: '1', turnstileToken: 'tt' }, VISITOR),
      ),
    ).toBe(mapped);
  });

  it('sends the email challenge and expects 202', async () => {
    answer(202);
    await expect(
      cmsApiClient.sendEmailChallenge({ tempToken: 't', turnstileToken: 'tt' }, VISITOR),
    ).resolves.toBeUndefined();
    expect(await sentBody()).toEqual({ tempToken: 't', turnstileToken: 'tt' });

    answer(401, { errorCode: 'AUTH_INVALID_TEMP_TOKEN' });
    expect(
      await errorCodeOf(
        cmsApiClient.sendEmailChallenge({ tempToken: 't', turnstileToken: 'tt' }, VISITOR),
      ),
    ).toBe('BFF_TWO_FACTOR_EXPIRED');
  });
});
