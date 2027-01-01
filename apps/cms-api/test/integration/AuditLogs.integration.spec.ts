import { HttpStatus } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { generate } from 'otplib';
import request from 'supertest';

import { MS_PER_MINUTE } from '../../src/common/constants/Time.constants';
import { Clock } from '../../src/common/time/Clock.service';
import type { IAppConfig } from '../../src/config/AppConfig.setup';
import type { Prisma } from '../../src/generated/prisma/client';
import {
  openPrisma,
  type PrismaHandle,
} from '../../src/infrastructure/database/PrismaClient.adapter';
import { PrismaTransactionRunner } from '../../src/infrastructure/database/PrismaTransactionRunner.adapter';
import { AUDIT_LOG_RATE_LIMIT_POLICIES } from '../../src/modules/audit-log-admin/http/AuditLogs.controller';
import { ContentRegistry } from '../../src/modules/content-engine/application/ContentRegistry.service';
import { ContentTypeRegistry } from '../../src/modules/content-engine/domain/ContentTypeRegistry.entity';
import { TURNSTILE_VERIFIER, type TurnstileVerifier } from '../../src/modules/human-check';
import { hashPassword } from '../../src/modules/identity/application/account/Password.service';
import { AUTH_ERROR_CODES } from '../../src/modules/identity/domain/Identity.constants';
import { AUDIT_ACTIONS } from '../../src/modules/security-audit';
import { AuditRequestContextStore } from '../../src/modules/security-audit/adapters/AuditRequestContext.store';
import { PrismaAuditLogRepository } from '../../src/modules/security-audit/adapters/PrismaAuditLog.repository';
import { ActivityStatsService } from '../../src/modules/security-audit/application/ActivityStats.service';
import { AuditLogsService } from '../../src/modules/security-audit/application/AuditLogs.service';
import { SecurityAuditService } from '../../src/modules/security-audit/application/SecurityAudit.service';
import { SignInStatsService } from '../../src/modules/security-audit/application/SignInStats.service';
import type { AuditLogFilter } from '../../src/modules/security-audit/domain/AuditLogQuery.rules';
import { AUDIT_LOG_RETENTION_BATCH_SIZE } from '../../src/modules/security-audit/domain/SecurityAudit.constants';
import {
  ARTICLE_DEFINITION,
  seedRolePermissions,
  seedSystemRoles,
} from '../fixtures/Access.fixture';
import { createCoreTemplate } from '../fixtures/CoreDb.fixture';
import {
  dbEnvOf,
  devEnv,
  TEST_ADMIN_ORIGIN,
  TEST_JWT_KID,
  TEST_SECRET_32_BYTES,
  TEST_TOTP_ENC_KID,
  TEST_WEB_ORIGIN,
} from '../fixtures/Env.fixture';
import { startPostgres, type TestPostgres } from '../fixtures/Postgres.fixture';
import { createTestApp } from '../fixtures/TestApp.fixture';

