import { DOMAIN_ERROR_KINDS, DomainError } from '../../../../common/errors/Domain.errors';
import type { VersionCache } from '../../../access';
import type { ReviewerRequestVerdict } from '../Identity.port';
import { AccessSessionService } from './AccessSession.service';

const CLAIMS = { sub: 'doc-1', tv: 3, pv: 7 } as never;
const ROLE = {
  id: 2,
  slug: 'editor',
  policyVersion: 9,
  permissions: [],
} as never;

function build(overrides: {
  account?: Record<string, unknown> | null;
  role?: unknown;
  acceptsReviewerTokens?: boolean;
}) {
  const account =
    overrides.account === undefined
      ? {
          id: 1,
          tokenVersion: 3,
          status: 'active',
          isDeleted: false,
          roleId: 2,
          reviewerSessionId: null,
        }
      : overrides.account;
  const getRolePolicy = jest.fn((_roleId: number, _pv: number) =>
    Promise.resolve('role' in overrides ? overrides.role : ROLE),
  );
  const versions = {
    getAccountVersions: jest.fn(() => Promise.resolve(account)),
    getRolePolicy,
  } as unknown as VersionCache;
  return {
    service: new AccessSessionService(versions, overrides.acceptsReviewerTokens ?? true),
    getRolePolicy,
  };
}

async function kindOf(promise: Promise<unknown>): Promise<unknown> {
  const error: unknown = await promise.catch((e: unknown) => e);
  return error instanceof DomainError ? error.kind : error;
}

describe('AccessSessionService.authenticate', () => {
  it('returns the account with the role policy version, which may be newer than the token pv', async () => {
    const { service } = build({});
    const result = await service.authenticate(CLAIMS);
    expect(result).toMatchObject({
      accountId: 'doc-1',
      tokenVersion: 3,
      policyVersion: 9,
    });
  });

  it.each([
    ['an unknown account', { account: null }],
    ['a stale token version', { account: { tokenVersion: 4 } }],
    ['an inactive account', { account: { status: 'invited' } }],
    ['a deleted account', { account: { isDeleted: true } }],
  ])('refuses %s with 401', async (_name, overrides) => {
    const base = {
      id: 1,
      tokenVersion: 3,
      status: 'active',
      isDeleted: false,
      roleId: 2,
      reviewerSessionId: null,
    };
    const account = overrides.account === null ? null : { ...base, ...overrides.account };
    const { service } = build({ account });
    await expect(kindOf(service.authenticate(CLAIMS))).resolves.toBe(
      DOMAIN_ERROR_KINDS.UNAUTHENTICATED,
    );
  });

  it('refuses a role that no longer exists with 401', async () => {
    const { service } = build({ role: null });
    await expect(kindOf(service.authenticate(CLAIMS))).resolves.toBe(
      DOMAIN_ERROR_KINDS.UNAUTHENTICATED,
    );
  });

  it('refuses a reviewer-role account with no session row with 401', async () => {
    const { service } = build({
      role: { ...(ROLE as object), slug: 'reviewer' },
    });
    await expect(kindOf(service.authenticate(CLAIMS))).resolves.toBe(
      DOMAIN_ERROR_KINDS.UNAUTHENTICATED,
    );
  });

  describe('reviewer tokens and the deploy switch (ADR 0014)', () => {
    const REVIEWER_ROLE = { ...(ROLE as object), slug: 'reviewer' };
    const reviewerAccount = {
      id: 1,
      tokenVersion: 3,
      status: 'active',
      isDeleted: false,
      roleId: 2,
      reviewerSessionId: 5,
    };

    it('resolves a reviewer account to the reviewer actor while the switch is on', async () => {
      const { service } = build({
        account: reviewerAccount,
        role: REVIEWER_ROLE,
      });
      service.registerReviewerSessionGate({ admitRequest: () => Promise.resolve('open') });
      const { actor } = await service.authenticate(CLAIMS);
      expect(actor).toMatchObject({ kind: 'reviewer' });
    });

    it('refuses a reviewer account with 401 while the switch is off', async () => {
      const { service } = build({
        account: reviewerAccount,
        role: REVIEWER_ROLE,
        acceptsReviewerTokens: false,
      });
      await expect(kindOf(service.authenticate(CLAIMS))).resolves.toBe(
        DOMAIN_ERROR_KINDS.UNAUTHENTICATED,
      );
    });

    it('still resolves an account of another role while the switch is off', async () => {
      const { service } = build({ acceptsReviewerTokens: false });
      await expect(service.authenticate(CLAIMS)).resolves.toMatchObject({
        accountId: 'doc-1',
      });
    });
  });

  describe('reviewer session gate (RV-16, D32)', () => {
    const REVIEWER_ROLE = { ...(ROLE as object), slug: 'reviewer' };
    const reviewerAccount = {
      id: 1,
      tokenVersion: 3,
      status: 'active',
      isDeleted: false,
      roleId: 2,
      reviewerSessionId: 5,
    };
    const gateAnswering = (verdict: ReviewerRequestVerdict) => ({
      admitRequest: jest.fn(() => Promise.resolve(verdict)),
    });
    const reviewerService = () => build({ account: reviewerAccount, role: REVIEWER_ROLE }).service;
    const errorCodeOf = async (promise: Promise<unknown>) => {
      const error: unknown = await promise.catch((e: unknown) => e);
      return error instanceof DomainError ? error.errorCode : error;
    };

    it('lets an open session through and passes the session id to the gate', async () => {
      const service = reviewerService();
      const gate = gateAnswering('open');
      service.registerReviewerSessionGate(gate);

      await expect(service.authenticate(CLAIMS)).resolves.toMatchObject({
        actor: { kind: 'reviewer', sessionId: 5 },
      });
      expect(gate.admitRequest).toHaveBeenCalledWith(5);
    });

    it('answers 401 REVIEWER_SESSION_IDLE when the gate ended the session idle', async () => {
      const service = reviewerService();
      service.registerReviewerSessionGate(gateAnswering('idle'));

      const error: unknown = await service.authenticate(CLAIMS).catch((e: unknown) => e);

      expect(error).toBeInstanceOf(DomainError);
      expect((error as DomainError).kind).toBe(DOMAIN_ERROR_KINDS.UNAUTHENTICATED);
      expect((error as DomainError).errorCode).toBe('REVIEWER_SESSION_IDLE');
    });

    it('answers the plain 401 for a session that already ended', async () => {
      const service = reviewerService();
      service.registerReviewerSessionGate(gateAnswering('closed'));

      const error: unknown = await service.authenticate(CLAIMS).catch((e: unknown) => e);

      expect((error as DomainError).kind).toBe(DOMAIN_ERROR_KINDS.UNAUTHENTICATED);
      expect((error as DomainError).errorCode).not.toBe('REVIEWER_SESSION_IDLE');
    });

    it('refuses every reviewer token while no gate is registered', async () => {
      await expect(kindOf(reviewerService().authenticate(CLAIMS))).resolves.toBe(
        DOMAIN_ERROR_KINDS.UNAUTHENTICATED,
      );
      await expect(errorCodeOf(reviewerService().authenticate(CLAIMS))).resolves.not.toBe(
        'REVIEWER_SESSION_IDLE',
      );
    });

    it('asks the gate for reviewer tokens only', async () => {
      const { service } = build({});
      const gate = gateAnswering('closed');
      service.registerReviewerSessionGate(gate);

      await expect(service.authenticate(CLAIMS)).resolves.toMatchObject({ accountId: 'doc-1' });
      expect(gate.admitRequest).not.toHaveBeenCalled();
    });

    it('does not call the gate for the read-only isReviewerTokenCurrent check', async () => {
      const service = reviewerService();
      const gate = gateAnswering('closed');
      service.registerReviewerSessionGate(gate);
      const token = { sub: 'doc-1', expiresAtMs: 2, claims: CLAIMS } as never;

      await expect(service.isReviewerTokenCurrent(token, 1)).resolves.toBe(true);
      expect(gate.admitRequest).not.toHaveBeenCalled();
    });

    it('refuses a second registration', () => {
      const service = reviewerService();
      service.registerReviewerSessionGate(gateAnswering('open'));
      expect(() => service.registerReviewerSessionGate(gateAnswering('open'))).toThrow(
        'already registered',
      );
    });
  });

  it('reads the role with the token pv so a newer pv forces a re-read', async () => {
    const { service, getRolePolicy } = build({});
    await service.authenticate(CLAIMS);
    expect(getRolePolicy).toHaveBeenCalledWith(2, 7);
  });
});

