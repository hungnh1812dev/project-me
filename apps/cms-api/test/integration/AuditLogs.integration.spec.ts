import type { IAppConfig } from '../../src/config/AppConfig.setup';
import {
  openPrisma,
  type PrismaHandle,
} from '../../src/infrastructure/database/PrismaClient.adapter';
import { PrismaTransactionRunner } from '../../src/infrastructure/database/PrismaTransactionRunner.adapter';
import { PrismaAuditLogRepository } from '../../src/modules/security-audit/adapters/PrismaAuditLog.repository';
import { AuditLogsService } from '../../src/modules/security-audit/application/AuditLogs.service';
import { SecurityAuditService } from '../../src/modules/security-audit/application/SecurityAudit.service';
import type { AuditLogFilter } from '../../src/modules/security-audit/domain/AuditLogQuery.rules';
import { seedSystemRoles } from '../fixtures/Access.fixture';
import { createCoreTemplate } from '../fixtures/CoreDb.fixture';
import { startPostgres, type TestPostgres } from '../fixtures/Postgres.fixture';

const day = (n: number) => new Date(Date.UTC(2026, 10, n));
const NO_FILTER: AuditLogFilter = { reviewerOnly: false, page: 1, pageSize: 20 };

describe('AuditLogsService (Postgres 17 via Testcontainers)', () => {
  let postgres: TestPostgres;
  let db: PrismaHandle;
  let service: AuditLogsService;
  let ownerId: number;
  let tokenId: number;

  const list = (filter: Partial<AuditLogFilter> = {}) =>
    service.listPage({ ...NO_FILTER, ...filter });

  beforeAll(async () => {
    postgres = await startPostgres();
    const template = await createCoreTemplate(postgres.getConnectionUri());
    db = openPrisma(await template.fresh());
    await seedSystemRoles(db.prisma);
    const repository = new PrismaAuditLogRepository(db.prisma);
    const runner = new PrismaTransactionRunner(db.prisma, {
      info: jest.fn(),
      warn: jest.fn(),
      error: jest.fn(),
    });
    const audit = new SecurityAuditService(repository, {
      secrets: { otpPepper: undefined },
    } as unknown as IAppConfig);
    service = new AuditLogsService(repository, runner, audit);

    const owner = await db.prisma.account.create({
      data: {
        email: 'al2-owner@example.test',
        displayName: 'Ada Owner',
        status: 'active',
        role: { connect: { slug: 'owner' } },
      },
    });
    ownerId = owner.id;
    const token = await db.prisma.apiToken.create({
      data: {
        name: 'CI token',
        tokenPrefix: 'al2',
        tokenHash: 'al2-hash',
        createdById: ownerId,
        scope: {},
      },
    });
    tokenId = token.id;
  });

  afterAll(async () => {
    await db?.close();
    await postgres?.stop();
  });

  beforeEach(async () => {
    await db.prisma.auditLog.deleteMany();
  });

  it('answers an empty table with total 0 and a null oldestAt', async () => {
    const page = await list();
    expect(page.data).toEqual([]);
    expect(page.meta).toEqual({ page: 1, pageSize: 20, total: 0, oldestAt: null });
  });

  it('pages newest first, counts the filter total and keeps oldestAt whatever the filters', async () => {
    await db.prisma.auditLog.createMany({
      data: [1, 2, 3, 4, 5].map((n) => ({
        actorType: 'system' as const,
        action: n % 2 === 0 ? 'role.updated' : 'role.created',
        createdAt: day(n),
      })),
    });
    const first = await list({ pageSize: 2 });
    expect(first.data.map((row) => row.createdAt)).toEqual([day(5), day(4)]);
    expect(first.meta).toEqual({ page: 1, pageSize: 2, total: 5, oldestAt: day(1) });
    const last = await list({ pageSize: 2, page: 3 });
    expect(last.data.map((row) => row.createdAt)).toEqual([day(1)]);

    const filtered = await list({ action: 'role.updated' });
    expect(filtered.meta.total).toBe(2);
    expect(filtered.meta.oldestAt).toEqual(day(1));
  });

  it('filters by time range (inclusive), actor type and their AND', async () => {
    await db.prisma.auditLog.createMany({
      data: [
        { actorType: 'system', action: 'a.one', createdAt: day(1) },
        { actorType: 'account', actorId: ownerId, action: 'a.two', createdAt: day(2) },
        { actorType: 'system', action: 'a.three', createdAt: day(3) },
      ],
    });
    expect((await list({ from: day(2), to: day(3) })).data).toHaveLength(2);
    expect((await list({ actorType: 'system' })).meta.total).toBe(2);
    const both = await list({ actorType: 'system', from: day(2) });
    expect(both.data.map((row) => row.action)).toEqual(['a.three']);
  });

  it('limits to reviewer activity and to one reviewer session', async () => {
    await db.prisma.auditLog.createMany({
      data: [
        {
          actorType: 'account',
          action: 'reviewer.request',
          metadata: { reviewerSessionId: 's1' },
          createdAt: day(1),
        },
        {
          actorType: 'account',
          action: 'reviewer.request',
          metadata: { reviewerSessionId: 's2' },
          createdAt: day(2),
        },
        {
          actorType: 'account',
          action: 'reviewer.session_created',
          targetId: 's1',
          createdAt: day(3),
        },
        {
          actorType: 'account',
          action: 'reviewer.session_created',
          targetId: 's2',
          createdAt: day(4),
        },
        { actorType: 'system', action: 'role.created', createdAt: day(5) },
      ],
    });
    expect((await list({ reviewerOnly: true })).meta.total).toBe(4);
    const session = await list({ reviewerSessionId: 's1' });
    expect(session.data.map((row) => row.action)).toEqual([
      'reviewer.session_created',
      'reviewer.request',
    ]);
  });

  it('labels the actor: account, deleted account, token, gone token and system', async () => {
    const gone = await db.prisma.account.create({
      data: {
        email: 'al2-gone@example.test',
        displayName: 'Gone',
        status: 'active',
        role: { connect: { slug: 'admin' } },
      },
    });
    await db.prisma.auditLog.createMany({
      data: [
        { actorType: 'account', actorId: ownerId, action: 'x.account', createdAt: day(1) },
        { actorType: 'account', actorId: gone.id, action: 'x.deleted', createdAt: day(2) },
        {
          actorType: 'api_token',
          actorId: ownerId,
          action: 'x.token',
          metadata: { tokenId },
          createdAt: day(3),
        },
        {
          actorType: 'api_token',
          actorId: ownerId,
          action: 'x.gone_token',
          metadata: { tokenId: tokenId + 1000 },
          createdAt: day(4),
        },
        { actorType: 'system', action: 'x.system', createdAt: day(5) },
      ],
    });
    await db.prisma.account.delete({ where: { id: gone.id } });
    const byAction = Object.fromEntries((await list()).data.map((row) => [row.action, row.actor]));
    expect(byAction).toEqual({
      'x.account': { type: 'account', displayName: 'Ada Owner', roleName: 'Owner' },
      'x.deleted': { type: 'deleted_account' },
      'x.token': { type: 'api_token', name: 'CI token' },
      'x.gone_token': { type: 'api_token', name: null },
      'x.system': { type: 'system' },
    });
  });

  it('purges a range, keeps the rows outside it and leaves exactly one audit_log.purged row', async () => {
    await db.prisma.auditLog.createMany({
      data: [1, 2, 3, 4, 5].map((n) => ({
        actorType: 'system' as const,
        action: 'x.row',
        createdAt: day(n),
      })),
    });
    const range = { from: day(2), to: day(4) };
    await expect(service.countInRange(range)).resolves.toBe(3);
    const result = await service.purgeRange({ type: 'account', accountId: ownerId }, range, {
      ip: '10.0.0.1',
    });
    expect(result).toEqual({ deletedCount: 3 });
    const rows = await db.prisma.auditLog.findMany({ orderBy: { createdAt: 'asc' } });
    expect(rows.map((row) => row.action)).toEqual(['x.row', 'x.row', 'audit_log.purged']);
    expect(rows.filter((row) => row.createdAt < day(2) || row.createdAt > day(4))).toHaveLength(3);
    expect(rows[2]).toMatchObject({
      actorId: ownerId,
      ip: '10.0.0.1',
      metadata: { from: day(2).toISOString(), to: day(4).toISOString(), deletedCount: 3 },
    });
  });
});
