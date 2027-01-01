import { HttpStatus } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';

import { MS_PER_DAY, MS_PER_HOUR, MS_PER_MINUTE } from '../../src/common/constants/Time.constants';
import { Clock } from '../../src/common/time/Clock.service';
import type { Prisma } from '../../src/generated/prisma/client';
import {
  openPrisma,
  type PrismaHandle,
} from '../../src/infrastructure/database/PrismaClient.adapter';
import { ContentRegistry } from '../../src/modules/content-engine/application/ContentRegistry.service';
import { ContentTypeRegistry } from '../../src/modules/content-engine/domain/ContentTypeRegistry.entity';
import { TURNSTILE_VERIFIER, type TurnstileVerifier } from '../../src/modules/human-check';
import { hashPassword } from '../../src/modules/identity/application/account/Password.service';
import {
  AUDIT_ACTIONS,
  BlockedSignInsService,
  SignInStatsService,
  type SignInStats,
} from '../../src/modules/security-audit';
import { SecurityAuditService } from '../../src/modules/security-audit/application/SecurityAudit.service';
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
  TEST_WEB_ORIGIN,
} from '../fixtures/Env.fixture';
import { startPostgres, type TestPostgres } from '../fixtures/Postgres.fixture';
import { createTestApp } from '../fixtures/TestApp.fixture';

const API = '/api/v1';
const STATS = `${API}/audit-logs/sign-in-stats`;
const LOGIN = `${API}/auth/login`;
const PASSWORD = 'correct horse battery staple';
const MARKER = 'LEAKMARKER';
const GOOD_TOKEN = 'human';
/** Longer than the rate-limit window of the route, so each test starts with a fresh budget. */
const CLOCK_STEP_MS = 2 * MS_PER_MINUTE;
const LOGIN_IP_LIMIT = 10;

const verifier = {
  isConfigured: true,
  verify: (token: string) =>
    Promise.resolve(token === GOOD_TOKEN ? ('passed' as const) : ('failed' as const)),
} satisfies TurnstileVerifier;

