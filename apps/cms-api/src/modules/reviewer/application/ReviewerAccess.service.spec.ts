import { DOMAIN_ERROR_KINDS, DomainError } from '../../../common/errors/Domain.errors';
import type {
  TransactionRunner,
  UnitOfWork,
} from '../../../infrastructure/database/TransactionRunner.port';
import type { AccountActor, VersionCache } from '../../access';
import type { TurnstileVerifier } from '../../human-check';
import type { AccessTokenService } from '../../identity';
import type { SecurityAuditService } from '../../security-audit';
import type { ReviewerAccountGateway, ReviewerRepository } from './Reviewer.port';
import { deriveReviewerIpKey, ReviewerAccessService } from './ReviewerAccess.service';

const SESSION_REQUEST = { note: '<p>hello</p>' };
const UNCONFIGURED_TURNSTILE: TurnstileVerifier = {
  isConfigured: false,
  verify: () => Promise.resolve('unavailable'),
};
const IP_KEY = deriveReviewerIpKey('p'.repeat(32));
const NOW_MS = 1_000_000;

/** Runs the work, then the after-commit callbacks, like the Prisma runner. */
const inlineRunner: TransactionRunner = {
  async run(work) {
    const callbacks: (() => void)[] = [];
    const unit: UnitOfWork = { afterCommit: (cb) => callbacks.push(cb) };
    const result = await work(unit);
    callbacks.forEach((cb) => cb());
    return result;
  },
};

function serviceWith(
  overrides: {
    reviewers?: Partial<ReviewerRepository>;
    accounts?: Partial<ReviewerAccountGateway>;
    turnstile?: TurnstileVerifier;
    tokens?: Partial<AccessTokenService>;
    versions?: Partial<VersionCache>;
    audit?: Partial<SecurityAuditService>;
    isFeatureEnabled?: boolean;
  } = {},
): ReviewerAccessService {
  return new ReviewerAccessService(
    {
      isEnabled: () => Promise.resolve(true),
      ...overrides.reviewers,
    } as ReviewerRepository,
    { ...overrides.accounts } as ReviewerAccountGateway,
    inlineRunner,
    overrides.turnstile ?? UNCONFIGURED_TURNSTILE,
    IP_KEY,
    { now: () => NOW_MS },
    { ...overrides.versions } as VersionCache,
    { ...overrides.audit } as SecurityAuditService,
    { ...overrides.tokens } as AccessTokenService,
    overrides.isFeatureEnabled ?? true,
  );
}

async function kindOf(promise: Promise<unknown>): Promise<unknown> {
  const error: unknown = await promise.catch((caught: unknown) => caught);
  return error instanceof DomainError ? error.kind : error;
}

const CONFIGURED_TURNSTILE: TurnstileVerifier = {
  isConfigured: true,
  verify: () => Promise.resolve('passed'),
};

describe('ReviewerAccessService.status', () => {
  it.each([
    ['toggle off', false, CONFIGURED_TURNSTILE, { enabled: false, isOpen: false }],
    [
      'toggle on, Turnstile missing',
      true,
      UNCONFIGURED_TURNSTILE,
      { enabled: true, isOpen: false },
    ],
    ['toggle on, configured', true, CONFIGURED_TURNSTILE, { enabled: true, isOpen: true }],
  ])('%s', async (_name, isEnabled, turnstile, expected) => {
    const service = serviceWith({
      turnstile,
      reviewers: { isEnabled: () => Promise.resolve(isEnabled) },
    });
    await expect(service.status()).resolves.toEqual(expected);
  });
});

describe('ReviewerAccessService.createSession', () => {
  it('answers unavailable when Turnstile is not configured, before any read', async () => {
    const isEnabled = jest.fn();
    const service = serviceWith({ reviewers: { isEnabled } });

    await expect(
      kindOf(service.createSession(SESSION_REQUEST, '203.0.113.9', 'agent')),
    ).resolves.toBe(DOMAIN_ERROR_KINDS.UNAVAILABLE);
    expect(isEnabled).not.toHaveBeenCalled();
  });

  it('refuses a disabled reviewer access', async () => {
    const service = serviceWith({
      turnstile: CONFIGURED_TURNSTILE,
      reviewers: { isEnabled: () => Promise.resolve(false) },
    });

    await expect(
      kindOf(service.createSession(SESSION_REQUEST, '203.0.113.9', 'agent')),
    ).resolves.toBe(DOMAIN_ERROR_KINDS.FORBIDDEN);
  });

  it('stores the sanitised note only and returns the access token', async () => {
    const addSession = jest.fn(() => Promise.resolve());
    const service = serviceWith({
      turnstile: CONFIGURED_TURNSTILE,
      reviewers: {
        isEnabled: () => Promise.resolve(true),
        isEnabledSharedLock: () => Promise.resolve(true),
        lockSessionCreation: () => Promise.resolve(),
        countActiveSessions: () => Promise.resolve(0),
        findLastSessionStartOf: () => Promise.resolve(undefined),
        addSession,
      },
      accounts: {
        createAccount: () =>
          Promise.resolve({ id: 5, documentId: 'doc', tokenVersion: 1, policyVersion: 2 }),
      },
      audit: { record: () => Promise.resolve() },
      tokens: { signReviewerSessionToken: () => 'jwt' },
    });

    const view = await service.createSession(SESSION_REQUEST, '203.0.113.9', 'agent');

    expect(view.accessToken).toBe('jwt');
    expect(addSession).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ accountId: 5, noteHtml: '<p>hello</p>' }),
    );
  });
});