describe('AccessSessionService.isReviewerTokenCurrent', () => {
  const NOW_MS = 1_700_000_000_000;
  const REVIEWER_ROLE = { ...(ROLE as object), slug: 'reviewer' };
  const REVIEWER_ACCOUNT = {
    id: 1,
    tokenVersion: 3,
    status: 'active',
    isDeleted: false,
    roleId: 2,
    reviewerSessionId: 5,
  };
  const tokenExpiringAt = (expiresAtMs: number) =>
    ({ sub: 'doc-1', expiresAtMs, claims: CLAIMS }) as never;
  const CURRENT_TOKEN = tokenExpiringAt(NOW_MS + 60_000);

  it('is true for a token that would authenticate as a reviewer, and writes nothing', async () => {
    const { service, getRolePolicy } = build({ account: REVIEWER_ACCOUNT, role: REVIEWER_ROLE });
    await expect(service.isReviewerTokenCurrent(CURRENT_TOKEN, NOW_MS)).resolves.toBe(true);
    expect(getRolePolicy).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['an expired token', { token: tokenExpiringAt(NOW_MS) }],
    ['an older token version', { account: { tokenVersion: 4 } }],
    ['an inactive account', { account: { status: 'invited' } }],
    ['a deleted account', { account: { isDeleted: true } }],
    ['the deploy switch off', { acceptsReviewerTokens: false }],
    ['no reviewer session', { account: { reviewerSessionId: null } }],
    ['a non-reviewer role', { role: ROLE }],
  ])('is false for %s', async (_name, overrides) => {
    const { token = CURRENT_TOKEN, ...rest } = overrides as {
      token?: never;
      account?: Record<string, unknown>;
      role?: unknown;
      acceptsReviewerTokens?: boolean;
    };
    const { service } = build({
      account: { ...REVIEWER_ACCOUNT, ...rest.account },
      role: rest.role ?? REVIEWER_ROLE,
      acceptsReviewerTokens: rest.acceptsReviewerTokens ?? true,
    });
    await expect(service.isReviewerTokenCurrent(token, NOW_MS)).resolves.toBe(false);
  });

  it('answers false when the lookup throws', async () => {
    const versions = {
      getAccountVersions: jest.fn(() => Promise.reject(new Error('db down'))),
      getRolePolicy: jest.fn(),
    } as unknown as VersionCache;
    const service = new AccessSessionService(versions, true);
    await expect(service.isReviewerTokenCurrent(CURRENT_TOKEN, NOW_MS)).resolves.toBe(false);
  });
});