describe('GET /audit-logs/sign-in-stats (SA-22, SA-23; Postgres 17 via Testcontainers)', () => {
  let postgres: TestPostgres;
  let app: NestExpressApplication;
  let db: PrismaHandle;
  let owner: string;
  let accountCount = 0;
  let ipCount = 0;
  let clockOffset = 0;

  const realNow = Date.now.bind(Date);
  const now = () => realNow() + clockOffset;
  const ip = () => ({ 'X-Forwarded-For': `10.62.0.${(ipCount += 1)}` });
  const http = () => request(app.getHttpServer());
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}`, ...ip() });
  const stats = (token: string, query = '') => http().get(`${STATS}${query}`).set(bearer(token));
  const login = (body: object, from = ip()) => http().post(LOGIN).set(from).send(body);

  async function accountOf(roleSlug: string): Promise<string> {
    accountCount += 1;
    const email = `sis-user${accountCount}@example.test`;
    await db.prisma.account.create({
      data: {
        email,
        displayName: `User ${accountCount}`,
        passwordHash: await hashPassword(PASSWORD),
        status: 'active',
        role: { connect: { slug: roleSlug } },
      },
    });
    return email;
  }

  async function signedIn(roleSlug: string): Promise<string> {
    const email = await accountOf(roleSlug);
    const res = await login({ email, password: PASSWORD, turnstileToken: GOOD_TOKEN });
    expect(res.status).toBe(HttpStatus.OK);
    return (res.body as { accessToken: string }).accessToken;
  }

  const row = (
    action: string,
    agoMs: number,
    more: Partial<Prisma.AuditLogCreateManyInput> = {},
  ): Prisma.AuditLogCreateManyInput => ({
    actorType: 'system',
    action,
    createdAt: new Date(now() - agoMs),
    ...more,
  });
  const store = (...data: Prisma.AuditLogCreateManyInput[]) =>
    db.prisma.auditLog.createMany({ data });
  const read = async (range = '24h') =>
    (await stats(owner, `?range=${range}`).expect(HttpStatus.OK)).body as SignInStats;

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
        ADMIN_ORIGIN: TEST_ADMIN_ORIGIN,
        WEB_ORIGIN: TEST_WEB_ORIGIN,
        TRUST_PROXY_HOPS: '1',
        REVIEWER_FEATURE_ENABLED: 'true',
      }),
      [
        { token: ContentRegistry, value: { registry: () => Promise.resolve(registry) } },
        { token: TURNSTILE_VERIFIER, value: verifier },
      ],
      [],
      { humanCheck: 'real' },
    );
    jest.spyOn(app.get(Clock), 'now').mockImplementation(now);
    owner = await signedIn('owner');
  });

  beforeEach(async () => {
    clockOffset += CLOCK_STEP_MS;
    app.get(BlockedSignInsService).discard();
    app.get(SignInStatsService).dropCached();
    await db.prisma.auditLog.deleteMany();
  });

  afterAll(async () => {
    await app?.close();
    await db?.close();
    await postgres?.stop();
  });

  describe('owner only', () => {
    it('refuses everyone else, with an empty and a filled cache, before the service', async () => {
      const grant = await http()
        .get(`${API}/roles`)
        .set(bearer(owner))
        .then((res) =>
          (res.body as { data: { id: string; slug: string }[] }).data.find(
            ({ slug }) => slug === 'reviewer',
          ),
        );
      await http()
        .put(`${API}/roles/${grant?.id}/permissions`)
        .set(bearer(owner))
        .send({
          permissions: [
            { subject: '*', action: 'read' },
            { subject: 'activity_stats', action: 'read' },
          ],
        })
        .expect(HttpStatus.OK);
      await http()
        .put(`${API}/reviewer/settings`)
        .set(bearer(owner))
        .send({ enabled: true })
        .expect(HttpStatus.OK);
      const entry = await http()
        .post(`${API}/reviewer/sessions`)
        .set(ip())
        .send({ visitorRole: 'recruiter', note: '<p>hi</p>', turnstileToken: GOOD_TOKEN })
        .expect(HttpStatus.CREATED);
      const created = await http()
        .post(`${API}/api-tokens`)
        .set(bearer(owner))
        .send({ name: 'CI', scope: { permissions: [{ subject: 'article', action: 'read' }] } })
        .expect(HttpStatus.CREATED);
      const callers: [string, string, HttpStatus][] = [
        ['admin', await signedIn('admin'), HttpStatus.FORBIDDEN],
        ['editor', await signedIn('editor'), HttpStatus.FORBIDDEN],
        ['guest', await signedIn('guest'), HttpStatus.FORBIDDEN],
        [
          'granted reviewer',
          (entry.body as { accessToken: string }).accessToken,
          HttpStatus.FORBIDDEN,
        ],
        ['owner API token', (created.body as { token: string }).token, HttpStatus.UNAUTHORIZED],
        ['broken token', 'not.a.token', HttpStatus.UNAUTHORIZED],
      ];
      const service = app.get(SignInStatsService);
      service.dropCached();
      const statsOf = jest.spyOn(service, 'statsOf');
      for (const isCacheFilled of [false, true]) {
        if (isCacheFilled) await read();
        for (const [name, token, status] of callers) {
          const res = await stats(token);
          expect([name, res.status]).toEqual([name, status]);
          expect(res.body).not.toHaveProperty('buckets');
        }
        expect((await http().get(STATS).set(ip())).status).toBe(HttpStatus.UNAUTHORIZED);
      }
      expect(statsOf).toHaveBeenCalledTimes(1);
      statsOf.mockRestore();
    });

    it('never reaches the shared activity statistics', async () => {
      await store(
        row(AUDIT_ACTIONS.AUTH_SIGN_IN_BLOCKED, MS_PER_DAY, { metadata: { count: 50 } }),
        row(AUDIT_ACTIONS.AUTH_LOGIN_FAILED, MS_PER_DAY),
        row(AUDIT_ACTIONS.MEDIA_DELETED, 3 * MS_PER_DAY),
      );
      const shared = await http().get(`${API}/activity-stats`).set(bearer(owner));
      expect((shared.body as { groups: unknown }).groups).toEqual([
        { group: 'reviewer', count: 0 },
        { group: 'media', count: expect.any(Number) as number },
      ]);
      expect(shared.text).not.toMatch(/sign|fail|block/i);
    });
  });

  describe('counts', () => {
    it('counts the running hour, blocked rows by their count, and no other action', async () => {
      const marked = { subject: MARKER, targetId: MARKER, userAgent: MARKER, requestId: MARKER };
      await store(
        ...Object.values(AUDIT_ACTIONS).map((action) =>
          row(action, 0, { ...marked, metadata: { note: MARKER, count: 7 } }),
        ),
        row(AUDIT_ACTIONS.AUTH_SIGN_IN_BLOCKED, 0, { metadata: { count: 'many' } }),
        row(AUDIT_ACTIONS.AUTH_SIGN_IN_BLOCKED, 0),
      );
      const res = await stats(owner).expect(HttpStatus.OK);
      expect(res.text).not.toContain(MARKER);
      expect(res.headers['cache-control']).toBe('no-store');
      const body = res.body as SignInStats;
      expect(Object.keys(body).sort()).toEqual([
        'alerts',
        'bucket',
        'buckets',
        'range',
        'signals',
        'storedFrom',
        'totals',
      ]);
      expect(body.totals).toEqual({ succeeded: 1, failed: 2, blocked: 7 });
      expect(body.buckets.reduce((sum, { blocked }) => sum + blocked, 0)).toBe(7);
      for (const range of ['7d', '30d']) expect((await read(range)).totals).toEqual(body.totals);
    });

    it('counts sources, unknown emails (older rows too) and wrong codes', async () => {
      const { AUTH_LOGIN_FAILED, TWO_FACTOR_VERIFY_FAILED, AUTH_LOGIN_SUCCEEDED } = AUDIT_ACTIONS;
      const from = (letter: string) => ({ ipHash: letter.repeat(64) });
      await store(
        row(AUTH_LOGIN_FAILED, 0, { ...from('a'), failureReason: 'unknown_account' }),
        row(AUTH_LOGIN_FAILED, 0, { ...from('a'), metadata: { reason: 'unknown_account' } }),
        row(AUTH_LOGIN_FAILED, 0, { ...from('b'), failureReason: 'bad_password' }),
        row(TWO_FACTOR_VERIFY_FAILED, 0, { ...from('c'), failureReason: 'bad_code' }),
        row(AUTH_LOGIN_SUCCEEDED, 0, from('d')),
      );
      expect((await read()).signals).toEqual({ failedSources: 3, unknownEmails: 2, wrongCodes: 1 });
    });

    it('warns for a burst that crosses a full hour, and not for the same tries spread out', async () => {
      const failed = (agoMs: number) => row(AUDIT_ACTIONS.AUTH_LOGIN_FAILED, agoMs);
      await store(...Array.from({ length: 10 }, (_, index) => failed(index * 2 * MS_PER_HOUR)));
      expect((await read()).alerts).toEqual([]);
      await db.prisma.auditLog.deleteMany();
      await store(
        ...Array.from({ length: 10 }, (_, index) =>
          failed(3 * MS_PER_HOUR + index * 6 * MS_PER_MINUTE),
        ),
      );
      app.get(SignInStatsService).dropCached();
      expect((await read()).alerts).toEqual(['many_unsuccessful']);
      // The warning is about the last 24 hours, whatever range is open.
      expect((await read('30d')).alerts).toEqual(['many_unsuccessful']);
    });

    it('warns for three wrong codes, for many blocked tries, and not for older ones', async () => {
      const code = (agoMs: number) => row(AUDIT_ACTIONS.TWO_FACTOR_VERIFY_FAILED, agoMs);
      await store(code(0), code(0), code(0));
      expect((await read()).alerts).toEqual(['wrong_codes']);
      await db.prisma.auditLog.deleteMany();
      const old = 2 * MS_PER_DAY;
      await store(code(old), code(old), code(old));
      app.get(SignInStatsService).dropCached();
      expect((await read('7d')).alerts).toEqual([]);
      await store(row(AUDIT_ACTIONS.AUTH_SIGN_IN_BLOCKED, 0, { metadata: { count: 10 } }));
      app.get(SignInStatsService).dropCached();
      expect((await read()).alerts).toEqual(['many_unsuccessful']);
    });

    it.each([
      'range=',
      'range=1h',
      'range=24h&range=7d',
      "range=24h'--",
      'from=x',
      'range=__proto__',
    ])('refuses %s with 400', async (query) => {
      const res = await stats(owner, `?${query}`);
      expect(res.status).toBe(HttpStatus.BAD_REQUEST);
      expect(res.text).not.toContain("'--");
    });
  });

  describe('blocked sign-ins (SA-22)', () => {
    const blockedRows = () =>
      db.prisma.auditLog.findMany({
        where: { action: AUDIT_ACTIONS.AUTH_SIGN_IN_BLOCKED },
        orderBy: { failureReason: 'asc' },
      });

    it('turns a flood into one row per reason that names nobody, and shows it', async () => {
      const body = { email: 'sis-victim@example.test', password: 'wrong password value' };
      const attacker = ip();
      const statuses: number[] = [];
      for (let hit = 0; hit < LOGIN_IP_LIMIT + 5; hit += 1) {
        statuses.push((await login({ ...body, turnstileToken: 'bot' }, attacker)).status);
      }
      expect(statuses.filter((status) => status === 400)).toHaveLength(LOGIN_IP_LIMIT);
      expect(statuses.filter((status) => status === 429)).toHaveLength(5);
      expect(await db.prisma.auditLog.count()).toBe(0);

      await app.get(BlockedSignInsService).store();
      const rows = await blockedRows();
      expect(rows.map(({ failureReason, metadata }) => [failureReason, metadata])).toEqual([
        ['human_check_failed', { count: LOGIN_IP_LIMIT }],
        ['rate_limited', { count: 5 }],
      ]);
      for (const stored of rows) {
        expect(stored).toMatchObject({
          actorType: 'system',
          actorId: null,
          origin: 'system',
          ipHash: null,
          userAgent: null,
          targetId: null,
        });
      }
      const { totals, alerts } = await read();
      expect(totals).toEqual({ succeeded: 0, failed: 0, blocked: LOGIN_IP_LIMIT + 5 });
      expect(alerts).toEqual(['many_unsuccessful']);
    });

    it('counts the second step too, and no wrong password, bad body or other route', async () => {
      const email = await accountOf('editor');
      await http()
        .post(`${API}/auth/2fa/verify`)
        .set(ip())
        .send({ tempToken: 'x', code: '123456' });
      await login({ email, password: 'wrong password value', turnstileToken: GOOD_TOKEN });
      await login({ turnstileToken: GOOD_TOKEN });
      await http().post(`${API}/auth/password/request-otp`).set(ip()).send({ email });
      await app.get(BlockedSignInsService).store();
      expect((await blockedRows()).map(({ metadata }) => metadata)).toEqual([{ count: 1 }]);
      expect((await read()).totals).toEqual({ succeeded: 0, failed: 1, blocked: 1 });
    });

    it('answers a refused sign-in as before, also when the count cannot be stored', async () => {
      const res = await login({ email: 'a@example.test', password: 'x', turnstileToken: 'bot' });
      expect(res.status).toBe(HttpStatus.BAD_REQUEST);
      expect(res.body).toMatchObject({ statusCode: 400, errorCode: 'HUMAN_CHECK_FAILED' });
      expect(res.headers['cache-control']).toBe('no-store');
      const record = jest
        .spyOn(app.get(SecurityAuditService), 'recordStandalone')
        .mockRejectedValueOnce(new Error('down'));
      await expect(app.get(BlockedSignInsService).store()).rejects.toThrow('not stored');
      record.mockRestore();
      await app.get(BlockedSignInsService).store();
      expect((await blockedRows()).map(({ metadata }) => metadata)).toEqual([{ count: 1 }]);
    });
  });

  it('answers a failed query without its text, and 429 over the limit', async () => {
    const query = jest
      .spyOn(app.get(SignInStatsService)['store'], 'findSignInBuckets')
      .mockRejectedValueOnce(new Error('relation "audit_logs" SELECT secret'));
    const failed = await stats(owner);
    expect(failed.status).toBe(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(failed.text).not.toMatch(/audit_logs|select|relation|secret/i);
    query.mockRestore();
    const statuses: number[] = [];
    for (let hit = 0; hit < 30; hit += 1) statuses.push((await stats(owner)).status);
    expect(statuses.at(0)).toBe(HttpStatus.OK);
    expect(statuses.at(-1)).toBe(HttpStatus.TOO_MANY_REQUESTS);
  });
});
