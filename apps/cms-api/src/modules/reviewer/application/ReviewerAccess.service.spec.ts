import { createHash, createHmac } from 'node:crypto';

import { DOMAIN_ERROR_KINDS, DomainError } from '../../../common/errors/Domain.errors';
import type {
  TransactionRunner,
  UnitOfWork,
} from '../../../infrastructure/database/TransactionRunner.port';
import type { AccessPolicyService, AccountActor, RoleLookup, VersionCache } from '../../access';
import type { TurnstileVerifier } from '../../human-check';
import type { AccessTokenService } from '../../identity';
import type { SecurityAuditService } from '../../security-audit';
import {
  REVIEWER_ACCESS_TOKEN_TTL_MS,
  REVIEWER_MAX_SEATS,
  REVIEWER_PASS_TTL_MS,
} from '../domain/Reviewer.constants';
import type { ReviewerSeatSession } from '../domain/ReviewerAdmission.rules';
import type {
  ReviewerAccountGateway,
  ReviewerPassRecord,
  ReviewerRepository,
} from './Reviewer.port';
import { deriveReviewerIpKey, ReviewerAccessService } from './ReviewerAccess.service';
import type { ReviewerIdleService } from './ReviewerIdle.service';

const SESSION_REQUEST = { visitorRole: 'recruiter', note: '<p>hello</p>' } as const;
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
    idle?: Partial<ReviewerIdleService>;
    isFeatureEnabled?: boolean;
    readableSubjects?: string[];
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
    {
      getRolePolicy: () =>
        Promise.resolve({
          id: 1,
          slug: 'reviewer',
          rank: 20,
          isSystem: true,
          policyVersion: 1,
          permissions: [],
        }),
      ...overrides.versions,
    } as unknown as VersionCache,
    { ...overrides.audit } as SecurityAuditService,
    { ...overrides.tokens } as AccessTokenService,
    overrides.isFeatureEnabled ?? true,
    {
      readableSubjectsOf: () => Promise.resolve(overrides.readableSubjects ?? []),
    } as unknown as AccessPolicyService,
    {
      findIdBySlug: () => Promise.resolve(1),
    } as unknown as RoleLookup,
    { endIfIdle: () => Promise.resolve(true), ...overrides.idle } as ReviewerIdleService,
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
        findSeatCandidates: () => Promise.resolve([]),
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
    expect(view.expiresAt).toBe(new Date(NOW_MS + REVIEWER_ACCESS_TOKEN_TTL_MS).toISOString());
    expect(view.passValue).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(addSession).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        accountId: 5,
        visitorRole: 'recruiter',
        noteHtml: '<p>hello</p>',
      }),
    );
    const stored = addSession.mock.calls[0] as unknown as [unknown, Record<string, string>];
    expect(stored[1].ipHmac).toMatch(/^[0-9a-f]{64}$/);
    expect(stored[1].uaHmac).toMatch(/^[0-9a-f]{64}$/);
    expect(stored[1].reviewerKey).toMatch(/^[0-9a-f]{64}$/);
    expect(stored[1].passHash).toBe(createHash('sha256').update(view.passValue).digest('hex'));
    expect(stored[1].passHash).not.toBe(view.passValue);
    expect(stored[1]).toMatchObject({ expiresAt: new Date(NOW_MS + REVIEWER_PASS_TTL_MS) });
  });

  function seatedService(sessions: ReviewerSeatSession[], endSessions = jest.fn()) {
    return serviceWith({
      turnstile: CONFIGURED_TURNSTILE,
      reviewers: {
        isEnabledSharedLock: () => Promise.resolve(true),
        lockSessionCreation: () => Promise.resolve(),
        findSeatCandidates: () => Promise.resolve(sessions),
        endSessions,
        addSession: () => Promise.resolve(),
      },
      accounts: {
        createAccount: () =>
          Promise.resolve({ id: 5, documentId: 'doc', tokenVersion: 1, policyVersion: 2 }),
      },
      audit: { record: () => Promise.resolve() },
      tokens: { signReviewerSessionToken: () => 'jwt' },
    });
  }

  const heldSeat = (id: number, ipHmac = 'other'): ReviewerSeatSession => ({
    id,
    ipHmac,
    reviewerKey: `key-${id}`,
    endedAt: null,
    endReason: null,
    seatReleasedAt: null,
    lastActiveAt: new Date(NOW_MS),
  });

  it('answers 429 REVIEWER_CAPACITY_REACHED with Retry-After when 5 seats are held', async () => {
    const service = seatedService([1, 2, 3, 4, 5].map((id) => heldSeat(id)));
    const error: unknown = await service
      .createSession(SESSION_REQUEST, '203.0.113.9', 'agent')
      .catch((caught: unknown) => caught);
    expect(error).toMatchObject({
      kind: DOMAIN_ERROR_KINDS.RATE_LIMITED,
      errorCode: 'REVIEWER_CAPACITY_REACHED',
    });
    expect((error as DomainError).retryAfterSeconds).toBeGreaterThan(0);
  });

  const IP = '203.0.113.9';
  const AGENT = 'agent';
  const hmacOf = (value: string) =>
    createHmac('sha256', IP_KEY as Buffer)
      .update(value)
      .digest('hex');

  /** The session a pass belongs to, entered from `IP` with `AGENT`. */
  const passRecord = (patch: Partial<ReviewerPassRecord> = {}): ReviewerPassRecord => ({
    id: 5,
    reviewerKey: 'stored-key',
    ipHmac: hmacOf(IP),
    uaHmac: hmacOf(AGENT),
    endedAt: null,
    endReason: null,
    lastActiveAt: new Date(NOW_MS),
    expiresAt: new Date(NOW_MS + 1_000),
    accountTokenVersion: 1,
    accountId: 9,
    accountDocumentId: 'doc-9',
    policyVersion: 4,
    ...patch,
  });

  function reentryWith(
    sessions: ReviewerSeatSession[],
    pass: ReviewerPassRecord | null,
    endSessions = jest.fn(),
    record = jest.fn(() => Promise.resolve()),
    releaseSeats = jest.fn(() => Promise.resolve()),
  ) {
    return serviceWith({
      turnstile: CONFIGURED_TURNSTILE,
      reviewers: {
        findSessionByPassHash: () => Promise.resolve(pass),
        isEnabledSharedLock: () => Promise.resolve(true),
        lockSessionCreation: () => Promise.resolve(),
        findSeatCandidates: () => Promise.resolve(sessions),
        endSessions,
        releaseSeats,
        addSession: () => Promise.resolve(),
      },
      accounts: {
        createAccount: () =>
          Promise.resolve({ id: 5, documentId: 'doc', tokenVersion: 1, policyVersion: 2 }),
      },
      audit: { record },
      tokens: { signReviewerSessionToken: () => 'jwt' },
    });
  }

  it('ends the session of a usable pass and keeps its seat when the house is full', async () => {
    const endSessions = jest.fn(() =>
      Promise.resolve([{ accountId: 9, accountDocumentId: 'doc-9' }]),
    );
    const record = jest.fn(() => Promise.resolve());
    const sessions = [1, 2, 3, 4].map((id) => heldSeat(id));
    sessions.push({ ...heldSeat(5), reviewerKey: 'stored-key' });
    const releaseSeats = jest.fn(() => Promise.resolve());
    const reentry = reentryWith(sessions, passRecord(), endSessions, record, releaseSeats);

    await expect(
      reentry.createSession(SESSION_REQUEST, IP, AGENT, 'old-pass'),
    ).resolves.toMatchObject({
      accessToken: 'jwt',
    });
    expect(endSessions).toHaveBeenCalledWith(expect.anything(), [5], new Date(NOW_MS));
    expect(releaseSeats).toHaveBeenCalledWith(expect.anything(), [5], new Date(NOW_MS));
    expect(record).toHaveBeenCalledWith(expect.anything(), {
      actor: { type: 'account', accountId: 9 },
      action: 'reviewer.session_ended',
      metadata: { reviewerSessionId: 'doc-9', endedBy: 'replaced' },
    });
  });

  it.each([
    ['from another IP', { ipHmac: 'other' }],
    ['from another browser', { uaHmac: 'other' }],
    ['ended', { endedAt: new Date(NOW_MS - 1) }],
    ['past 48 h', { expiresAt: new Date(NOW_MS) }],
  ])('takes no seat over from a pass %s: 429 when the house is full', async (_name, patch) => {
    const sessions = [1, 2, 3, 4].map((id) => heldSeat(id));
    sessions.push({ ...heldSeat(5), reviewerKey: 'stored-key' });
    const reentry = reentryWith(sessions, passRecord(patch));

    await expect(
      reentry.createSession(SESSION_REQUEST, IP, AGENT, 'old-pass'),
    ).rejects.toMatchObject({
      errorCode: 'REVIEWER_CAPACITY_REACHED',
    });
  });
});

