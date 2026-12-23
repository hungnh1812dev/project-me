import { API_ERROR_CODES, API_ERROR_SOURCES, WebApiError } from '@/apis/WebApi.errors';

import { BFF_ERROR_RESPONSES, BffError, bffErrorOf, bffErrorResponse } from './Bff.errors';

describe('bffErrorResponse', () => {
  it('appends each Set-Cookie line the refusal carries', () => {
    const response = bffErrorResponse(
      new BffError('BFF_PRIVILEGED_ACCOUNT', {}, ['a=; Max-Age=0', 'b=; Max-Age=0']),
    );
    expect(response.headers.getSetCookie()).toEqual(['a=; Max-Age=0', 'b=; Max-Age=0']);
  });

  it('answers statusCode, errorCode and a fixed message, never cached', async () => {
    const response = bffErrorResponse(new BffError('BFF_INVALID_REQUEST'));
    expect(response.status).toBe(400);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({
      statusCode: 400,
      errorCode: 'BFF_INVALID_REQUEST',
      message: BFF_ERROR_RESPONSES.BFF_INVALID_REQUEST.message,
    });
  });

  it('answers BFF_NOT_FOUND with 404 and a message that names no id or type', async () => {
    const response = bffErrorResponse(new BffError('BFF_NOT_FOUND'));
    expect(response.status).toBe(404);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(await response.json()).toEqual({
      statusCode: 404,
      errorCode: 'BFF_NOT_FOUND',
      message: 'Not found.',
    });
  });

  it('adds Allow to a 405 and Retry-After to a 429', () => {
    const notAllowed = bffErrorResponse(BffError.methodNotAllowed(['GET', 'POST']));
    expect(notAllowed.status).toBe(405);
    expect(notAllowed.headers.get('allow')).toBe('GET, POST');
    const limited = bffErrorResponse(BffError.rateLimited(42));
    expect(limited.status).toBe(429);
    expect(limited.headers.get('retry-after')).toBe('42');
  });

  it('lists every code with its own error code as the key', () => {
    expect(Object.keys(BFF_ERROR_RESPONSES)).toHaveLength(16);
    expect(Object.keys(BFF_ERROR_RESPONSES).every((code) => code.startsWith('BFF_'))).toBe(true);
  });

  it('names the BFF in no refusal message a visitor can read (WEB-13)', () => {
    const messages = Object.values(BFF_ERROR_RESPONSES).map(({ message }) => message);
    expect(messages.filter((message) => /bff/i.test(message))).toEqual([]);
  });
});

describe('BffError', () => {
  it('is a WebApiError of source bff with its status and the headers and cookies of the answer', () => {
    const error = new BffError('BFF_SESSION_REQUIRED', { a: 'b' }, ['c=; Max-Age=0']);
    expect(error).toBeInstanceOf(WebApiError);
    expect(error).toMatchObject({
      source: API_ERROR_SOURCES.BFF,
      statusCode: 401,
      headers: { a: 'b' },
      setCookies: ['c=; Max-Age=0'],
    });
  });
});

describe('bffErrorOf human check answers of cms-api', () => {
  const upstream = (statusCode: number, upstreamErrorCode: string) =>
    new WebApiError({
      source: API_ERROR_SOURCES.CMS_API_REST,
      errorCode: API_ERROR_CODES.BFF.UPSTREAM_FAILED,
      statusCode,
      upstreamErrorCode,
    });

  it('maps 400 HUMAN_CHECK_FAILED and 503 HUMAN_CHECK_UNAVAILABLE', () => {
    expect(bffErrorOf(upstream(400, 'HUMAN_CHECK_FAILED'))).toMatchObject({
      errorCode: 'BFF_HUMAN_CHECK_FAILED',
      statusCode: 400,
    });
    expect(bffErrorOf(upstream(503, 'HUMAN_CHECK_UNAVAILABLE'))).toMatchObject({
      errorCode: 'BFF_HUMAN_CHECK_UNAVAILABLE',
      statusCode: 503,
    });
  });

  it('ignores the code at another status and any other upstream code', () => {
    expect(bffErrorOf(upstream(503, 'HUMAN_CHECK_FAILED')).errorCode).toBe('BFF_UPSTREAM_FAILED');
    expect(bffErrorOf(upstream(400, 'HUMAN_CHECK_UNAVAILABLE')).errorCode).toBe(
      'BFF_UPSTREAM_FAILED',
    );
    expect(bffErrorOf(upstream(400, 'AUTH_INVALID_REQUEST')).errorCode).toBe('BFF_UPSTREAM_FAILED');
  });
});

describe('bffErrorOf', () => {
  const cmsApi = (errorCode: WebApiError['errorCode'], retryAfterSeconds?: number) =>
    new WebApiError({ source: API_ERROR_SOURCES.CMS_API_REST, errorCode, retryAfterSeconds });

  it('keeps a BffError as it is', () => {
    const error = new BffError('BFF_PRIVILEGED_ACCOUNT', {}, ['x']);
    expect(bffErrorOf(error)).toBe(error);
  });

  it('maps a timeout and a rate limit, and any other failure to upstream failed', () => {
    expect(bffErrorOf(cmsApi(API_ERROR_CODES.SERVER_API.TIMEOUT)).errorCode).toBe(
      'BFF_UPSTREAM_TIMEOUT',
    );
    expect(bffErrorOf(cmsApi(API_ERROR_CODES.BFF.RATE_LIMITED, 7)).headers).toEqual({
      'retry-after': '7',
    });
    expect(bffErrorOf(cmsApi(API_ERROR_CODES.SERVER_API.NETWORK)).errorCode).toBe(
      'BFF_UPSTREAM_FAILED',
    );
    expect(bffErrorOf(new Error('boom')).errorCode).toBe('BFF_UPSTREAM_FAILED');
  });
});
