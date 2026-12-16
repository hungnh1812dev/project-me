import type { Request, Response } from 'express';

import { ClientIpResolver } from '../../../common/http/ClientIp.resolver';
import { reviewerSessionIdle } from '../../identity';
import type { ReviewerAccessService } from '../application/ReviewerAccess.service';
import { REVIEWER_PASS_COOKIE, REVIEWER_PASS_TTL_MS } from '../domain/Reviewer.constants';
import { reviewerPassInvalid } from '../domain/ReviewerAdmission.rules';
import { setReviewerPassCookie } from './Reviewer.controller';
import { ReviewerPassController } from './ReviewerPass.controller';

const EXPECTED_OPTIONS = {
  httpOnly: true,
  secure: true,
  sameSite: 'strict',
  path: '/api/v1/reviewer',
};

function responseSpy() {
  const cookie = jest.fn();
  const clearCookie = jest.fn();
  return { res: { cookie, clearCookie } as unknown as Response, cookie, clearCookie };
}

function controllerOver(reviewer: Partial<ReviewerAccessService>) {
  const clientIp = { resolve: () => '203.0.113.9' } as unknown as ClientIpResolver;
  return new ReviewerPassController(reviewer as ReviewerAccessService, clientIp);
}

const request = (pass?: string) =>
  ({
    cookies: pass === undefined ? {} : { [REVIEWER_PASS_COOKIE.NAME]: pass },
    get: () => 'agent',
    headers: { 'user-agent': 'agent' },
  }) as unknown as Request;

describe('reviewer pass cookie', () => {
  it('is HttpOnly, Secure, SameSite=Strict, host-only, on the reviewer path, 48 h', () => {
    const { res, cookie } = responseSpy();

    setReviewerPassCookie(res, 'value');

    expect(cookie).toHaveBeenCalledWith('__Secure-abyss_reviewer', 'value', {
      ...EXPECTED_OPTIONS,
      maxAge: REVIEWER_PASS_TTL_MS,
    });
  });
});

describe('ReviewerPassController', () => {
  it('renewToken passes the cookie value on and sets no cookie', async () => {
    const renewToken = jest.fn().mockResolvedValue({
      accessToken: 'jwt',
      expiresAt: 'x',
      reviewerSessionId: 'session-1',
      reviewerAccountId: 7,
    });
    const { res, cookie, clearCookie } = responseSpy();

    await expect(controllerOver({ renewToken }).renewToken(request('value'), res)).resolves.toEqual(
      { accessToken: 'jwt', expiresAt: 'x' },
    );
    expect(renewToken).toHaveBeenCalledWith('value', '203.0.113.9', 'agent');
    expect(cookie).not.toHaveBeenCalled();
    expect(clearCookie).not.toHaveBeenCalled();
  });

  it('clears the cookie on a pass refusal and rethrows it', async () => {
    const renewToken = jest.fn().mockRejectedValue(reviewerPassInvalid());
    const { res, clearCookie } = responseSpy();

    await expect(controllerOver({ renewToken }).renewToken(request(), res)).rejects.toMatchObject({
      errorCode: 'REVIEWER_PASS_INVALID',
    });
    expect(clearCookie).toHaveBeenCalledWith('__Secure-abyss_reviewer', EXPECTED_OPTIONS);
    expect(renewToken).toHaveBeenCalledWith(undefined, '203.0.113.9', 'agent');
  });

  it('clears the cookie on an idle pass and rethrows REVIEWER_SESSION_IDLE', async () => {
    const renewToken = jest.fn().mockRejectedValue(reviewerSessionIdle());
    const { res, clearCookie } = responseSpy();

    await expect(
      controllerOver({ renewToken }).renewToken(request('v'), res),
    ).rejects.toMatchObject({ errorCode: 'REVIEWER_SESSION_IDLE' });
    expect(clearCookie).toHaveBeenCalledWith('__Secure-abyss_reviewer', EXPECTED_OPTIONS);
  });

  it('does not clear the cookie on another failure', async () => {
    const renewToken = jest.fn().mockRejectedValue(new Error('db down'));
    const { res, clearCookie } = responseSpy();

    await expect(controllerOver({ renewToken }).renewToken(request('v'), res)).rejects.toThrow(
      'db down',
    );
    expect(clearCookie).not.toHaveBeenCalled();
  });

  it('leave ends the pass and clears the cookie', async () => {
    const leave = jest.fn().mockResolvedValue(undefined);
    const { res, clearCookie } = responseSpy();

    await controllerOver({ leave }).leave(request('value'), res);

    expect(leave).toHaveBeenCalledWith('value', '203.0.113.9', 'agent');
    expect(clearCookie).toHaveBeenCalledWith('__Secure-abyss_reviewer', EXPECTED_OPTIONS);
  });

  it('leave with a refused pass clears the cookie and answers 401', async () => {
    const leave = jest.fn().mockRejectedValue(reviewerPassInvalid());
    const { res, clearCookie } = responseSpy();

    await expect(controllerOver({ leave }).leave(request('value'), res)).rejects.toMatchObject({
      errorCode: 'REVIEWER_PASS_INVALID',
    });
    expect(clearCookie).toHaveBeenCalledTimes(1);
  });
});
