import { HttpStatus } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { decode, sign, type JwtPayload } from 'jsonwebtoken';
import request from 'supertest';

import { MS_PER_DAY, MS_PER_MINUTE } from '../../src/common/constants/Time.constants';
import { Clock } from '../../src/common/time/Clock.service';
import type { Prisma } from '../../src/generated/prisma/client';
import {
  openPrisma,
  type PrismaHandle,
} from '../../src/infrastructure/database/PrismaClient.adapter';
import { ACTIVITY_STATS_RATE_LIMIT_POLICIES } from '../../src/modules/audit-log-admin/http/ActivityStats.controller';
import { ContentRegistry } from '../../src/modules/content-engine/application/ContentRegistry.service';
import { ContentTypeRegistry } from '../../src/modules/content-engine/domain/ContentTypeRegistry.entity';
import { TURNSTILE_VERIFIER, type TurnstileVerifier } from '../../src/modules/human-check';
import { hashPassword } from '../../src/modules/identity/application/account/Password.service';
import { ActivityStatsService, AUDIT_ACTIONS } from '../../src/modules/security-audit';
import { PrismaAuditLogRepository } from '../../src/modules/security-audit/adapters/PrismaAuditLog.repository';
import type { ActivityStats } from '../../src/modules/security-audit/application/ActivityStats.service';
import { AuditLogsService } from '../../src/modules/security-audit/application/AuditLogs.service';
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
const STATS = `${API}/activity-stats`;
const PASSWORD = 'correct horse battery staple';
/** Longer than the rate-limit window, so each test starts with a fresh budget. */
const CLOCK_STEP_MS = 2 * MS_PER_MINUTE;
const MARKER = 'LEAKMARKER';
const STATS_KEYS = ['daily', 'dataFrom', 'days', 'from', 'groups', 'to'];
const DAY_KEYS = ['date', 'reviewerReads', 'reviewerVisits'];
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const verifier = {
  isConfigured: true,
  verify: () => Promise.resolve('passed' as const),
} satisfies TurnstileVerifier;