describe('ReviewerAccessService pass routes', () => {
  const IP = '203.0.113.9';
  const AGENT = 'agent';
  const hmacOf = (value: string) =>
    createHmac('sha256', IP_KEY as Buffer)
      .update(value)
      .digest('hex');
  const pass = (patch: Partial<ReviewerPassRecord> = {}): ReviewerPassRecord => ({
    id: 5,
    reviewerKey: 'k',
    ipHmac: hmacOf(IP),
    uaHmac: hmacOf(AGENT),
    endedAt: null,
    endReason: null,
    lastActiveAt: new Date(NOW_MS),
    expiresAt: new Date(NOW_MS + 1_000),
    accountTokenVersion: 1,
    accountId: 9,
    accountDocumentId: 'doc-9',
    policyVersion: 4,
    ...patch,
  });
  const refusal = { kind: DOMAIN_ERROR_KINDS.UNAUTHENTICATED, errorCode: 'REVIEWER_PASS_INVALID' };

  function passService(record: ReviewerPassRecord | null, isEnabled = true) {
    const endIfIdle = jest.fn(() => Promise.resolve(true));
    const endSessions = jest.fn(() =>
      Promise.resolve([{ accountId: 9, accountDocumentId: 'doc-9' }]),
    );
    const recordAudit = jest.fn(() => Promise.resolve());
    const revokeAccountSessions = jest.fn(() => Promise.resolve());
    const invalidateAccount = jest.fn();
    const signed = jest.fn(() => 'jwt');
    const findSessionByPassHash = jest.fn(() => Promise.resolve(record));
    const service = serviceWith({
      reviewers: {
        findSessionByPassHash,
        isEnabled: () => Promise.resolve(isEnabled),
        endSessions,
      },
      idle: { endIfIdle },
      audit: { record: recordAudit },
      accounts: { revokeAccountSessions },
      versions: { invalidateAccount },
      tokens: { signReviewerSessionToken: signed },
      readableSubjects: ['article', 'media'],
    });
    return {
      service,
      endIfIdle,
      endSessions,
      recordAudit,
      revokeAccountSessions,
      invalidateAccount,
      signed,
      findSessionByPassHash,
    };
  }

  it('renews a 15-minute token for a usable pass and does not count as activity (D32)', async () => {
    const { service, endIfIdle, signed, findSessionByPassHash } = passService(pass());

    await expect(service.renewToken('value', IP, AGENT)).resolves.toEqual({
      accessToken: 'jwt',
      expiresAt: new Date(NOW_MS + REVIEWER_ACCESS_TOKEN_TTL_MS).toISOString(),
      readableSubjects: ['article', 'media'],
      idleTimeoutSeconds: 300,
    });
    expect(endIfIdle).not.toHaveBeenCalled();
    expect(signed).toHaveBeenCalledWith({ sub: 'doc-9', tv: 1, pv: 4 });
    expect(findSessionByPassHash).toHaveBeenCalledWith(
      createHash('sha256').update('value').digest('hex'),
    );
  });

  it.each([
    ['no cookie', undefined, pass()],
    ['an unknown pass', 'value', null],
    ['an ended pass', 'value', pass({ endedAt: new Date(NOW_MS - 1) })],
    ['a pass past 48 h', 'value', pass({ expiresAt: new Date(NOW_MS) })],
    ['another IP', 'value', pass({ ipHmac: 'other' })],
    ['another browser', 'value', pass({ uaHmac: 'other' })],
    ['a revoked account', 'value', pass({ accountTokenVersion: 2 })],
  ])('refuses %s with 401 REVIEWER_PASS_INVALID and renews nothing', async (_n, value, record) => {
    const { service, endIfIdle, signed } = passService(record);

    await expect(service.renewToken(value, IP, AGENT)).rejects.toMatchObject(refusal);
    expect(endIfIdle).not.toHaveBeenCalled();
    expect(signed).not.toHaveBeenCalled();
  });

  const idleRefusal = {
    kind: DOMAIN_ERROR_KINDS.UNAUTHENTICATED,
    errorCode: 'REVIEWER_SESSION_IDLE',
  };
  const IDLE_MS = 300_000;

  it('a renewal just over the idle length ends the open session and answers 401 REVIEWER_SESSION_IDLE', async () => {
    const { service, endIfIdle, signed } = passService(
      pass({ lastActiveAt: new Date(NOW_MS - IDLE_MS), expiresAt: new Date(NOW_MS + 60_000) }),
    );

    await expect(service.renewToken('value', IP, AGENT)).rejects.toMatchObject(idleRefusal);
    expect(endIfIdle).toHaveBeenCalledWith(5, 'request');
    expect(signed).not.toHaveBeenCalled();
  });

  it('a renewal just under the idle length still renews', async () => {
    const { service, endIfIdle } = passService(
      pass({ lastActiveAt: new Date(NOW_MS - IDLE_MS + 1), expiresAt: new Date(NOW_MS + 60_000) }),
    );

    await expect(service.renewToken('value', IP, AGENT)).resolves.toMatchObject({
      accessToken: 'jwt',
    });
    expect(endIfIdle).not.toHaveBeenCalled();
  });

  it('a renewal of a session the job already ended idle answers REVIEWER_SESSION_IDLE', async () => {
    const { service } = passService(
      pass({
        endedAt: new Date(NOW_MS - 1_000),
        endReason: 'idle',
        accountTokenVersion: 2,
        lastActiveAt: new Date(NOW_MS - IDLE_MS - 1_000),
      }),
    );

    await expect(service.renewToken('value', IP, AGENT)).rejects.toMatchObject(idleRefusal);
  });

  it.each([
    ['another IP', { ipHmac: 'other' }],
    ['another browser', { uaHmac: 'other' }],
    ['a pass past 48 h', { expiresAt: new Date(NOW_MS) }],
  ])('an idle pass of %s gets the plain refusal, never the idle answer', async (_n, patch) => {
    const { service, endIfIdle } = passService(
      pass({ endedAt: new Date(NOW_MS - 1_000), endReason: 'idle', ...patch }),
    );

    await expect(service.renewToken('value', IP, AGENT)).rejects.toMatchObject(refusal);
    expect(endIfIdle).not.toHaveBeenCalled();
  });

  it('leaving with a pass past its idle moment is refused and ends nothing', async () => {
    const { service, endSessions } = passService(
      pass({ lastActiveAt: new Date(NOW_MS - IDLE_MS), expiresAt: new Date(NOW_MS + 60_000) }),
    );

    await expect(service.leave('value', IP, AGENT)).rejects.toMatchObject(refusal);
    expect(endSessions).not.toHaveBeenCalled();
  });

  it('refuses a renewal while the owner toggle is off', async () => {
    const { service } = passService(pass(), false);

    await expect(service.renewToken('value', IP, AGENT)).rejects.toMatchObject(refusal);
  });

  it('leaving ends the session, bumps the account token version and drops the cache after commit', async () => {
    const { service, endSessions, recordAudit, revokeAccountSessions, invalidateAccount } =
      passService(pass());

    await service.leave('value', IP, AGENT);

    expect(endSessions).toHaveBeenCalledWith(expect.anything(), [5], new Date(NOW_MS));
    expect(revokeAccountSessions).toHaveBeenCalledWith(expect.anything(), 9);
    expect(invalidateAccount).toHaveBeenCalledWith(9);
    expect(recordAudit).toHaveBeenCalledWith(expect.anything(), {
      actor: { type: 'account', accountId: 9 },
      action: 'reviewer.session_ended',
      metadata: { reviewerSessionId: 'doc-9', endedBy: 'left' },
    });
  });

  it('leaving a session another call already ended writes no second row', async () => {
    const { service, endSessions, recordAudit } = passService(pass());
    endSessions.mockResolvedValue([]);

    await service.leave('value', IP, AGENT);
    expect(recordAudit).not.toHaveBeenCalled();
  });

  it('leaving with a pass from another IP is refused and ends nothing', async () => {
    const { service, endSessions } = passService(pass({ ipHmac: 'other' }));

    await expect(service.leave('value', IP, AGENT)).rejects.toMatchObject(refusal);
    expect(endSessions).not.toHaveBeenCalled();
  });
});

