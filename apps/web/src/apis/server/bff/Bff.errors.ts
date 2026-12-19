import 'server-only';

import { API_ERROR_CODES, API_ERROR_SOURCES, WebApiError } from '@/apis/WebApi.errors';
import { HUMAN_CHECK_ERROR_CODES } from '@/config/auth/Auth.constants';
import {
  ALLOW_HEADER,
  CACHE_CONTROL_HEADER,
  CACHE_CONTROL_NO_STORE,
  HTTP_STATUS,
  RETRY_AFTER_HEADER,
  SET_COOKIE_HEADER,
} from '@/config/http/Http.constants';

/** Every refusal of the BFF (ADR 0018 section 3): one row per code. */
export const BFF_ERROR_CODES = {
  BFF_INVALID_REQUEST: {
    statusCode: HTTP_STATUS.BAD_REQUEST,
    message: 'The request is not valid.',
  },
  BFF_HUMAN_CHECK_FAILED: {
    statusCode: HTTP_STATUS.BAD_REQUEST,
    message: 'The human check failed. Try again.',
  },
  BFF_INVALID_CREDENTIALS: {
    statusCode: HTTP_STATUS.UNAUTHORIZED,
    message: 'The email or password is not correct.',
  },
  BFF_INVALID_TWO_FACTOR_CODE: {
    statusCode: HTTP_STATUS.UNAUTHORIZED,
    message: 'The verification code is not correct.',
  },
  BFF_TWO_FACTOR_EXPIRED: {
    statusCode: HTTP_STATUS.UNAUTHORIZED,
    message: 'The verification step expired. Sign in again.',
  },
  BFF_SESSION_REQUIRED: {
    statusCode: HTTP_STATUS.UNAUTHORIZED,
    message: 'Sign in to continue.',
  },
  BFF_ORIGIN_NOT_ALLOWED: {
    statusCode: HTTP_STATUS.FORBIDDEN,
    message: 'The request origin is not allowed.',
  },
  BFF_PRIVILEGED_ACCOUNT: {
    statusCode: HTTP_STATUS.FORBIDDEN,
    message: 'This account cannot sign in on the public site.',
  },
  BFF_NOT_FOUND: {
    statusCode: HTTP_STATUS.NOT_FOUND,
    message: 'Not found.',
  },
  BFF_METHOD_NOT_ALLOWED: {
    statusCode: HTTP_STATUS.METHOD_NOT_ALLOWED,
    message: 'The method is not allowed.',
  },
  BFF_BODY_TOO_LARGE: {
    statusCode: HTTP_STATUS.PAYLOAD_TOO_LARGE,
    message: 'The request body is too large.',
  },
  BFF_UNSUPPORTED_MEDIA_TYPE: {
    statusCode: HTTP_STATUS.UNSUPPORTED_MEDIA_TYPE,
    message: 'The request body must be JSON.',
  },
  BFF_RATE_LIMITED: {
    statusCode: HTTP_STATUS.TOO_MANY_REQUESTS,
    message: 'Too many requests. Try again later.',
  },
  BFF_UPSTREAM_FAILED: {
    statusCode: HTTP_STATUS.BAD_GATEWAY,
    message: 'The service could not complete the request.',
  },
  BFF_HUMAN_CHECK_UNAVAILABLE: {
    statusCode: HTTP_STATUS.SERVICE_UNAVAILABLE,
    message: 'The human check is unavailable. Try again later.',
  },
  BFF_UPSTREAM_TIMEOUT: {
    statusCode: HTTP_STATUS.GATEWAY_TIMEOUT,
    message: 'The service took too long to answer.',
  },
} as const;

export type BffErrorCode = keyof typeof BFF_ERROR_CODES;

/**
 * A refusal with a fixed code and message; nothing from the upstream ever reaches it. It is a
 * `WebApiError` of source `bff` that also carries the headers and cookies of the answer.
 */
export class BffError extends WebApiError {
  declare readonly errorCode: BffErrorCode;
  declare readonly statusCode: number;
  readonly headers: Readonly<Record<string, string>>;
  /** `Set-Cookie` lines the refusal carries (a session cleared by the refusal). */
  readonly setCookies: readonly string[];