describe('GET /activity-stats (SA-18..SA-20; Postgres 17 via Testcontainers)', () => {
  let postgres: TestPostgres;
  let app: NestExpressApplication;
  let db: PrismaHandle;
  let owner: string;
  let ownerId: number;
  let accountCount = 0;
  let ipCount = 0;
  let clockOffset = 0;
  let findActivityCounts: jest.SpyInstance;

  const realNow = Date.now.bind(Date);
  const now = () => realNow() + clockOffset;
  const noonDaysAgo = (days: number) =>
    new Date(Math.floor(now() / MS_PER_DAY) * MS_PER_DAY - days * MS_PER_DAY + MS_PER_DAY / 2);
  const ip = () => ({ 'X-Forwarded-For': `10.61.0.${(ipCount += 1)}` });
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}`, ...ip() });
  const http = () => request(app.getHttpServer());
  const stats = (token: string, query = '') => http().get(`${STATS}${query}`).set(bearer(token));

  async function signedIn(roleSlug: string): Promise<{ token: string; id: number }> {
    accountCount += 1;
    const email = `acs-user${accountCount}@example.test`;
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
      .post(`${API}/auth/login`)
      .set(ip())
      .send({ email, password: PASSWORD });
    expect(res.status).toBe(HttpStatus.OK);
    return { token: (res.body as { accessToken: string }).accessToken, id: account.id };
  }

  async function enableReviewers(enabled: boolean): Promise<void> {
    const res = await http().put(`${API}/reviewer/settings`).set(bearer(owner)).send({ enabled });
    expect(res.status).toBe(HttpStatus.OK);
  }

  async function reviewerToken(): Promise<string> {
    const res = await http()
      .post(`${API}/reviewer/sessions`)
      .set(ip())
      .send({ visitorRole: 'recruiter', note: '<p>hello</p>', turnstileToken: 'token' });
    expect(res.status).toBe(HttpStatus.CREATED);
    return (res.body as { accessToken: string }).accessToken;
  }

  /** Through the roles API, as the owner does it, so the version caches follow. */
  async function setStatsGrant(roleSlug: string, isGranted: boolean): Promise<void> {
    const role = await db.prisma.role.findUniqueOrThrow({ where: { slug: roleSlug } });
    const res = await http()
      .put(`${API}/roles/${role.documentId}/permissions`)
      .set(bearer(owner))
      .send({ permissions: isGranted ? [{ subject: 'activity_stats', action: 'read' }] : [] });
    expect(res.status).toBe(HttpStatus.OK);
  }

  const systemRow = (action: string, createdAt: Date, metadata: Prisma.InputJsonObject = {}) => ({
    actorType: 'system' as const,
    action,
    createdAt,
    metadata,
  });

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
    );
    jest.spyOn(app.get(Clock), 'now').mockImplementation(now);
    findActivityCounts = jest.spyOn(app.get(PrismaAuditLogRepository), 'findActivityCounts');
    await app.listen(0, '127.0.0.1');
    const signedOwner = await signedIn('owner');
    owner = signedOwner.token;
    ownerId = signedOwner.id;
    await enableReviewers(true);
    await setStatsGrant('reviewer', true);
  });

  beforeEach(async () => {
    clockOffset += CLOCK_STEP_MS;
    await db.prisma.reviewerSession.updateMany({ data: { seatReleasedAt: new Date(now()) } });
    await db.prisma.auditLog.deleteMany();
    await db.prisma.auditLog.create({ data: systemRow('x.oldest', noonDaysAgo(40)) });
    app.get(ActivityStatsService).dropCached();
    findActivityCounts.mockClear();
  });

  afterAll(async () => {
    await app?.close();
    await db?.close();
    await postgres?.stop();
  });

  describe('no leak (SA-19, criteria 15 and 17)', () => {
    /** One row per audit action, a marker in every text and JSON column. */
    const markedRow = (action: string): Prisma.AuditLogCreateManyInput => ({
      actorId: ownerId,
      actorType: 'account',
      action,
      subject: `${MARKER}-subject`,
      targetId: `${MARKER}-target`,
      metadata: { status: 200, path: `${MARKER}-metadata`, emailHmac: `${MARKER}-email` },
      ip: `${MARKER}-ip`,
      requestId: `${MARKER}-request`,
      origin: `${MARKER}-origin`,
      userAgent: `${MARKER}-agent`,
      ipHash: MARKER.padEnd(64, 'f'),
      authMethod: `${MARKER}-method`,
      failureReason: `${MARKER}-reason`,
      changes: [{ field: 'role', before: `${MARKER}-before`, after: `${MARKER}-after` }],
      createdAt: noonDaysAgo(1),
    });

    it('answers only the listed keys and counts, to the owner and a reviewer alike', async () => {
      await db.prisma.auditLog.createMany({ data: Object.values(AUDIT_ACTIONS).map(markedRow) });
      const reviewer = await reviewerToken();
      for (const query of ['', '?days=7', '?days=30']) {
        const forOwner = await stats(owner, query);
        app.get(ActivityStatsService).dropCached();
        const forReviewer = await stats(reviewer, query);
        expect([forOwner.status, forReviewer.status]).toEqual([HttpStatus.OK, HttpStatus.OK]);
        expect(forReviewer.text).toBe(forOwner.text);
        expect(forOwner.headers['cache-control']).toBe('no-store');
        expect(forOwner.text).not.toContain(MARKER);

        const body = forOwner.body as ActivityStats;
        expect(Object.keys(body).sort()).toEqual(STATS_KEYS);
        for (const day of body.daily) {
          expect(Object.keys(day).sort()).toEqual(DAY_KEYS);
          expect(day.date).toMatch(DATE_PATTERN);
        }
        expect(body.daily.at(-1)).toMatchObject({ reviewerVisits: 1, reviewerReads: 1 });
        expect(body.groups).toEqual([
          { group: 'reviewer', count: 2 },
          { group: 'media', count: 2 },
        ]);
      }
    });

    it('moves no number for a refused, failed or malformed reviewer request', async () => {
      await db.prisma.auditLog.createMany({
        data: [
          ...[200, 304, 399].map((status) => ({ status })),
          ...[400, 401, 403, 404, 429, 500].map((status) => ({ status })),
          { status: '200' },
          { status: 'not a number' },
          { status: null },
          {},
        ].map((metadata) => systemRow(AUDIT_ACTIONS.REVIEWER_REQUEST, noonDaysAgo(1), metadata)),
      });
      const body = (await stats(owner)).body as ActivityStats;
      expect(body.daily.at(-1)?.reviewerReads).toBe(3);
    });

    it('counts a day by UTC borders and never today', async () => {
      const startOfToday = Math.floor(now() / MS_PER_DAY) * MS_PER_DAY;
      await db.prisma.auditLog.createMany({
        data: [startOfToday - MS_PER_DAY, startOfToday - 1, startOfToday, startOfToday + 1].map(
          (time) => systemRow(AUDIT_ACTIONS.MEDIA_DELETED, new Date(time)),
        ),
      });
      const body = (await stats(owner)).body as ActivityStats;
      expect(body.groups).toContainEqual({ group: 'media', count: 2 });
      expect(body.to).toBe(new Date(startOfToday - 1).toISOString().slice(0, 10));
    });
  });

  describe('access (criteria 14 and 18), the same with an empty and a filled cache', () => {
    async function statusesOf(read: () => PromiseLike<{ status: number }>): Promise<number[]> {
      const service = app.get(ActivityStatsService);
      service.dropCached();
      const statsOf = jest.spyOn(service, 'statsOf');
      const empty = await read();
      expect(statsOf).not.toHaveBeenCalled();
      expect((await stats(owner)).status).toBe(HttpStatus.OK);
      const filled = await read();
      // Only the owner's call reached the service, so no refusal reads the cache or the database.
      expect(statsOf).toHaveBeenCalledTimes(1);
      statsOf.mockRestore();
      return [empty.status, filled.status];
    }
    const refused = (status: HttpStatus) => [status, status];

    it('refuses no token, a broken token and an owner API token with 401', async () => {
      const created = await http()
        .post(`${API}/api-tokens`)
        .set(bearer(owner))
        .send({ name: 'CI', scope: { permissions: [{ subject: 'article', action: 'read' }] } });
      const { token } = created.body as { token: string };
      expect(token).toBeDefined();
      expect(await statusesOf(() => http().get(STATS).set(ip()))).toEqual(refused(401));
      expect(await statusesOf(() => stats('not.a.token'))).toEqual(refused(401));
      expect(await statusesOf(() => stats(token))).toEqual(refused(401));
    });

    it('refuses an expired and a forged token with 401', async () => {
      const { iat: _iat, exp: _exp, ...claims } = decode(owner) as JwtPayload;
      const past = Math.floor(realNow() / 1000) - 60;
      const signed = (secret: string, exp: number) =>
        sign({ ...claims, exp }, secret, { algorithm: 'HS256', keyid: TEST_JWT_KID });
      const expired = signed(TEST_SECRET_32_BYTES, past);
      const forged = signed('another-secret-of-thirty-two-bytes!', past + 3600);
      // The same claims with the right secret and time pass, so only those two are refused.
      expect((await stats(signed(TEST_SECRET_32_BYTES, past + 3600))).status).toBe(HttpStatus.OK);
      expect(await statusesOf(() => stats(expired))).toEqual(refused(401));
      expect(await statusesOf(() => stats(forged))).toEqual(refused(401));
    });

    it.each(['admin', 'editor', 'guest'])('refuses the %s role without the grant', async (slug) => {
      const { token } = await signedIn(slug);
      expect(await statusesOf(() => stats(token))).toEqual(refused(403));
    });

    it('opens to a granted role, which still reads nothing of the audit log', async () => {
      const role = await db.prisma.role.create({
        data: {
          slug: 'stats-reader',
          name: 'Stats reader',
          rank: 21,
          permissions: { create: [{ subject: 'activity_stats', action: 'read' }] },
        },
      });
      const { token } = await signedIn(role.slug);
      expect((await stats(token)).status).toBe(HttpStatus.OK);
      const reviewer = await reviewerToken();
      for (const caller of [token, reviewer]) {
        const closed = [
          await http().get(`${API}/audit-logs`).set(bearer(caller)),
          await http().get(`${API}/audit-logs/sign-ins`).set(bearer(caller)),
          await http().post(`${API}/audit-logs/purge`).set(bearer(caller)).send({}),
        ];
        expect(closed.map(({ status }) => status)).toEqual([403, 403, 403]);
      }
    });

    it('refuses a reviewer at once when the owner takes the grant back', async () => {
      const reviewer = await reviewerToken();
      expect((await stats(reviewer)).status).toBe(HttpStatus.OK);
      await setStatsGrant('reviewer', false);
      const after = [await stats(reviewer), await stats(await reviewerToken())];
      await setStatsGrant('reviewer', true);
      for (const res of after) {
        expect([HttpStatus.UNAUTHORIZED, HttpStatus.FORBIDDEN]).toContain(res.status);
        expect(res.body).not.toHaveProperty('daily');
      }
      expect(after[1]?.status).toBe(HttpStatus.FORBIDDEN);
    });

    it('refuses the token of an ended session and of a switched-off feature with 401', async () => {
      const ended = await reviewerToken();
      await db.prisma.reviewerSession.updateMany({ data: { endedAt: new Date(now()) } });
      expect((await stats(ended)).status).toBe(HttpStatus.UNAUTHORIZED);
      const revoked = await reviewerToken();
      await enableReviewers(false);
      const res = await stats(revoked);
      await enableReviewers(true);
      expect(res.status).toBe(HttpStatus.UNAUTHORIZED);
    });

    it('answers a write method 404: the route only reads', async () => {
      const reviewer = await reviewerToken();
      for (const method of ['post', 'put', 'patch', 'delete'] as const) {
        const res = await http()[method](STATS).set(bearer(reviewer)).send({});
        expect(res.status).toBe(HttpStatus.NOT_FOUND);
        expect(res.body).not.toHaveProperty('daily');
      }
    });
  });

  describe('input (criterion 19)', () => {
    it.each([
      ['empty', 'days='],
      ['zero', 'days=0'],
      ['negative', 'days=-7'],
      ['outside the list', 'days=8'],
      ['a fraction', 'days=7.5'],
      ['7.0', 'days=7.0'],
      ['an exponent', 'days=1e1'],
      ['a space', 'days=%207'],
      ['repeated', 'days=7&days=30'],
      ['a nested key', 'days[gt]=7'],
      ['SQL', `days=${encodeURIComponent("7'; DROP TABLE audit_logs; --")}`],
      ['markup', `days=${encodeURIComponent('<script>alert(1)</script>')}`],
      ['very long', `days=${'7'.repeat(1_500)}`],
      ['an unknown parameter', 'from=2020-01-01'],
      ['a prototype key', '__proto__=1'],
    ])('answers 400 for %s, with no query and no echo', async (_case, query) => {
      const res = await stats(owner, `?${query}`);
      expect(res.status).toBe(HttpStatus.BAD_REQUEST);
      expect(findActivityCounts).not.toHaveBeenCalled();
      // The random request id can hold `1e1` or `2020` by chance.
      const body = JSON.stringify({ ...(res.body as object), requestId: undefined });
      expect(body).not.toMatch(/DROP TABLE|<script|alert|7{20}|7\.5|1e1|2020/);
      expect(await db.prisma.auditLog.count({ where: { action: 'x.oldest' } })).toBe(1);
    });
  });

  describe('cache and failures (criteria 16 and 20)', () => {
    it('runs one query for twenty requests at once, across callers', async () => {
      const reviewer = await reviewerToken();
      const answers = await Promise.all(
        Array.from({ length: 20 }, (_, index) => stats(index % 2 === 0 ? owner : reviewer)),
      );
      expect(answers.every(({ status }) => status === 200)).toBe(true);
      expect(new Set(answers.map(({ text }) => text)).size).toBe(1);
      expect(findActivityCounts).toHaveBeenCalledTimes(1);
    });

    it('computes again after a purge and after a retention run', async () => {
      const mediaCount = async () =>
        ((await stats(owner)).body as ActivityStats).groups.find(({ group }) => group === 'media')
          ?.count;
      const at = noonDaysAgo(2);
      await db.prisma.auditLog.create({ data: systemRow(AUDIT_ACTIONS.MEDIA_DELETED, at) });
      expect(await mediaCount()).toBe(1);
      const auditLogs = app.get(AuditLogsService);
      await auditLogs.purgeRange({ type: 'account', accountId: ownerId }, { from: at, to: at });
      expect(await mediaCount()).toBe(0);
      await auditLogs.purgeExpired(new Date(now()));
      // The 40-day row went, so no whole day is left to count: the kept answer was dropped.
      expect((await stats(owner)).body).toMatchObject({ dataFrom: null, daily: [] });
    });

    it('answers a failed query with the generic error and computes again next time', async () => {
      findActivityCounts.mockRejectedValueOnce(
        new Error('relation "audit_logs" does not exist at SELECT secret'),
      );
      const failed = await stats(owner);
      expect(failed.status).toBe(HttpStatus.INTERNAL_SERVER_ERROR);
      expect(failed.text).not.toMatch(/audit_logs|select|relation|secret|\bat\b.*\.ts/i);
      expect((await stats(owner)).status).toBe(HttpStatus.OK);
    });

    it('answers 429 over the limit with a filled cache too', async () => {
      const { maxHits } = ACTIVITY_STATS_RATE_LIMIT_POLICIES.ACTIVITY_STATS[0];
      for (let hit = 0; hit < maxHits; hit += 1) {
        expect((await stats(owner)).status).toBe(HttpStatus.OK);
      }
      const over = await stats(owner);
      expect(over.status).toBe(HttpStatus.TOO_MANY_REQUESTS);
      expect(over.body).not.toHaveProperty('daily');
      expect(findActivityCounts).toHaveBeenCalledTimes(1);
    });
  });
});
