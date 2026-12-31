import type { IAppConfig } from '../../../config/AppConfig.setup';
import type {
  TransactionRunner,
  UnitOfWork,
} from '../../../infrastructure/database/TransactionRunner.port';
import type { AuditEntry } from '../domain/AuditActor.rules';
import type { AuditLogFilter } from '../domain/AuditLogQuery.rules';
import { AUDIT_LOG_RETENTION_BATCH_SIZE } from '../domain/SecurityAudit.constants';
import { AuditLogsService, type AuditLogRecord, type AuditLogStore } from './AuditLogs.service';
import type { SecurityAuditService } from './SecurityAudit.service';

const FILTER: AuditLogFilter = { reviewerOnly: false, page: 2, pageSize: 5 };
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
    ip: null,
    failureReason: null,
    metadata: {},
    ...overrides,
  };
}

const RETENTION_DAYS = 30;
const CONFIG = { auditLog: { retentionDays: RETENTION_DAYS } } as IAppConfig;

function setup(rows: readonly AuditLogRecord[] = [], expiredBatches: readonly number[] = []) {
  const batches = [...expiredBatches];
  const events: string[] = [];
  const unit = { afterCommit: jest.fn() } as UnitOfWork;
  const entries: AuditEntry[] = [];
  const findPage = jest.fn().mockResolvedValue({ rows, total: 42 });
  const deleteExpiredBatch = jest.fn(() => Promise.resolve(batches.shift() ?? 0));
  const store: AuditLogStore = {
    findPage,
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
    service: new AuditLogsService(store, transactions, audit, CONFIG),
    deleteExpiredBatch,
    findPage,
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
    ]);
  });
});

describe('AuditLogsService.purgeRange (SA-6)', () => {
  it('deletes the range, then writes audit_log.purged in the same unit', async () => {
    const { service, events, entries } = setup();
    const result = await service.purgeRange({ type: 'account', accountId: 1 }, RANGE, {
      ip: '10.0.0.1',
    });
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
        ip: '10.0.0.1',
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
