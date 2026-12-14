import { EventEmitter } from 'node:events';

import type { Request, Response } from 'express';

import type { ClientIpResolver } from '../../../common/http/ClientIp.resolver';
import type { AuthenticatedAccount } from '../../access';
import type { AccessTokenService } from '../../identity';
import type { ReviewerActivityService } from '../application/ReviewerActivity.service';
import { markValidReviewerPass, ReviewerActivityMiddleware } from './ReviewerActivity.middleware';

const SESSION_ID = '11111111-1111-4111-8111-111111111111';

function setup(signedSub?: string) {
  const recordRequest = jest.fn();
  const middleware = new ReviewerActivityMiddleware(
    {
      verifySignedReviewerToken: () => (signedSub === undefined ? undefined : { sub: signedSub }),
    } as unknown as AccessTokenService,
    { recordRequest } as unknown as ReviewerActivityService,
    { resolve: () => '203.0.113.9' } as unknown as ClientIpResolver,
  );
  return { middleware, recordRequest };
}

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

  it('records a signed reviewer token that did not authenticate (account unknown)', () => {
    const { middleware, recordRequest } = setup(SESSION_ID);
    finish(middleware, requestOf({ headers: { authorization: 'Bearer expired' } }), 401);
    expect(recordRequest).toHaveBeenCalledWith(
      expect.objectContaining({
        reviewer: { sessionId: SESSION_ID, accountId: null },
        status: 401,
      }),
    );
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
