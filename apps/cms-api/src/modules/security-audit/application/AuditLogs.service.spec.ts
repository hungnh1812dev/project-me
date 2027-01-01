import type { IAppConfig } from '../../../config/AppConfig.setup';
import type {
  TransactionRunner,
  UnitOfWork,
} from '../../../infrastructure/database/TransactionRunner.port';
import type { AuditEntry } from '../domain/AuditActor.rules';
import type { AuditLogFilter } from '../domain/AuditLogQuery.rules';
import { AUDIT_LOG_RETENTION_BATCH_SIZE } from '../domain/SecurityAudit.constants';
import type { ActivityStatsService } from './ActivityStats.service';
import {
  AuditLogsService,
  type AuditLogRecord,
  type AuditLogStore,
  type SignInSummaryRecord,
} from './AuditLogs.service';
import type { SecurityAuditService } from './SecurityAudit.service';
import type { SignInStatsService } from './SignInStats.service';

const FILTER: AuditLogFilter = { reviewerOnly: false, failuresOnly: false, page: 2, pageSize: 5 };
const RANGE = { from: new Date('2026-12-01T00:00:00Z'), to: new Date('2026-12-02T00:00:00Z') };
const OLDEST = new Date('2026-11-20T00:00:00Z');

function record(overrides: Partial<AuditLogRecord>): AuditLogRecord {
  return {
    id: 1n,
    createdAt: RANGE.from,
    action: 'role.created',
    actorType: 'account',
    account: { displayName: 'Ada', roleName: 'Owner' },
    tokenName: null,
    subject: null,
    targetId: null,
    requestId: null,
    origin: null,
    authMethod: null,
    failureReason: null,
    userAgent: null,
    ipHash: null,
    changes: null,
    metadata: {},
    ...overrides,
  };
}

const RETENTION_DAYS = 30;
const CONFIG = { auditLog: { retentionDays: RETENTION_DAYS } } as IAppConfig;

function setup(
  rows: readonly AuditLogRecord[] = [],
  expiredBatches: readonly number[] = [],
  summaryRows: readonly SignInSummaryRecord[] = [],
) {
  const batches = [...expiredBatches];
  const events: string[] = [];
  const afterCommit: (() => void)[] = [];
  const unit: UnitOfWork = { afterCommit: (callback) => void afterCommit.push(callback) };
  const dropCached = jest.fn();
  const dropSignInStats = jest.fn();
  const entries: AuditEntry[] = [];
  const findPage = jest.fn().mockResolvedValue({ rows, total: 42 });
  const findSignInSummaryPage = jest.fn().mockResolvedValue({ rows: summaryRows, total: 7 });
  const deleteExpiredBatch = jest.fn(() => Promise.resolve(batches.shift() ?? 0));
  const store: AuditLogStore = {
    findPage,
    findSignInSummaryPage,
    oldestCreatedAt: jest.fn().mockResolvedValue(OLDEST),
    countInRange: jest.fn().mockResolvedValue(3),
    deleteRange: jest.fn((given: UnitOfWork) => {
      events.push(given === unit ? 'delete in unit' : 'delete elsewhere');
      return Promise.resolve(3);
    }),
    deleteExpiredBatch,
  };
  const transactions: TransactionRunner = { run: (work) => work(unit) };
  const audit = {
    recordStandalone: jest.fn((entry: AuditEntry) => {
      events.push('record standalone');
      entries.push(entry);
      return Promise.resolve();
    }),
    record: jest.fn((given: UnitOfWork, entry: AuditEntry) => {
      events.push(given === unit ? 'record in unit' : 'record elsewhere');
      entries.push(entry);
      return Promise.resolve();
    }),
  } as unknown as SecurityAuditService;
  return {
    service: new AuditLogsService(
      store,
      transactions,
      audit,
      CONFIG,
      {
        dropCached,
      } as unknown as ActivityStatsService,
      {
        dropCached: dropSignInStats,
      } as unknown as SignInStatsService,
    ),
    afterCommit,
    dropCached,
    dropSignInStats,
    deleteExpiredBatch,
    findPage,
    findSignInSummaryPage,
    events,
    entries,
  };
}