describe('ReviewerAccessService.updateSettings', () => {
  const actor = {
    kind: 'account',
    accountId: 7,
    roleSlug: 'admin',
  } as unknown as AccountActor;

  it('drops the role and the revoked accounts from the cache only after the unit commits', async () => {
    const order: string[] = [];
    const service = serviceWith({
      reviewers: {
        isEnabled: () => Promise.resolve(true),
        saveEnabled: () => Promise.resolve(),
        releaseAllSeats: () => Promise.resolve([]),
      },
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

    await expect(service.updateSettings(actor, { enabled: false })).resolves.toEqual({
      enabled: false,
    });
    expect(order).toEqual(['audit', 'role:3', 'account:11', 'account:12']);
  });

  it('switching on revokes no session', async () => {
    const revokeAllSessions = jest.fn();
    const service = serviceWith({
      reviewers: { isEnabled: () => Promise.resolve(true), saveEnabled: () => Promise.resolve() },
      accounts: {
        bumpRolePolicyVersion: () => Promise.resolve(3),
        revokeAllSessions,
      },
      audit: { record: () => Promise.resolve() },
      versions: { invalidateRole: jest.fn() },
    });

    await service.updateSettings(actor, { enabled: true });
    expect(revokeAllSessions).not.toHaveBeenCalled();
  });

  it('switching off frees every seat at now and keeps the real end times', async () => {
    const releaseAllSeats = jest.fn(() =>
      Promise.resolve([{ accountId: 9, accountDocumentId: 'doc-9' }]),
    );
    const record = jest.fn(() => Promise.resolve());
    const service = serviceWith({
      reviewers: {
        isEnabled: () => Promise.resolve(true),
        saveEnabled: () => Promise.resolve(),
        releaseAllSeats,
      },
      accounts: {
        bumpRolePolicyVersion: () => Promise.resolve(3),
        revokeAllSessions: () => Promise.resolve([]),
      },
      audit: { record },
      versions: { invalidateRole: jest.fn() },
    });

    await service.updateSettings(actor, { enabled: false });
    const at = (releaseAllSeats.mock.calls[0] as unknown as [unknown, Date])[1];
    expect(at.getTime()).toBe(NOW_MS);
    expect(record).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        action: 'reviewer.session_ended',
        metadata: { reviewerSessionId: 'doc-9', endedBy: 'switched_off' },
      }),
    );
  });

  it('writes the changes of `enabled` with both values, and no ip', async () => {
    const record = jest.fn(() => Promise.resolve());
    const service = serviceWith({
      reviewers: {
        isEnabled: () => Promise.resolve(false),
        saveEnabled: () => Promise.resolve(),
      },
      accounts: { bumpRolePolicyVersion: () => Promise.resolve(3) },
      audit: { record },
      versions: { invalidateRole: jest.fn() },
    });

    await service.updateSettings(actor, { enabled: true });
    const entry = (record.mock.calls[0] as unknown as [unknown, Record<string, unknown>])[1];
    expect(entry.changes).toEqual([{ field: 'enabled', before: false, after: true }]);
    expect(entry).not.toHaveProperty('ip');
  });
});

