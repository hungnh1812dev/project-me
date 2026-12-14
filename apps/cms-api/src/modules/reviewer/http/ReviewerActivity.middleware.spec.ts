import { EventEmitter } from 'node:events';

import { Logger } from '@nestjs/common';
import type { Request, Response } from 'express';

import type { ClientIpResolver } from '../../../common/http/ClientIp.resolver';
import { InMemoryRateLimitStore } from '../../../common/rate-limit/RateLimit.store';
import type { Clock } from '../../../common/time/Clock.service';
import type { AuthenticatedAccount } from '../../access';
import type { AccessTokenService } from '../../identity';
import type { ReviewerActivityService } from '../application/ReviewerActivity.service';
import { markValidReviewerPass, ReviewerActivityMiddleware } from './ReviewerActivity.middleware';

const SESSION_ID = '11111111-1111-4111-8111-111111111111';
const NOW_MS = 1_700_000_000_000;
const MINUTE_MS = 60_000;
const TOKEN_LIFETIME_MS = 15 * MINUTE_MS;
const REFUSED_ROWS_PER_MINUTE = 10;
const STORE_KEYS = 100;

interface SetupOptions {
  /** `exp` (epoch ms) of the signed reviewer token the request carries; none = not signed. */
  readonly refusedTokenExpiresAtMs?: number;
  readonly verifySignedReviewerToken?: () => unknown;
  readonly storeKeys?: number;
}

function setup(options: SetupOptions = {}) {
  const recordRequest = jest.fn().mockResolvedValue(undefined);
  const clock: Clock = { now: () => NOW_MS };
  const { refusedTokenExpiresAtMs } = options;
  const middleware = new ReviewerActivityMiddleware(
    {
      verifySignedReviewerToken:
        options.verifySignedReviewerToken ??
        (() =>
          refusedTokenExpiresAtMs === undefined
            ? undefined
            : { sub: SESSION_ID, expiresAtMs: refusedTokenExpiresAtMs }),
    } as unknown as AccessTokenService,
    { recordRequest } as unknown as ReviewerActivityService,
    { resolve: () => '203.0.113.9' } as unknown as ClientIpResolver,
    new InMemoryRateLimitStore(clock, options.storeKeys ?? STORE_KEYS),
    clock,
  );
  return { middleware, recordRequest };
}

/** The refused-token path awaits the rate-limit store before it records. */
const settle = () => new Promise((resolve) => setImmediate(resolve));

function account(kind: 'reviewer' | 'account'): AuthenticatedAccount {
  const actor =
    kind === 'reviewer'
      ? { kind, accountId: 5, sessionId: 9, role: {} }
      : { kind, accountId: 5, role: {} };
  return { accountId: SESSION_ID, tokenVersion: 1, policyVersion: 1, actor } as never;
}

function finish(middleware: ReviewerActivityMiddleware, req: Request, statusCode = 200): void {
  const res = Object.assign(new EventEmitter(), { statusCode }) as unknown as Response;
  const next = jest.fn();
  middleware.use(req, res, next);
  expect(next).toHaveBeenCalled();
  res.emit('finish');
}

const requestOf = (extra: Record<string, unknown>) =>
  ({ method: 'GET', headers: {}, get: () => 'agent', ...extra }) as unknown as Request;