describe('AuditLogsService.listPage (SA-2)', () => {
  it('answers the page, the filter total and the oldest time', async () => {
    const { service, findPage } = setup([record({ id: 9n })]);
    const page = await service.listPage(FILTER);
    expect(findPage).toHaveBeenCalledWith(FILTER);
    expect(page.meta).toEqual({ page: 2, pageSize: 5, total: 42, oldestAt: OLDEST });
    expect(page.data[0]).toMatchObject({ id: '9', action: 'role.created' });
  });

  it('labels each actor kind', async () => {
    const { service } = setup([
      record({}),
      record({ account: null }),
      record({ actorType: 'api_token', account: null, tokenName: 'CI' }),
      record({ actorType: 'api_token', account: null, tokenName: null }),
      record({ actorType: 'system', account: null }),
      record({
        action: 'auth.login_failed',
        account: null,
        metadata: { reason: 'unknown_account' },
      }),
      record({
        action: 'auth.login_failed',
        account: null,
        metadata: { reason: 'bad_password' },
      }),
      record({ action: 'owner.setup_rejected', account: null }),
      record({ action: 'x.deleted', account: null }),
      record({
        action: 'reviewer.request',
        account: null,
        metadata: { reviewerSessionId: 'doc-9' },
      }),
      record({ action: 'reviewer.session_created', account: null, targetId: 'doc-9' }),
    ]);
    const { data } = await service.listPage(FILTER);
    expect(data.map((row) => row.actor)).toEqual([
      { type: 'account', displayName: 'Ada', roleName: 'Owner' },
      { type: 'deleted_account' },
      { type: 'api_token', name: 'CI' },
      { type: 'api_token', name: null },
      { type: 'system' },
      { type: 'unknown_email' },
      { type: 'deleted_account' },
      { type: 'anonymous' },
      { type: 'deleted_account' },
      { type: 'reviewer_session', sessionId: 'doc-9' },
      { type: 'reviewer_session', sessionId: 'doc-9' },
    ]);
  });
});

describe('AuditLogsService.listPage read model (SA-14)', () => {
  it('answers the context columns, the parsed browser and the changes as stored', async () => {
    const changes = [{ field: 'role', before: 'admin', after: 'editor' }];
    const { service } = setup([
      record({
        requestId: 'req-1',
        origin: 'admin',
        authMethod: 'password',
        userAgent: 'Mozilla/5.0 (Windows NT 10.0) Chrome/126.0.0.0 Safari/537.36',
        ipHash: 'a'.repeat(64),
        changes,
      }),
    ]);
    const [row] = (await service.listPage(FILTER)).data;
    expect(row).toMatchObject({
      requestId: 'req-1',
      origin: 'admin',
      authMethod: 'password',
      browser: { name: 'Chrome', version: '126.0.0.0', os: 'Windows' },
      ipHash: 'a'.repeat(64),
      changes,
    });
    expect(row).not.toHaveProperty('ip');
  });

  it('answers a null browser without a user agent', async () => {
    const { service } = setup([record({})]);
    const [row] = (await service.listPage(FILTER)).data;
    expect(row).toMatchObject({ browser: null, userAgent: null });
  });

  it.each([
    ['auth.login_succeeded', { twoFactorMethod: null }, 'password', null],
    ['auth.login_succeeded', { twoFactorMethod: 'totp' }, 'password_totp', null],
    ['auth.login_succeeded', { twoFactorMethod: 'email' }, 'password_email_otp', null],
    ['two_factor.verify_failed', { method: 'email' }, 'password_email_otp', null],
    ['auth.login_failed', { reason: 'bad_password' }, 'password', 'bad_password'],
    ['auth.reauth_failed', { reason: 'bad_code' }, null, 'bad_code'],
    ['role.created', {}, null, null],
  ])(
    'takes the method and reason of an older %s row from its metadata %j',
    async (action, metadata, authMethod, failureReason) => {
      const { service } = setup([record({ action, metadata })]);
      const [row] = (await service.listPage(FILTER)).data;
      expect([row?.authMethod, row?.failureReason]).toEqual([authMethod, failureReason]);
    },
  );

  it('prefers the columns over the metadata', async () => {
    const { service } = setup([
      record({
        action: 'auth.login_failed',
        authMethod: 'password_totp',
        failureReason: 'bad_code',
        metadata: { reason: 'bad_password' },
      }),
    ]);
    const [row] = (await service.listPage(FILTER)).data;
    expect([row?.authMethod, row?.failureReason]).toEqual(['password_totp', 'bad_code']);
  });
});

