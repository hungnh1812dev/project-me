import { AsyncLocalStorage } from 'node:async_hooks';
import { EventEmitter } from 'node:events';

import { Logger } from '@nestjs/common';
import type { Request, Response } from 'express';

import { InMemoryRateLimitStore } from '../../../common/rate-limit/RateLimit.store';
import type { Clock } from '../../../common/time/Clock.service';
import type { AuthenticatedAccount } from '../../access';
import type { AccessSessionService, AccessTokenService } from '../../identity';
import type { AuditRequestContext } from '../../security-audit';
import type { ReviewerActivityService } from '../application/ReviewerActivity.service';
import { markValidReviewerPass, ReviewerActivityMiddleware } from './ReviewerActivity.middleware';

const SESSION_ID = '11111111-1111-4111-8111-111111111111';
const NOW_MS = 1_700_000_000_000;
const MINUTE_MS = 60_000;
const TOKEN_LIFETIME_MS = 15 * MINUTE_MS;
const REFUSED_ROWS_PER_MINUTE = 10;
const VALID_ROWS_PER_MINUTE = 150;
const STORE_KEYS = 1000;

interface SetupOptions {
  /** `exp` (epoch ms) of the signed reviewer token the request carries; none = not signed. */
  readonly refusedTokenExpiresAtMs?: number;
  readonly verifySignedReviewerToken?: () => unknown;
  readonly storeKeys?: number;
  /** What `isReviewerTokenCurrent` answers for the signed token; default revoked. */
  readonly isTokenCurrent?: boolean;
}

function newAuditContext(): AuditRequestContext {
  const storage = new AsyncLocalStorage<Parameters<AuditRequestContext['run']>[0]>();
  return {
    run: (snapshot, next) => storage.run(snapshot, next),
    current: () => storage.getStore(),
    bind: (fn) => AsyncLocalStorage.bind(fn),
  };
}