describe('ReviewerActivityMiddleware', () => {
  it('records the reviewer actor with the pattern (prefix removed), status and client IP', () => {
    const { middleware, recordRequest } = setup();
    const route = { path: '/api/v1/documents/:slug/:documentId' };
    finish(middleware, requestOf({ user: account('reviewer'), route }), 403);
    expect(recordRequest).toHaveBeenCalledTimes(1);
    expect(recordRequest).toHaveBeenCalledWith({
      reviewer: { sessionId: SESSION_ID, accountId: 5 },
      method: 'GET',
      routePattern: '/documents/:slug/:documentId',
      status: 403,
      subject: null,
      clientIp: '203.0.113.9',
    });
  });

  it('records the fixed value unmatched, never the raw path', () => {
    const { middleware, recordRequest } = setup();
    finish(middleware, requestOf({ user: account('reviewer'), originalUrl: '/x?q=1' }), 404);
    const [record] = recordRequest.mock.calls[0] as [{ routePattern: string }];
    expect(record.routePattern).toBe('unmatched');
    expect(JSON.stringify(record)).not.toContain('q=1');
  });

  const withToken = () => requestOf({ headers: { authorization: 'Bearer refused' } });

  it('records a refused signed reviewer token within the age limit (account unknown)', async () => {
    const { middleware, recordRequest } = setup({
      refusedTokenExpiresAtMs: NOW_MS - TOKEN_LIFETIME_MS,
    });
    finish(middleware, withToken(), 401);
    await settle();
    expect(recordRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        reviewer: { sessionId: SESSION_ID, accountId: null },
        status: 401,
      }),
    );
  });

  it('records a revoked token that has not expired yet', async () => {
    const { middleware, recordRequest } = setup({ refusedTokenExpiresAtMs: NOW_MS + MINUTE_MS });
    finish(middleware, withToken(), 401);
    await settle();
    expect(recordRequest).toHaveBeenCalledTimes(1);
  });

  it('records nothing for a token more than one token lifetime past its expiry', async () => {
    const { middleware, recordRequest } = setup({
      refusedTokenExpiresAtMs: NOW_MS - TOKEN_LIFETIME_MS - 1,
    });
    finish(middleware, withToken(), 401);
    await settle();
    expect(recordRequest).not.toHaveBeenCalled();
  });

  it('records at most 10 refused-token requests per reviewer session per minute', async () => {
    const { middleware, recordRequest } = setup({ refusedTokenExpiresAtMs: NOW_MS });
    for (let i = 0; i < REFUSED_ROWS_PER_MINUTE + 3; i += 1) finish(middleware, withToken(), 401);
    await settle();
    expect(recordRequest).toHaveBeenCalledTimes(REFUSED_ROWS_PER_MINUTE);
  });

  it('treats a rate-limit store at capacity as over the limit', async () => {
    const { middleware, recordRequest } = setup({
      refusedTokenExpiresAtMs: NOW_MS,
      storeKeys: 0,
    });
    finish(middleware, withToken(), 401);
    await settle();
    expect(recordRequest).not.toHaveBeenCalled();
  });

  it('never rate-limits an authenticated reviewer', async () => {
    const { middleware, recordRequest } = setup();
    for (let i = 0; i < REFUSED_ROWS_PER_MINUTE + 1; i += 1) {
      finish(middleware, requestOf({ user: account('reviewer') }));
    }
    await settle();
    expect(recordRequest).toHaveBeenCalledTimes(REFUSED_ROWS_PER_MINUTE + 1);
  });

  it('never throws out of the finish listener; logs a fixed message', () => {
    const warn = jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
    const { middleware, recordRequest } = setup({
      verifySignedReviewerToken: () => {
        throw new Error('Unexpected token o in JSON');
      },
    });
    expect(() => finish(middleware, withToken())).not.toThrow();
    expect(recordRequest).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(warn.mock.calls)).not.toContain('JSON');
    warn.mockRestore();
  });

  it('records a request marked with a valid pass', () => {
    const { middleware, recordRequest } = setup();
    const req = requestOf({ method: 'POST', route: { path: '/api/v1/reviewer/pass/token' } });
    markValidReviewerPass(req, { sessionId: SESSION_ID, accountId: 5 });
    finish(middleware, req);
    expect(recordRequest).toHaveBeenCalledWith(
      expect.objectContaining({ method: 'POST', routePattern: '/reviewer/pass/token' }),
    );
  });

  it.each([
    ['another actor', { user: account('account') }],
    ['a forged token', { headers: { authorization: 'Bearer forged' } }],
    ['an anonymous request', {}],
  ])('records nothing for %s', (_label, extra) => {
    const { middleware, recordRequest } = setup();
    finish(middleware, requestOf(extra));
    expect(recordRequest).not.toHaveBeenCalled();
  });
});