describe('ReviewerAccessService.listSessions', () => {
  const at = (offsetMs: number) => new Date(NOW_MS + offsetMs);
  const record = (overrides: Record<string, unknown>) => ({
    visitorRole: 'recruiter',
    purposeTags: [],
    notes: null,
    noteHtml: '<p>hi</p>',
    userAgent: 'agent',
    createdAt: at(-1000),
    expiresAt: at(1000),
    endedAt: null,
    endReason: null,
    seatReleasedAt: null,
    lastActiveAt: at(0),
    accountDocumentId: 'doc-1',
    ...overrides,
  });

  it('returns the note, the end, the seat state and the seat counts, never an IP or key', async () => {
    const seat = (id: number): ReviewerSeatSession => ({
      id,
      ipHmac: 'ip',
      reviewerKey: 'key',
      endedAt: null,
      endReason: null,
      seatReleasedAt: null,
      lastActiveAt: at(0),
    });
    const service = serviceWith({
      reviewers: {
        listSessions: () =>
          Promise.resolve({
            total: 2,
            rows: [
              record({}),
              record({ accountDocumentId: 'doc-2', endedAt: at(-3_600_000), notes: 'old' }),
            ],
            seatCandidates: [seat(1), seat(2), seat(3)],
          }),
      },
    });
    const page = await service.listSessions({ page: 1, pageSize: 20 });
    expect(page.meta).toEqual({
      page: 1,
      pageSize: 20,
      total: 2,
      seatsInUse: 3,
      maxSeats: REVIEWER_MAX_SEATS,
    });
    expect(page.data[0]).toEqual({
      id: 'doc-1',
      note: '<p>hi</p>',
      visitorRole: 'recruiter',
      purposeTags: [],
      notes: null,
      userAgent: 'agent',
      createdAt: at(-1000).toISOString(),
      expiresAt: at(1000).toISOString(),
      endedAt: null,
      holdsSeat: true,
    });
    expect(page.data[1]).toMatchObject({
      endedAt: at(-3_600_000).toISOString(),
      notes: 'old',
      holdsSeat: false,
    });
  });
});

describe('ReviewerAccessService with the deploy switch off (ADR 0014)', () => {
  const actor = { kind: 'account', accountId: 7 } as unknown as AccountActor;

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
      untouchable('access'),
      untouchable('roles'),
      untouchable('idle'),
    );
  }

  it.each([
    ['status', (s: ReviewerAccessService) => s.status()],
    [
      'createSession',
      (s: ReviewerAccessService) => s.createSession(SESSION_REQUEST, '203.0.113.9', 'agent'),
    ],
    ['renewToken', (s: ReviewerAccessService) => s.renewToken('value', '203.0.113.9', 'agent')],
    ['leave', (s: ReviewerAccessService) => s.leave('value', '203.0.113.9', 'agent')],
    ['listSessions', (s: ReviewerAccessService) => s.listSessions({ page: 1, pageSize: 20 })],
    ['updateSettings', (s: ReviewerAccessService) => s.updateSettings(actor, { enabled: true })],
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