const day = (n: number) => new Date(Date.UTC(2026, 10, n));
const DAY_MS = 24 * 60 * 60 * 1000;
const RETENTION_CONFIG = { auditLog: { retentionDays: 30 } } as IAppConfig;
const NO_FILTER: AuditLogFilter = {
  reviewerOnly: false,
  failuresOnly: false,
  page: 1,
  pageSize: 20,
};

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
    const audit = new SecurityAuditService(
      repository,
      { secrets: { otpPepper: undefined } } as unknown as IAppConfig,
      new AuditRequestContextStore(),
    );
    service = new AuditLogsService(
      repository,
      runner,
      audit,
      RETENTION_CONFIG,
      new ActivityStatsService(repository, new Clock()),
      new SignInStatsService(repository, new Clock()),
    );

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

  it('filters by origin, method, failures, request id, ip hash and account (SA-14)', async () => {
    const owner = await db.prisma.account.findUniqueOrThrow({ where: { id: ownerId } });
    const hashA = 'a'.repeat(64);
    const hashB = 'b'.repeat(64);
    await db.prisma.auditLog.createMany({
      data: [
        {
          actorType: 'account',
          actorId: ownerId,
          action: 'auth.login_succeeded',
          origin: 'admin',
          authMethod: 'password_totp',
          requestId: 'req-ok',
          ipHash: hashA,
          createdAt: day(1),
        },
        {
          actorType: 'account',
          actorId: ownerId,
          action: 'auth.login_failed',
          origin: 'web',
          authMethod: 'password',
          failureReason: 'bad_password',
          requestId: 'req-bad',
          ipHash: hashB,
          createdAt: day(2),
        },
        {
          actorType: 'account',
          action: 'two_factor.verify_failed',
          metadata: { method: 'totp' },
          createdAt: day(3),
        },
        {
          actorType: 'system',
          action: 'account.disabled',
          targetId: owner.documentId,
          createdAt: day(4),
        },
        { actorType: 'system', action: 'x.other', createdAt: day(5) },
      ],
    });
    const actions = async (filter: Partial<AuditLogFilter>) =>
      (await list(filter)).data.map((row) => row.action).sort();
    expect(await actions({ origin: 'web' })).toEqual(['auth.login_failed']);
    expect(await actions({ authMethod: 'password_totp' })).toEqual(['auth.login_succeeded']);
    expect(await actions({ failuresOnly: true })).toEqual([
      'auth.login_failed',
      'two_factor.verify_failed',
    ]);
    expect(await actions({ requestId: 'req-ok' })).toEqual(['auth.login_succeeded']);
    expect(await actions({ ipHash: hashB })).toEqual(['auth.login_failed']);
    expect(await actions({ accountId: owner.documentId })).toEqual([
      'account.disabled',
      'auth.login_failed',
      'auth.login_succeeded',
    ]);
    const narrowed = await list({ accountId: owner.documentId, failuresOnly: true });
    expect([narrowed.meta.total, narrowed.data.map((row) => row.action)]).toEqual([
      1,
      ['auth.login_failed'],
    ]);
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
        {
          actorType: 'system',
          action: 'reviewer.idle_end',
          metadata: { reviewerSessionId: 's1', idleTimeoutSeconds: 300, endedBy: 'job' },
          createdAt: day(6),
        },
      ],
    });
    expect((await list({ reviewerOnly: true })).meta.total).toBe(5);
    const session = await list({ reviewerSessionId: 's1' });
    expect(session.data.map((row) => row.action)).toEqual([
      'reviewer.idle_end',
      'reviewer.session_created',
      'reviewer.request',
    ]);
    expect((await list({ action: 'reviewer.idle_end' })).meta.total).toBe(1);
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
        { actorType: 'account', action: AUDIT_ACTIONS.OWNER_SETUP_REJECTED, createdAt: day(6) },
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
      [AUDIT_ACTIONS.OWNER_SETUP_REJECTED]: { type: 'anonymous' },
    });
  });

  it('labels a failed sign-in for an unknown email apart from a deleted account', async () => {
    await db.prisma.auditLog.create({
      data: {
        actorType: 'account',
        action: AUDIT_ACTIONS.AUTH_LOGIN_FAILED,
        metadata: { reason: 'unknown_account' },
      },
    });
    expect((await list()).data[0]?.actor).toEqual({ type: 'unknown_email' });
  });

  describe('purgeExpired (SA-5)', () => {
    const NOW = new Date(Date.UTC(2026, 11, 14, 12));
    const ago = (days: number) => new Date(NOW.getTime() - days * DAY_MS);
    const rowsAt = (createdAt: Date, count: number) =>
      Array.from({ length: count }, () => ({
        actorType: 'system' as const,
        action: 'x.row',
        createdAt,
      }));

    it('deletes a 31-day row, keeps a 29-day row and records one retention row', async () => {
      await db.prisma.auditLog.createMany({
        data: [...rowsAt(ago(31), 1), ...rowsAt(ago(29), 1)],
      });
      await expect(service.purgeExpired(NOW)).resolves.toBe(1);
      const rows = await db.prisma.auditLog.findMany({ orderBy: { createdAt: 'asc' } });
      expect(rows.map((row) => row.action)).toEqual(['x.row', 'audit_log.retention_purged']);
      expect(rows[1]).toMatchObject({
        actorType: 'system',
        actorId: null,
        metadata: { retentionDays: 30, deletedCount: 1 },
        origin: 'system',
        requestId: null,
        userAgent: null,
        ipHash: null,
      });
    });

    it('deletes every expired row when there are more than one batch', async () => {
      const total = AUDIT_LOG_RETENTION_BATCH_SIZE * 2 + 5;
      await db.prisma.auditLog.createMany({ data: rowsAt(ago(40), total) });
      await expect(service.purgeExpired(NOW)).resolves.toBe(total);
      expect(await db.prisma.auditLog.count({ where: { action: 'x.row' } })).toBe(0);
    });

    it('writes no retention row when nothing expired', async () => {
      await db.prisma.auditLog.createMany({ data: rowsAt(ago(1), 3) });
      await expect(service.purgeExpired(NOW)).resolves.toBe(0);
      expect(await db.prisma.auditLog.count()).toBe(3);
    });

    it('lets two concurrent sweeps delete each row once', async () => {
      const total = AUDIT_LOG_RETENTION_BATCH_SIZE * 3;
      await db.prisma.auditLog.createMany({ data: rowsAt(ago(40), total) });
      const counts = await Promise.all([service.purgeExpired(NOW), service.purgeExpired(NOW)]);
      expect(counts[0] + counts[1]).toBe(total);
      expect(await db.prisma.auditLog.count({ where: { action: 'x.row' } })).toBe(0);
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
    const result = await service.purgeRange({ type: 'account', accountId: ownerId }, range);
    expect(result).toEqual({ deletedCount: 3 });
    const rows = await db.prisma.auditLog.findMany({ orderBy: { createdAt: 'asc' } });
    expect(rows.map((row) => row.action)).toEqual(['x.row', 'x.row', 'audit_log.purged']);
    expect(rows.filter((row) => row.createdAt < day(2) || row.createdAt > day(4))).toHaveLength(3);
    expect(rows[2]).toMatchObject({
      actorId: ownerId,
      ip: null,
      metadata: { from: day(2).toISOString(), to: day(4).toISOString(), deletedCount: 3 },
    });
  });
});

