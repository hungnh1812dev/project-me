import { Prisma, type PrismaClient } from '../../../generated/prisma/client';
import { PrismaTransactionRunner } from '../../../infrastructure/database/PrismaTransactionRunner.adapter';
import type { AuditEntry } from '../domain/AuditActor.rules';
import { AUDIT_FAILURE_ACTIONS } from '../domain/AuditLogQuery.rules';
import { SYSTEM_AUDIT_ROW_CONTEXT } from '../domain/AuditOrigin.rules';
import {
  AUDIT_ACTIONS,
  AUDIT_AUTH_METHODS,
  AUDIT_FAILURE_REASONS,
} from '../domain/SecurityAudit.constants';
import { PrismaAuditLogRepository } from './PrismaAuditLog.repository';

/** A Prisma stand-in whose `auditLog.create` and transactions record their rows. */
function capturingClient() {
  const rows: unknown[] = [];
  const writer = {
    auditLog: {
      create: (args: { data: unknown }) => {
        rows.push(args.data);
        return Promise.resolve(args.data);
      },
    },
  };
  return { rows, writer };
}

/** Writes `entry` the way a use case does: through a unit the runner opened. */
async function writeInUnit(entry: AuditEntry) {
  const client = capturingClient();
  const transaction = capturingClient();
  const runner = new PrismaTransactionRunner(
    {
      $transaction: (work: (tx: unknown) => Promise<unknown>) => work(transaction.writer),
    } as unknown as PrismaClient,
    { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
  );
  const repository = new PrismaAuditLogRepository(client.writer as unknown as PrismaClient);
  await runner.run((unit) => repository.write(unit, entry, SYSTEM_AUDIT_ROW_CONTEXT));
  return { client: client.rows, transaction: transaction.rows };
}

describe('PrismaAuditLogRepository (D15)', () => {
  it('maps the actor and defaults optional columns to null', async () => {
    const first = await writeInUnit({
      actor: { type: 'account', accountId: 7 },
      action: AUDIT_ACTIONS.ACCOUNT_DISABLED,
      subject: 'accounts',
      targetId: 'doc-1',
    });
    const second = await writeInUnit({
      actor: { type: 'system' },
      action: AUDIT_ACTIONS.TWO_FACTOR_RESET_BY_OPERATOR,
    });
    expect([...first.transaction, ...second.transaction]).toEqual([
      {
        actorId: 7,
        actorType: 'account',
        action: 'account.disabled',
        subject: 'accounts',
        targetId: 'doc-1',
        metadata: {},
        ip: null,
        requestId: null,
        origin: 'system',
        userAgent: null,
        ipHash: null,
        authMethod: null,
        failureReason: null,
        changes: Prisma.DbNull,
      },
      {
        actorId: null,
        actorType: 'system',
        action: 'two_factor.reset_by_operator',
        subject: null,
        targetId: null,
        metadata: {},
        ip: null,
        requestId: null,
        origin: 'system',
        userAgent: null,
        ipHash: null,
        authMethod: null,
        failureReason: null,
        changes: Prisma.DbNull,
      },
    ]);
  });

  it('writes the request context, sign-in method, failure reason and changes', async () => {
    const client = capturingClient();
    const repository = new PrismaAuditLogRepository(client.writer as unknown as PrismaClient);
    await repository.writeStandalone(
      {
        actor: { type: 'account', accountId: 7 },
        action: AUDIT_ACTIONS.AUTH_LOGIN_FAILED,
        authMethod: AUDIT_AUTH_METHODS.PASSWORD,
        failureReason: AUDIT_FAILURE_REASONS.BAD_PASSWORD,
        changes: [{ field: 'roleSlug', before: 'editor', after: 'admin' }],
      },
      { requestId: 'req-1', origin: 'admin', userAgent: 'Mozilla/5.0', ipHash: 'a'.repeat(64) },
    );
    expect(client.rows[0]).toMatchObject({
      requestId: 'req-1',
      origin: 'admin',
      userAgent: 'Mozilla/5.0',
      ipHash: 'a'.repeat(64),
      authMethod: 'password',
      failureReason: 'bad_password',
      changes: [{ field: 'roleSlug', before: 'editor', after: 'admin' }],
    });
  });

  it('records the token id of an API token actor in metadata', async () => {
    const { transaction } = await writeInUnit({
      actor: { type: 'api_token', accountId: 3, tokenId: 11 },
      action: AUDIT_ACTIONS.ROLE_UPDATED,
      metadata: { fields: ['name'] },
    });
    expect(transaction[0]).toMatchObject({
      actorId: 3,
      actorType: 'api_token',
      metadata: { fields: ['name'], tokenId: 11 },
    });
  });

  it('write uses the unit transaction, never the client', async () => {
    const { client, transaction } = await writeInUnit({
      actor: { type: 'system' },
      action: AUDIT_ACTIONS.ACCOUNT_SEEDED,
    });
    expect(transaction).toHaveLength(1);
    expect(client).toHaveLength(0);
  });

  it('writeStandalone uses the client', async () => {
    const client = capturingClient();
    const repository = new PrismaAuditLogRepository(client.writer as unknown as PrismaClient);
    await repository.writeStandalone(
      { actor: { type: 'system' }, action: AUDIT_ACTIONS.ACCOUNT_SEEDED },
      SYSTEM_AUDIT_ROW_CONTEXT,
    );
    expect(client.rows).toHaveLength(1);
  });

  it('stores no raw ip on a new row (SA-10)', async () => {
    const { transaction } = await writeInUnit({
      actor: { type: 'account', accountId: 7 },
      action: AUDIT_ACTIONS.AUTH_LOGIN_FAILED,
    });
    expect(transaction[0]).toMatchObject({ ip: null });
  });
});

describe('PrismaAuditLogRepository reads (SA-2)', () => {
  function readingClient(rows: unknown[] = []) {
    const calls = { findMany: jest.fn(), count: jest.fn(), tokens: jest.fn() };
    const prisma = {
      auditLog: {
        findMany: (args: unknown) => {
          calls.findMany(args);
          return Promise.resolve(rows);
        },
        count: (args: unknown) => {
          calls.count(args);
          return Promise.resolve(rows.length);
        },
        findFirst: () => Promise.resolve(null),
      },
      apiToken: {
        findMany: (args: unknown) => {
          calls.tokens(args);
          return Promise.resolve([{ id: 11, name: 'CI' }]);
        },
      },
    };
    return { calls, repository: new PrismaAuditLogRepository(prisma as unknown as PrismaClient) };
  }

  it('orders newest first, pages, and ANDs every filter', async () => {
    const { calls, repository } = readingClient();
    const from = new Date('2026-12-01T00:00:00Z');
    await repository.findPage({
      from,
      action: 'role.created',
      reviewerOnly: true,
      failuresOnly: false,
      reviewerSessionId: 'sess-1',
      page: 3,
      pageSize: 10,
    });
    const args = (calls.findMany.mock.calls as unknown[][])[0]?.[0] as {
      orderBy: unknown;
      skip: number;
      take: number;
      where: { AND: unknown[] };
    };
    expect(args.orderBy).toEqual([{ createdAt: 'desc' }, { id: 'desc' }]);
    expect([args.skip, args.take]).toEqual([20, 10]);
    expect(args.where.AND).toHaveLength(4);
    expect(args.where.AND[0]).toEqual({ createdAt: { gte: from } });
  });

  it('adds the origin, method, failure, request id, ip hash and account filters (SA-14)', async () => {
    const { calls, repository } = readingClient();
    const ipHash = 'a'.repeat(64);
    const accountId = '019b0000-0000-7000-8000-000000000001';
    await repository.findPage({
      origin: 'web',
      authMethod: 'password_totp',
      failuresOnly: true,
      requestId: 'req-1',
      ipHash,
      accountId,
      reviewerOnly: false,
      page: 1,
      pageSize: 5,
    });
    const args = (calls.findMany.mock.calls as unknown[][])[0]?.[0] as {
      where: { AND: unknown[] };
    };
    expect(args.where.AND).toEqual([
      { origin: 'web' },
      { authMethod: 'password_totp' },
      { OR: [{ failureReason: { not: null } }, { action: { in: AUDIT_FAILURE_ACTIONS } }] },
      { requestId: 'req-1' },
      { ipHash },
      { OR: [{ actor: { documentId: accountId } }, { targetId: accountId }] },
    ]);
  });

  it('resolves the token name by metadata.tokenId and leaves a gone token null', async () => {
    const base = {
      createdAt: new Date(),
      action: 'role.updated',
      actorType: 'api_token',
      actor: null,
      subject: null,
      targetId: null,
      ip: null,
    };
    const { repository } = readingClient([
      { ...base, id: 2n, metadata: { tokenId: 11 } },
      { ...base, id: 1n, metadata: { tokenId: 99 } },
    ]);
    const { rows, total } = await repository.findPage({
      reviewerOnly: false,
      failuresOnly: false,
      page: 1,
      pageSize: 5,
    });
    expect(total).toBe(2);
    expect(rows.map((row) => row.tokenName)).toEqual(['CI', null]);
  });

  it('answers null as the oldest time of an empty table', async () => {
    await expect(readingClient().repository.oldestCreatedAt()).resolves.toBeNull();
  });

  it('deleteRange deletes through the unit transaction only', async () => {
    const deleteMany = jest.fn().mockResolvedValue({ count: 4 });
    const runner = new PrismaTransactionRunner(
      {
        $transaction: (work: (tx: unknown) => Promise<unknown>) =>
          work({ auditLog: { deleteMany } }),
      } as unknown as PrismaClient,
      { info: jest.fn(), warn: jest.fn(), error: jest.fn() },
    );
    const repository = new PrismaAuditLogRepository({} as unknown as PrismaClient);
    const range = { from: new Date('2026-12-01T00:00:00Z'), to: new Date('2026-12-02T00:00:00Z') };
    await expect(runner.run((unit) => repository.deleteRange(unit, range))).resolves.toBe(4);
    expect(deleteMany).toHaveBeenCalledWith({
      where: { createdAt: { gte: range.from, lte: range.to } },
    });
  });
});