describe('ReviewerAccessService.updateSettings', () => {
  const actor = {
    kind: 'account',
    accountId: 7,
    roleSlug: 'admin',
  } as unknown as AccountActor;
  const meta = { ip: '203.0.113.9' } as never;

  it('drops the role and the revoked accounts from the cache only after the unit commits', async () => {
    const order: string[] = [];
    const service = serviceWith({
      reviewers: { saveEnabled: () => Promise.resolve() },
      accounts: {
        bumpRolePolicyVersion: () => Promise.resolve(3),
        revokeAllSessions: () => Promise.resolve([11, 12]),
      },
      audit: {
        record: () => {
          order.push('audit');
          return Promise.resolve();
        },
      },
      versions: {
        invalidateRole: (id: number) => order.push(`role:${id}`),
        invalidateAccount: (id: number) => order.push(`account:${id}`),
      },
    });

    await expect(service.updateSettings(actor, { enabled: false }, meta)).resolves.toEqual({
      enabled: false,
    });
    expect(order).toEqual(['audit', 'role:3', 'account:11', 'account:12']);
  });

  it('switching on revokes no session', async () => {
    const revokeAllSessions = jest.fn();
    const service = serviceWith({
      reviewers: { saveEnabled: () => Promise.resolve() },
      accounts: {
        bumpRolePolicyVersion: () => Promise.resolve(3),
        revokeAllSessions,
      },
      audit: { record: () => Promise.resolve() },
      versions: { invalidateRole: jest.fn() },
    });

    await service.updateSettings(actor, { enabled: true }, meta);
    expect(revokeAllSessions).not.toHaveBeenCalled();
  });
});

describe('ReviewerAccessService with the deploy switch off (ADR 0014)', () => {
  const actor = { kind: 'account', accountId: 7 } as unknown as AccountActor;
  const meta = { ip: '203.0.113.9' } as never;

  /** Any method call on a collaborator means the service went past the switch. */
  function untouchable<T extends object>(name: string): T {
    return new Proxy({} as T, {
      get: (_target, property) => () => {
        throw new Error(`${name}.${String(property)} was called`);
      },
    });
  }

  function offService(): ReviewerAccessService {
    return new ReviewerAccessService(
      untouchable('reviewers'),
      untouchable('accounts'),
      untouchable('transactions'),
      untouchable('turnstile'),
      IP_KEY,
      untouchable('clock'),
      untouchable('versions'),
      untouchable('audit'),
      untouchable('tokens'),
      false,
    );
  }

  it.each([
    ['status', (s: ReviewerAccessService) => s.status()],
    [
      'createSession',
      (s: ReviewerAccessService) => s.createSession(SESSION_REQUEST, '203.0.113.9', 'agent'),
    ],
    ['listSessions', (s: ReviewerAccessService) => s.listSessions({ page: 1, pageSize: 20 })],
    [
      'updateSettings',
      (s: ReviewerAccessService) => s.updateSettings(actor, { enabled: true }, meta),
    ],
  ])('%s answers 404 REVIEWER_FEATURE_OFF and touches no collaborator', async (_name, call) => {
    const error: unknown = await call(offService()).catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(DomainError);
    expect(error).toMatchObject({
      kind: DOMAIN_ERROR_KINDS.NOT_FOUND,
      errorCode: 'REVIEWER_FEATURE_OFF',
    });
  });
});

describe('deriveReviewerIpKey', () => {
  it('is 32 bytes, stable, and absent without a pepper', () => {
    expect(IP_KEY?.length).toBe(32);
    expect(deriveReviewerIpKey('p'.repeat(32))?.equals(IP_KEY ?? Buffer.alloc(0))).toBe(true);
    expect(deriveReviewerIpKey(undefined)).toBeUndefined();
  });
});