function setup(options: SetupOptions = {}) {
  const recordRequest = jest.fn().mockResolvedValue(undefined);
  const isReviewerTokenCurrent = jest.fn().mockResolvedValue(options.isTokenCurrent ?? false);
  const clock: Clock = { now: () => NOW_MS };
  const auditContext = newAuditContext();
  const { refusedTokenExpiresAtMs } = options;
  const middleware = new ReviewerActivityMiddleware(
    {
      verifySignedReviewerToken:
        options.verifySignedReviewerToken ??
        (() =>
          refusedTokenExpiresAtMs === undefined
            ? undefined
            : { sub: SESSION_ID, expiresAtMs: refusedTokenExpiresAtMs, claims: {} }),
    } as unknown as AccessTokenService,
    { isReviewerTokenCurrent } as unknown as AccessSessionService,
    { recordRequest } as unknown as ReviewerActivityService,
    auditContext,
    new InMemoryRateLimitStore(clock, options.storeKeys ?? STORE_KEYS),
    clock,
  );
  return { middleware, recordRequest, isReviewerTokenCurrent, auditContext };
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
  it('records the reviewer actor with the pattern (prefix removed) and status', async () => {
    const { middleware, recordRequest } = setup();
    const route = { path: '/api/v1/documents/:slug/:documentId' };
    finish(middleware, requestOf({ user: account('reviewer'), route }), 403);
    await settle();
    expect(recordRequest).toHaveBeenCalledTimes(1);
    expect(recordRequest).toHaveBeenCalledWith({
      reviewer: { sessionId: SESSION_ID, accountId: 5 },
      method: 'GET',
      routePattern: '/documents/:slug/:documentId',
      status: 403,
      subject: null,
    });
  });

  it('records the fixed value unmatched, never the raw path', async () => {
    const { middleware, recordRequest } = setup();
    finish(middleware, requestOf({ user: account('reviewer'), originalUrl: '/x?q=1' }), 404);
    await settle();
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

  describe('valid-token rows (150 per reviewer session per minute)', () => {
    it('records a guard reviewer actor up to the limit and drops the rest', async () => {
      const { middleware, recordRequest } = setup();
      for (let i = 0; i < VALID_ROWS_PER_MINUTE + 5; i += 1) {
        finish(middleware, requestOf({ user: account('reviewer') }));
      }
      await settle();
      expect(recordRequest).toHaveBeenCalledTimes(VALID_ROWS_PER_MINUTE);
    });

    it('drops the row when the store refuses the hit', async () => {
      const { middleware, recordRequest } = setup({ storeKeys: 0 });
      finish(middleware, requestOf({ user: account('reviewer') }));
      await settle();
      expect(recordRequest).not.toHaveBeenCalled();
    });

    it('counts a current token without a guard actor on the valid counter, not the refused one', async () => {
      const { middleware, recordRequest, isReviewerTokenCurrent } = setup({
        refusedTokenExpiresAtMs: NOW_MS + MINUTE_MS,
        isTokenCurrent: true,
      });
      for (let i = 0; i < REFUSED_ROWS_PER_MINUTE + 5; i += 1) finish(middleware, withToken(), 404);
      await settle();
      expect(isReviewerTokenCurrent).toHaveBeenCalledWith(expect.anything(), NOW_MS);
      expect(recordRequest).toHaveBeenCalledTimes(REFUSED_ROWS_PER_MINUTE + 5);
    });

    it('counts valid-pass rows on the valid counter', async () => {
      const { middleware, recordRequest } = setup();
      for (let i = 0; i < VALID_ROWS_PER_MINUTE + 5; i += 1) {
        const req = requestOf({ route: { path: '/api/v1/reviewer/pass/token' } });
        markValidReviewerPass(req, { sessionId: SESSION_ID, accountId: 5 });
        finish(middleware, req);
      }
      await settle();
      expect(recordRequest).toHaveBeenCalledTimes(VALID_ROWS_PER_MINUTE);
    });

    it('shares one valid counter between the guard actor and a current token of the session', async () => {
      const { middleware, recordRequest } = setup({
        refusedTokenExpiresAtMs: NOW_MS + MINUTE_MS,
        isTokenCurrent: true,
      });
      for (let i = 0; i < VALID_ROWS_PER_MINUTE; i += 1) {
        finish(middleware, requestOf({ user: account('reviewer') }));
      }
      finish(middleware, withToken(), 404);
      await settle();
      expect(recordRequest).toHaveBeenCalledTimes(VALID_ROWS_PER_MINUTE);
    });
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

  it('records a request marked with a valid pass', async () => {
    const { middleware, recordRequest } = setup();
    const req = requestOf({ method: 'POST', route: { path: '/api/v1/reviewer/pass/token' } });
    markValidReviewerPass(req, { sessionId: SESSION_ID, accountId: 5 });
    finish(middleware, req);
    await settle();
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

  it('records each of two overlapping requests with its own audit context', async () => {
    const { middleware, recordRequest, auditContext } = setup();
    const seen: Array<string | null | undefined> = [];
    recordRequest.mockImplementation(() => {
      seen.push(auditContext.current()?.requestId);
      return Promise.resolve();
    });
    const snapshotOf = (requestId: string) => ({
      requestId,
      userAgent: null,
      ipHash: null,
      hasWebBffProof: false,
      isAdminOriginHeader: false,
    });
    const started = ['request-a', 'request-b'].map((requestId) => {
      const res = Object.assign(new EventEmitter(), { statusCode: 200 }) as unknown as Response;
      const req = requestOf({ user: account('reviewer'), route: { path: '/api/v1/pages' } });
      auditContext.run(snapshotOf(requestId), () => middleware.use(req, res, jest.fn()));
      return res;
    });
    // Answered in reverse order, outside both contexts.
    started.reverse().forEach((res) => res.emit('finish'));
    await settle();
    expect(seen).toEqual(['request-b', 'request-a']);
  });
});