describe('AuditLogsService.purgeRange (SA-6)', () => {
  it('deletes the range, then writes audit_log.purged in the same unit', async () => {
    const { service, events, entries } = setup();
    const result = await service.purgeRange({ type: 'account', accountId: 1 }, RANGE);
    expect(result).toEqual({ deletedCount: 3 });
    expect(events).toEqual(['delete in unit', 'record in unit']);
    expect(entries).toEqual([
      {
        actor: { type: 'account', accountId: 1 },
        action: 'audit_log.purged',
        metadata: {
          from: '2026-12-01T00:00:00.000Z',
          to: '2026-12-02T00:00:00.000Z',
          deletedCount: 3,
        },
      },
    ]);
  });

  it('counts the rows of a range', async () => {
    const { service } = setup();
    await expect(service.countInRange(RANGE)).resolves.toBe(3);
  });
});

describe('AuditLogsService.purgeExpired (SA-5)', () => {
  const NOW = new Date('2026-12-14T12:00:00Z');
  const CUTOFF = new Date('2026-11-14T12:00:00Z');

  it('deletes batches until one is short, then records one system row', async () => {
    const full = AUDIT_LOG_RETENTION_BATCH_SIZE;
    const { service, deleteExpiredBatch, entries } = setup([], [full, full, 7]);
    await expect(service.purgeExpired(NOW)).resolves.toBe(2 * full + 7);
    expect(deleteExpiredBatch).toHaveBeenCalledTimes(3);
    expect(deleteExpiredBatch).toHaveBeenCalledWith(CUTOFF, full);
    expect(entries).toEqual([
      {
        actor: { type: 'system' },
        action: 'audit_log.retention_purged',
        metadata: { retentionDays: RETENTION_DAYS, deletedCount: 2 * full + 7 },
      },
    ]);
  });

  it('writes no row when nothing was deleted', async () => {
    const { service, entries } = setup();
    await expect(service.purgeExpired(NOW)).resolves.toBe(0);
    expect(entries).toEqual([]);
  });
});

describe('AuditLogsService.signInSummaryPage (SA-12)', () => {
  const COUNTS = {
    successCount: 0,
    failureCount: 1,
    failuresByReason: { unknown_account: 1 },
    methods: [],
    lastSucceededAt: null,
    lastFailedAt: RANGE.from,
    lastOrigin: 'api',
  };

  it('labels an account, an unknown email by its first 8 hash characters, and a deleted account', async () => {
    const { service, findSignInSummaryPage } = setup(
      [],
      [],
      [
        {
          ...COUNTS,
          account: { documentId: 'doc-ada', displayName: 'Ada', roleName: 'Owner' },
          emailHmac: null,
        },
        { ...COUNTS, account: null, emailHmac: `abcdef12${'0'.repeat(56)}` },
        { ...COUNTS, account: null, emailHmac: null },
      ],
    );
    const filter = { page: 3, pageSize: 5 };
    const page = await service.signInSummaryPage(filter);
    expect(findSignInSummaryPage).toHaveBeenCalledWith(filter);
    expect(page.meta).toEqual({ page: 3, pageSize: 5, total: 7 });
    expect(page.data.map((entry) => entry.actor)).toEqual([
      { type: 'account', displayName: 'Ada', roleName: 'Owner' },
      { type: 'unknown_email', emailHashPrefix: 'abcdef12' },
      { type: 'deleted_account' },
    ]);
    expect(page.data.map((entry) => entry.accountId)).toEqual(['doc-ada', null, null]);
    expect(page.data[1]).toMatchObject({ failureCount: 1, lastOrigin: 'api' });
    expect(JSON.stringify(page.data)).not.toContain('0'.repeat(10));
  });
});

describe('AuditLogsService drops the kept statistics (SA-20, SA-23)', () => {
  it('after the commit of a purge, never before', async () => {
    const { service, afterCommit, dropCached, dropSignInStats } = setup();
    await service.purgeRange({ type: 'account', accountId: 1 }, RANGE);
    expect(dropCached).not.toHaveBeenCalled();
    for (const callback of afterCommit) callback();
    expect(dropCached).toHaveBeenCalledTimes(1);
    expect(dropSignInStats).toHaveBeenCalledTimes(1);
  });

  it('after a retention run that deleted rows, and not after one that deleted none', async () => {
    const deleting = setup([], [3]);
    await deleting.service.purgeExpired(RANGE.to);
    expect(deleting.dropCached).toHaveBeenCalled();
    expect(deleting.dropSignInStats).toHaveBeenCalled();
    const idle = setup([], [0]);
    await idle.service.purgeExpired(RANGE.to);
    expect(idle.dropCached).not.toHaveBeenCalled();
    expect(idle.dropSignInStats).not.toHaveBeenCalled();
  });
});