  constructor(
    errorCode: BffErrorCode,
    headers: Record<string, string> = {},
    setCookies: readonly string[] = [],
    extra: { upstreamErrorCode?: string | undefined; retryAfterSeconds?: number | undefined } = {},
  ) {
    super({
      source: API_ERROR_SOURCES.BFF,
      errorCode,
      statusCode: BFF_ERROR_CODES[errorCode].statusCode,
      ...extra,
    });
    this.name = 'BffError';
    this.headers = headers;
    this.setCookies = setCookies;
  }

  static methodNotAllowed(allowedMethods: readonly string[]): BffError {
    return new BffError('BFF_METHOD_NOT_ALLOWED', { [ALLOW_HEADER]: allowedMethods.join(', ') });
  }

  static rateLimited(retryAfterSeconds: number): BffError {
    return new BffError(
      'BFF_RATE_LIMITED',
      { [RETRY_AFTER_HEADER]: String(retryAfterSeconds) },
      [],
      { retryAfterSeconds },
    );
  }
}

function isBffErrorCode(errorCode: string): errorCode is BffErrorCode {
  return errorCode in BFF_ERROR_CODES;
}

function humanCheckCodeOf(
  error: WebApiError,
): 'BFF_HUMAN_CHECK_FAILED' | 'BFF_HUMAN_CHECK_UNAVAILABLE' | undefined {
  const { statusCode, upstreamErrorCode } = error;
  if (
    statusCode === HTTP_STATUS.BAD_REQUEST &&
    upstreamErrorCode === HUMAN_CHECK_ERROR_CODES.FAILED
  ) {
    return 'BFF_HUMAN_CHECK_FAILED';
  }
  if (
    statusCode === HTTP_STATUS.SERVICE_UNAVAILABLE &&
    upstreamErrorCode === HUMAN_CHECK_ERROR_CODES.UNAVAILABLE
  ) {
    return 'BFF_HUMAN_CHECK_UNAVAILABLE';
  }
  return undefined;
}

/**
 * The refusal a failure answers with. A `BffError` answers as it is; a `WebApiError` of cms-api or
 * carrying a BFF code answers with it (a 429 keeps its Retry-After); cms-api's `400
 * HUMAN_CHECK_FAILED` and `503 HUMAN_CHECK_UNAVAILABLE` answer with their human-check codes; a
 * transport timeout is `BFF_UPSTREAM_TIMEOUT`; anything else is `BFF_UPSTREAM_FAILED`.
 */
export function bffErrorOf(error: unknown): BffError {
  if (error instanceof BffError) return error;
  if (!(error instanceof WebApiError)) return new BffError('BFF_UPSTREAM_FAILED');
  if (
    error.errorCode === API_ERROR_CODES.BFF.RATE_LIMITED &&
    error.retryAfterSeconds !== undefined
  ) {
    return BffError.rateLimited(error.retryAfterSeconds);
  }
  if (error.errorCode === API_ERROR_CODES.SERVER_API.TIMEOUT) {
    return new BffError('BFF_UPSTREAM_TIMEOUT');
  }
  const humanCheckCode = humanCheckCodeOf(error);
  if (humanCheckCode !== undefined) {
    return new BffError(humanCheckCode, {}, [], { upstreamErrorCode: error.upstreamErrorCode });
  }
  return new BffError(isBffErrorCode(error.errorCode) ? error.errorCode : 'BFF_UPSTREAM_FAILED');
}

/** The `{ statusCode, errorCode, message }` answer for a refusal. */
export function bffErrorResponse(error: BffError): Response {
  const { statusCode, message } = BFF_ERROR_CODES[error.errorCode];
  const response = Response.json(
    { statusCode, errorCode: error.errorCode, message },
    {
      status: statusCode,
      headers: { ...error.headers, [CACHE_CONTROL_HEADER]: CACHE_CONTROL_NO_STORE },
    },
  );
  for (const cookie of error.setCookies) response.headers.append(SET_COOKIE_HEADER, cookie);
  return response;
}