const PASSWORD = 'correct horse battery staple';
const AUDIT_LOGS = '/api/v1/audit-logs';
const PURGE = `${AUDIT_LOGS}/purge`;
const AUTH = '/api/v1/auth';
const OCTET_RANGE = 250;
const LOGIN_IP_LIMIT = 10;
const CLOCK_STEP_MS = 11 * MS_PER_MINUTE;
const OLD_ROW_AT = new Date(Date.UTC(2020, 0, 1));

const verifier = {
  isConfigured: true,
  verify: () => Promise.resolve('passed' as const),
} satisfies TurnstileVerifier;

let ipCounter = 0;
function nextIp(): string {
  ipCounter += 1;
  return `10.52.${Math.floor(ipCounter / OCTET_RANGE)}.${(ipCounter % OCTET_RANGE) + 1}`;
}

describe('audit log owner routes (SA-1, SA-2, SA-6; Postgres 17 via Testcontainers)', () => {
  let postgres: TestPostgres;
  let app: NestExpressApplication;
  let db: PrismaHandle;
  let owner: string;
  let ownerId: number;
  let totpSecret = '';
  let accountCount = 0;
  let clockOffset = 0;

  const realNow = Date.now.bind(Date);
  const now = () => realNow() + clockOffset;
  const bearer = (token: string) => ({
    Authorization: `Bearer ${token}`,
    'X-Forwarded-For': nextIp(),
  });
  const http = () => request(app.getHttpServer());
  const list = (token = owner, query = '') =>
    http().get(`${AUDIT_LOGS}${query}`).set(bearer(token));
  const purge = (body: object, token = owner) => http().post(PURGE).set(bearer(token)).send(body);
  const totpNow = () => generate({ secret: totpSecret, epoch: Math.floor(now() / 1000) });
  const validBody = async () => ({
    from: '2019-01-01T00:00:00.000Z',
    to: '2021-01-01T00:00:00.000Z',
    password: PASSWORD,
    code: await totpNow(),
  });
  const auditRows = (action: string) =>
    db.prisma.auditLog.findMany({ where: { action }, orderBy: { id: 'asc' } });

  async function signedIn(
    roleSlug: string,
  ): Promise<{ token: string; id: number; documentId: string }> {
    accountCount += 1;
    const email = `al3-user${accountCount}@example.test`;
    const account = await db.prisma.account.create({
      data: {
        email,
        displayName: `User ${accountCount}`,
        passwordHash: await hashPassword(PASSWORD),
        status: 'active',
        role: { connect: { slug: roleSlug } },
      },
    });
    const res = await http()
      .post(`${AUTH}/login`)
      .set({ 'X-Forwarded-For': nextIp() })
      .send({ email, password: PASSWORD });
    expect(res.status).toBe(HttpStatus.OK);
    return {
      token: (res.body as { accessToken: string }).accessToken,
      id: account.id,
      documentId: account.documentId,
    };
  }

  beforeAll(async () => {
    postgres = await startPostgres();
    const template = await createCoreTemplate(postgres.getConnectionUri());
    const databaseUrl = await template.fresh();
    db = openPrisma(databaseUrl);
    await seedSystemRoles(db.prisma);
    await seedRolePermissions(db.prisma);
    const registry = ContentTypeRegistry.fromDefinitions([ARTICLE_DEFINITION]);
    app = await createTestApp(
      devEnv({
        ...dbEnvOf(databaseUrl),
        JWT_ACCESS_SECRET: TEST_SECRET_32_BYTES,
        JWT_ACCESS_KID: TEST_JWT_KID,
        OTP_PEPPER: TEST_SECRET_32_BYTES,
        TOTP_ENC_KEY: TEST_SECRET_32_BYTES,
        TOTP_ENC_KID: TEST_TOTP_ENC_KID,
        ADMIN_ORIGIN: TEST_ADMIN_ORIGIN,
        WEB_ORIGIN: TEST_WEB_ORIGIN,
        TRUST_PROXY_HOPS: '1',
        REVIEWER_FEATURE_ENABLED: 'true',
      }),
      [
        { token: ContentRegistry, value: { registry: () => Promise.resolve(registry) } },
        { token: TURNSTILE_VERIFIER, value: verifier },
      ],
    );
    jest.spyOn(app.get(Clock), 'now').mockImplementation(now);
    await app.listen(0, '127.0.0.1');
    const signedOwner = await signedIn('owner');
    owner = signedOwner.token;
    ownerId = signedOwner.id;
    const setup = await http().post(`${AUTH}/2fa/totp/setup`).set(bearer(owner)).send();
    if (!setup.ok) throw new Error('totp setup failed');
    totpSecret = (setup.body as { secret: string }).secret;
    const enabled = await http()
      .post(`${AUTH}/2fa/enable`)
      .set(bearer(owner))
      .send({ method: 'totp', password: PASSWORD, code: await totpNow() });
    if (!enabled.ok) throw new Error('totp enable failed');
  });

  beforeEach(() => {
    clockOffset += CLOCK_STEP_MS;
  });

  afterAll(async () => {
    await app?.close();
    await db?.close();
    await postgres?.stop();
  });

  describe('request context (SA-8, SA-9, SA-10)', () => {
    it('stamps an admin-origin sign-in with the answer request id, origin, ip hash and a null ip', async () => {
      const email = 'al3-context@example.test';
      await db.prisma.account.create({
        data: {
          email,
          displayName: 'Context User',
          passwordHash: await hashPassword(PASSWORD),
          status: 'active',
          role: { connect: { slug: 'editor' } },
        },
      });
      const res = await http()
        .post(`${AUTH}/login`)
        .set({ 'X-Forwarded-For': nextIp(), Origin: TEST_ADMIN_ORIGIN, 'User-Agent': 'Agent/1.0' })
        .send({ email, password: PASSWORD });
      expect(res.status).toBe(HttpStatus.OK);
      const rows = await auditRows(AUDIT_ACTIONS.AUTH_LOGIN_SUCCEEDED);
      expect(rows.at(-1)).toMatchObject({
        requestId: res.headers['x-request-id'] as string,
        origin: 'admin',
        userAgent: 'Agent/1.0',
        ip: null,
      });
      expect(rows.at(-1)?.ipHash).toMatch(/^[0-9a-f]{64}$/);
    });
  });

  describe('sign-in recording (SA-11, SA-12)', () => {
    const loginAttempt = (body: object | undefined, ip = nextIp()) => {
      const req = http().post(`${AUTH}/login`).set({ 'X-Forwarded-For': ip });
      return body === undefined ? req.send() : req.send(body);
    };

    it('records a well-formed attempt with the method and the reason, and no raw ip', async () => {
      const before = await auditRows(AUDIT_ACTIONS.AUTH_LOGIN_FAILED);
      const res = await loginAttempt({ email: 'al5-unknown@example.test', password: PASSWORD });
      expect(res.status).toBe(HttpStatus.UNAUTHORIZED);
      const after = await auditRows(AUDIT_ACTIONS.AUTH_LOGIN_FAILED);
      expect(after).toHaveLength(before.length + 1);
      expect(after.at(-1)).toMatchObject({
        authMethod: 'password',
        failureReason: 'unknown_account',
        ip: null,
      });
      const metadata = after.at(-1)?.metadata as { emailHmac: string };
      const { emailHmac, ...rest } = metadata;
      expect(emailHmac).toMatch(/^[0-9a-f]{64}$/);
      expect(rest).toEqual({});
    });

    it('writes no row for a request with no body or a malformed body', async () => {
      const before = await db.prisma.auditLog.count();
      const bodies: (object | undefined)[] = [
        undefined,
        {},
        { email: 123, password: PASSWORD },
        { email: 'al5-shape@example.test' },
      ];
      for (const body of bodies) {
        expect((await loginAttempt(body)).status).toBe(HttpStatus.BAD_REQUEST);
      }
      expect(await db.prisma.auditLog.count()).toBe(before);
    });

    it('writes no row for the attempt the IP throttle refuses', async () => {
      const ip = nextIp();
      const before = await db.prisma.auditLog.count();
      let recorded = 0;
      let refused = 0;
      for (let i = 0; i <= LOGIN_IP_LIMIT; i += 1) {
        const res = await loginAttempt(
          { email: `al5-throttle${i}@example.test`, password: PASSWORD },
          ip,
        );
        if (res.status === Number(HttpStatus.TOO_MANY_REQUESTS)) refused += 1;
        else recorded += 1;
      }
      expect(refused).toBeGreaterThan(0);
      expect(await db.prisma.auditLog.count()).toBe(before + recorded);
    });
  });

  describe('GET /audit-logs/sign-ins (SA-12)', () => {
    const SIGN_INS = `${AUDIT_LOGS}/sign-ins`;
    const signIns = (token = owner, query = '') =>
      http().get(`${SIGN_INS}${query}`).set(bearer(token));
    const summaryAt = new Date(Date.UTC(2018, 5, 1));

    interface Entry {
      actor: { type: string; displayName?: string; emailHashPrefix?: string };
      accountId: string | null;
      successCount: number;
      failureCount: number;
      failuresByReason: Record<string, number>;
      methods: string[];
      lastOrigin: string | null;
    }
    const entriesOf = (res: { body: unknown }) => (res.body as { data: Entry[] }).data;

    async function seedSummaryRows() {
      const user = await signedIn('editor');
      const hash = 'f'.repeat(64);
      const row = (
        data: Omit<Prisma.AuditLogCreateManyInput, 'actorType' | 'createdAt'>,
        minute: number,
      ): Prisma.AuditLogCreateManyInput => ({
        actorType: 'account' as const,
        createdAt: new Date(summaryAt.getTime() + minute * 60_000),
        ...data,
      });
      await db.prisma.auditLog.createMany({
        data: [
          row(
            {
              actorId: user.id,
              action: 'auth.login_failed',
              failureReason: 'bad_password',
              origin: 'admin',
            },
            1,
          ),
          row(
            {
              actorId: user.id,
              action: 'auth.login_failed',
              failureReason: 'bad_password',
              origin: 'admin',
            },
            2,
          ),
          row(
            {
              actorId: user.id,
              action: 'two_factor.verify_failed',
              failureReason: 'bad_code',
              origin: 'web',
            },
            3,
          ),
          row({ actorId: user.id, action: 'auth.login_failed', origin: 'api' }, 4),
          row(
            {
              actorId: user.id,
              action: 'auth.login_succeeded',
              authMethod: 'password',
              origin: 'admin',
            },
            5,
          ),
          row(
            {
              action: 'auth.login_failed',
              failureReason: 'unknown_account',
              metadata: { emailHmac: hash },
            },
            6,
          ),
          row({ actorId: user.id, action: 'auth.reauth_failed', failureReason: 'bad_password' }, 7),
        ],
      });
      return user;
    }

    afterEach(async () => {
      await db.prisma.auditLog.deleteMany({
        where: { createdAt: { gte: summaryAt, lte: new Date(summaryAt.getTime() + DAY_MS) } },
      });
    });

    it('counts failures by reason per identity and ignores other actions', async () => {
      const user = await seedSummaryRows();
      const res = await signIns(
        owner,
        `?from=${summaryAt.toISOString()}&to=${new Date(summaryAt.getTime() + DAY_MS).toISOString()}`,
      );
      expect(res.status).toBe(HttpStatus.OK);
      expect(res.headers['cache-control']).toBe('no-store');
      const [first, second] = entriesOf(res);
      expect(entriesOf(res)).toHaveLength(2);
      expect(first).toMatchObject({
        successCount: 1,
        failureCount: 4,
        failuresByReason: { bad_password: 2, bad_code: 1, unknown: 1 },
        methods: ['password'],
        lastOrigin: 'admin',
      });
      expect(first?.actor.type).toBe('account');
      expect(first?.accountId).toBe(user.documentId);
      expect(first?.actor).not.toHaveProperty('documentId');
      const filtered = (await list(owner, `?accountId=${user.documentId}`)).body as {
        data: { action: string }[];
      };
      expect(filtered.data.map((row) => row.action)).toContain('auth.login_succeeded');
      expect(second?.accountId).toBeNull();
      expect(second).toMatchObject({
        failureCount: 1,
        failuresByReason: { unknown_account: 1 },
        actor: { type: 'unknown_email', emailHashPrefix: 'ffffffff' },
      });
      expect(JSON.stringify(res.body)).not.toContain('f'.repeat(9));
    });

    it('leaves the counts out of a range after a purge and bounds by from and to', async () => {
      await seedSummaryRows();
      const outside = await signIns(
        owner,
        `?from=${new Date(summaryAt.getTime() + DAY_MS).toISOString()}`,
      );
      expect(JSON.stringify(outside.body)).not.toContain('ffffffff');
      await db.prisma.auditLog.deleteMany({
        where: { createdAt: { gte: summaryAt, lte: new Date(summaryAt.getTime() + DAY_MS) } },
      });
      const after = await signIns(
        owner,
        `?from=${summaryAt.toISOString()}&to=${new Date(summaryAt.getTime() + DAY_MS).toISOString()}`,
      );
      expect(entriesOf(after)).toEqual([]);
      expect((after.body as { meta: { total: number } }).meta.total).toBe(0);
    });

    it('pages the entries', async () => {
      await seedSummaryRows();
      const range = `from=${summaryAt.toISOString()}&to=${new Date(summaryAt.getTime() + DAY_MS).toISOString()}`;
      const res = await signIns(owner, `?${range}&pageSize=1&page=2`);
      expect(entriesOf(res)).toHaveLength(1);
      expect((res.body as { meta: object }).meta).toEqual({ page: 2, pageSize: 1, total: 2 });
    });

    it('answers 400 for a bad parameter and refuses an admin and no session', async () => {
      expect((await signIns(owner, '?from=nope')).status).toBe(HttpStatus.BAD_REQUEST);
      const admin = await signedIn('admin');
      expect((await signIns(admin.token)).status).toBe(HttpStatus.FORBIDDEN);
      expect((await http().get(SIGN_INS).set({ 'X-Forwarded-For': nextIp() })).status).toBe(
        HttpStatus.UNAUTHORIZED,
      );
    });

    it('leaves out reviewer accounts and refuses an API token', async () => {
      await http().put('/api/v1/reviewer/settings').set(bearer(owner)).send({ enabled: true });
      const session = await http()
        .post('/api/v1/reviewer/sessions')
        .set({ 'X-Forwarded-For': nextIp() })
        .send({ visitorRole: 'recruiter', note: '<p>hello</p>', turnstileToken: 'token' });
      expect(session.status).toBe(HttpStatus.CREATED);
      const reviewerSession = await db.prisma.reviewerSession.findFirstOrThrow({
        orderBy: { id: 'desc' },
        include: { account: { select: { displayName: true } } },
      });
      await db.prisma.auditLog.create({
        data: {
          actorType: 'account',
          actorId: reviewerSession.accountId,
          action: 'auth.login_succeeded',
          createdAt: new Date(summaryAt.getTime() + 60_000),
        },
      });
      const listed = entriesOf(
        await signIns(
          owner,
          `?from=${summaryAt.toISOString()}&to=${new Date(summaryAt.getTime() + DAY_MS).toISOString()}`,
        ),
      );
      expect(
        listed.some((entry) => entry.actor.displayName === reviewerSession.account.displayName),
      ).toBe(false);
      const created = await http()
        .post('/api/v1/api-tokens')
        .set(bearer(owner))
        .send({
          name: 'CI sign-ins',
          scope: { permissions: [{ subject: 'article', action: 'read' }] },
        });
      const { token } = created.body as { token: string };
      expect((await signIns(token)).status).toBe(HttpStatus.UNAUTHORIZED);
    });
  });

  describe('GET /audit-logs', () => {
    it('lists newest first with meta and no-store', async () => {
      await db.prisma.auditLog.createMany({
        data: [
          { actorType: 'system', action: 'x.old', createdAt: OLD_ROW_AT },
          { actorType: 'system', action: 'x.older', createdAt: new Date(Date.UTC(2019, 0, 1)) },
        ],
      });
      const res = await list(owner, '?pageSize=2');
      expect(res.status).toBe(HttpStatus.OK);
      expect(res.headers['cache-control']).toBe('no-store');
      const body = res.body as {
        data: { createdAt: string }[];
        meta: { page: number; pageSize: number; total: number };
      };
      const times = body.data.map((row) => Date.parse(row.createdAt));
      expect(times).toEqual([...times].sort((a, b) => b - a));
      expect(body.meta).toMatchObject({ page: 1, pageSize: 2 });
      expect(body.meta.total).toBeGreaterThanOrEqual(2);
    });

    it('answers the context columns, the browser and the changes of a row', async () => {
      const changes = [{ field: 'role', before: 'admin', after: 'editor' }];
      await db.prisma.auditLog.create({
        data: {
          actorType: 'system',
          action: 'x.context',
          requestId: 'req-context-1',
          origin: 'api',
          userAgent: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Gecko/20100101 Firefox/127.0',
          ipHash: 'c'.repeat(64),
          changes,
          createdAt: OLD_ROW_AT,
        },
      });
      const res = await list(owner, '?requestId=req-context-1');
      expect(res.status).toBe(HttpStatus.OK);
      const body = res.body as { data: Record<string, unknown>[]; meta: { total: number } };
      expect(body.meta.total).toBe(1);
      expect(body.data[0]).toMatchObject({
        requestId: 'req-context-1',
        origin: 'api',
        browser: { name: 'Firefox', version: '127.0', os: 'macOS' },
        ipHash: 'c'.repeat(64),
        changes,
      });
      expect(body.data[0]).not.toHaveProperty('ip');
    });

    it.each([
      'origin=mars',
      'authMethod=magic',
      'requestId=bad%20id',
      'ipHash=xyz',
      'accountId=zzzz',
    ])('answers 400 naming the parameter of %s and never its value', async (pair) => {
      const [name = '', value = ''] = pair.split('=');
      const res = await list(owner, `?${pair}`);
      expect(res.status).toBe(HttpStatus.BAD_REQUEST);
      const text = JSON.stringify(res.body);
      expect(text).toContain(name);
      expect(text).not.toContain(decodeURIComponent(value));
    });

    it('answers 400 naming the parameter and never echoing its value', async () => {
      const res = await list(owner, '?action=secret-looking-value');
      expect(res.status).toBe(HttpStatus.BAD_REQUEST);
      const text = JSON.stringify(res.body);
      expect(text).toContain('action');
      expect(text).not.toContain('secret-looking-value');
    });
  });

  describe('owner only', () => {
    async function refusedFor(token: string) {
      const listed = await list(token);
      const purged = await purge({ ...(await validBody()) }, token);
      return [listed.status, purged.status];
    }

    it.each(['admin', 'editor'])('refuses the %s role on both routes', async (slug) => {
      const user = await signedIn(slug);
      expect(await refusedFor(user.token)).toEqual([HttpStatus.FORBIDDEN, HttpStatus.FORBIDDEN]);
    });

    it('refuses an owner API token on both routes', async () => {
      const created = await http()
        .post('/api/v1/api-tokens')
        .set(bearer(owner))
        .send({ name: 'CI', scope: { permissions: [{ subject: 'article', action: 'read' }] } });
      expect(created.status).toBe(HttpStatus.CREATED);
      const { token } = created.body as { token: string };
      // JwtAuthGuard does not take a static API token: 401, as on the backups routes.
      for (const status of await refusedFor(token)) {
        expect([HttpStatus.UNAUTHORIZED, HttpStatus.FORBIDDEN]).toContain(status);
      }
    });

    it('does not count refused non-owner purges against the IP budget of the owner', async () => {
      const editor = await signedIn('editor');
      const sharedIp = { 'X-Forwarded-For': nextIp() };
      const refusals = AUDIT_LOG_RATE_LIMIT_POLICIES.AUDIT_LOG_PURGE[0].maxHits + 1;
      for (let attempt = 0; attempt < refusals; attempt += 1) {
        const res = await http()
          .post(PURGE)
          .set({ Authorization: `Bearer ${editor.token}`, ...sharedIp })
          .send({ ...(await validBody()) });
        expect(res.status).toBe(HttpStatus.FORBIDDEN);
      }
      const ownerTry = await http()
        .post(PURGE)
        .set({ Authorization: `Bearer ${owner}`, ...sharedIp })
        .send({ ...(await validBody()), password: 'wrong password' });
      expect(ownerTry.status).not.toBe(HttpStatus.TOO_MANY_REQUESTS);
    });

    it('refuses a reviewer on both routes', async () => {
      const enabled = await http()
        .put('/api/v1/reviewer/settings')
        .set(bearer(owner))
        .send({ enabled: true });
      expect(enabled.status).toBe(HttpStatus.OK);
      const session = await http()
        .post('/api/v1/reviewer/sessions')
        .set({ 'X-Forwarded-For': nextIp() })
        .send({ visitorRole: 'recruiter', note: '<p>hello</p>', turnstileToken: 'token' });
      expect(session.status).toBe(HttpStatus.CREATED);
      const { accessToken } = session.body as { accessToken: string };
      expect(await refusedFor(accessToken)).toEqual([HttpStatus.FORBIDDEN, HttpStatus.FORBIDDEN]);
    });
  });

  describe('POST /audit-logs/purge', () => {
    beforeEach(async () => {
      await db.prisma.auditLog.deleteMany({ where: { action: 'x.purgeable' } });
      await db.prisma.auditLog.createMany({
        data: [{ actorType: 'system', action: 'x.purgeable', createdAt: OLD_ROW_AT }],
      });
    });

    it('deletes nothing and writes one auth.reauth_failed row for a wrong code', async () => {
      const failedBefore = (await auditRows(AUDIT_ACTIONS.AUTH_REAUTH_FAILED)).length;
      const res = await purge({ ...(await validBody()), code: '000000' });
      expect(res.status).toBe(HttpStatus.FORBIDDEN);
      expect((res.body as { errorCode?: string }).errorCode).toBe(
        AUTH_ERROR_CODES.INVALID_2FA_CODE,
      );
      expect(await auditRows('x.purgeable')).toHaveLength(1);
      expect(await auditRows(AUDIT_ACTIONS.AUTH_REAUTH_FAILED)).toHaveLength(failedBefore + 1);
    });

    it('answers 400 naming the field for from after to and for a future to', async () => {
      const body = await validBody();
      const reversed = await purge({ ...body, from: body.to, to: body.from });
      expect(reversed.status).toBe(HttpStatus.BAD_REQUEST);
      expect(JSON.stringify(reversed.body)).toContain('"from"');
      clockOffset += CLOCK_STEP_MS;
      const future = await purge({ ...(await validBody()), to: '2999-01-01T00:00:00.000Z' });
      expect(future.status).toBe(HttpStatus.BAD_REQUEST);
      expect(JSON.stringify(future.body)).toContain('"to"');
      expect(await auditRows('x.purgeable')).toHaveLength(1);
    });

    it('deletes the range, answers deletedCount with no-store and writes one audit_log.purged row', async () => {
      const before = (await auditRows(AUDIT_ACTIONS.AUDIT_LOG_PURGED)).length;
      const res = await purge(await validBody());
      expect(res.status).toBe(HttpStatus.OK);
      expect(res.headers['cache-control']).toBe('no-store');
      expect((res.body as { deletedCount: number }).deletedCount).toBeGreaterThanOrEqual(1);
      expect(await auditRows('x.purgeable')).toHaveLength(0);
      const rows = await auditRows(AUDIT_ACTIONS.AUDIT_LOG_PURGED);
      expect(rows).toHaveLength(before + 1);
      expect(rows.at(-1)).toMatchObject({ actorId: ownerId });
    });
  });
});
