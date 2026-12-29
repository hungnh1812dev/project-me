import type { NestExpressApplication } from '@nestjs/platform-express';
import { Client } from 'pg';
import request from 'supertest';

import { Clock } from '../../src/common/time/Clock.service';
import {
  openPrisma,
  type PrismaHandle,
} from '../../src/infrastructure/database/PrismaClient.adapter';
import { ContentRegistry } from '../../src/modules/content-engine/application/ContentRegistry.service';
import { ContentTypeRegistry } from '../../src/modules/content-engine/domain/ContentTypeRegistry.entity';
import {
  emptySnapshot,
  planMigration,
} from '../../src/modules/content-engine/domain/SqlGenerator.rules';
import {
  TURNSTILE_VERIFIER,
  type HumanCheckOutcome,
  type TurnstileVerifier,
} from '../../src/modules/human-check';
import { hashPassword } from '../../src/modules/identity/application/account/Password.service';
import { ReviewerIdleService } from '../../src/modules/reviewer/application/ReviewerIdle.service';
import {
  REVIEWER_END_REASONS,
  REVIEWER_IDLE_ENDED_BY,
  REVIEWER_IDLE_TIMEOUT_MS,
  REVIEWER_IDLE_TIMEOUT_SECONDS,
  REVIEWER_MAX_SEATS,
} from '../../src/modules/reviewer/domain/Reviewer.constants';
import { ARTICLE_DEFINITION, seedSystemRoles } from '../fixtures/Access.fixture';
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

const PASSWORD = 'correct horse battery staple';
const API = '/api/v1';
const AGENT = 'reviewer-idle-agent';
const IDLE_END_ACTION = 'reviewer.idle_end';
const ONE_SECOND_MS = 1_000;

const verifier = {
  isConfigured: true,
  verify: (): Promise<HumanCheckOutcome> => Promise.resolve('passed'),
} satisfies TurnstileVerifier;

describe('reviewer idle end (RV-16, D32; Postgres 17 via Testcontainers)', () => {
  let postgres: TestPostgres;
  let app: NestExpressApplication;
  let db: PrismaHandle;
  let owner: string;
  let idle: ReviewerIdleService;
  let ipCounter = 0;

  beforeAll(async () => {
    postgres = await startPostgres();
    const template = await createCoreTemplate(postgres.getConnectionUri());
    const databaseUrl = await template.fresh();
    db = openPrisma(databaseUrl);
    await seedSystemRoles(db.prisma);
    const registry = ContentTypeRegistry.fromDefinitions([ARTICLE_DEFINITION]);
    const client = new Client({ connectionString: databaseUrl });
    await client.connect();
    await client.query(
      planMigration(emptySnapshot(), [registry.resolve('article').definition]).statements.join(
        '\n',
      ),
    );
    await client.end();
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
    idle = app.get(ReviewerIdleService);
    await db.prisma.account.create({
      data: {
        email: 'idle-owner@example.test',
        displayName: 'Owner',
        passwordHash: await hashPassword(PASSWORD),
        status: 'active',
        role: { connect: { slug: 'owner' } },
      },
    });
    const login = await http()
      .post(`${API}/auth/login`)
      .set(from())
      .send({ email: 'idle-owner@example.test', password: PASSWORD });
    owner = (login.body as { accessToken: string }).accessToken;
    const enabled = await http()
      .put(`${API}/reviewer/settings`)
      .set(from())
      .set('Authorization', `Bearer ${owner}`)
      .send({ enabled: true });
    if (enabled.status !== 200) throw new Error(`reviewer toggle failed: ${enabled.status}`);
  });

  afterAll(async () => {
    await app?.close();
    await db?.close();
    await postgres?.stop();
  });

  afterEach(() => jest.restoreAllMocks());

  const http = () => request(app.getHttpServer());
  function from(): Record<string, string> {
    ipCounter += 1;
    return { 'X-Forwarded-For': `10.77.0.${ipCounter}` };
  }

  const freezeClockAt = (ms: number) => jest.spyOn(app.get(Clock), 'now').mockReturnValue(ms);

  /** A fresh session through the entry route, its last activity set to `lastActiveAt`. */
  async function enterActiveAt(lastActiveAt: Date) {
    await db.prisma.reviewerSession.deleteMany();
    const res = await http()
      .post(`${API}/reviewer/sessions`)
      .set({ ...from(), 'User-Agent': AGENT })
      .send({ visitorRole: 'recruiter', note: '<p>idle</p>', turnstileToken: 'token' });
    expect(res.status).toBe(201);
    const { accessToken } = res.body as { accessToken: string };
    const session = await db.prisma.reviewerSession.findFirstOrThrow({
      orderBy: { id: 'desc' },
      include: { account: true },
    });
    await db.prisma.reviewerSession.update({
      where: { id: session.id },
      data: { lastActiveAt },
    });
    return { ...session, accessToken };
  }

  /** A guarded request with the reviewer token. */
  const callWith = (accessToken: string) =>
    http().get(`${API}/auth/me`).set(from()).set('Authorization', `Bearer ${accessToken}`);

  const idleRowsOf = (reviewerSessionId: string) =>
    db.prisma.auditLog.findMany({
      where: {
        action: IDLE_END_ACTION,
        metadata: { path: ['reviewerSessionId'], equals: reviewerSessionId },
      },
    });

  const reload = (id: number) =>
    db.prisma.reviewerSession.findUniqueOrThrow({ where: { id }, include: { account: true } });

  it('keeps a session just under the idle length and ends one just over, at its idle moment', async () => {
    const lastActiveAt = new Date(Date.now() - 60 * ONE_SECOND_MS);
    const session = await enterActiveAt(lastActiveAt);
    const idleMomentMs = lastActiveAt.getTime() + REVIEWER_IDLE_TIMEOUT_MS;

    freezeClockAt(idleMomentMs - 1);
    await expect(idle.endIfIdle(session.id, REVIEWER_IDLE_ENDED_BY.REQUEST)).resolves.toBe(false);
    expect((await reload(session.id)).endedAt).toBeNull();
    expect(await idleRowsOf(session.account.documentId)).toHaveLength(0);

    freezeClockAt(idleMomentMs);
    await expect(idle.endIfIdle(session.id, REVIEWER_IDLE_ENDED_BY.REQUEST)).resolves.toBe(true);

    const ended = await reload(session.id);
    expect(ended.endedAt?.getTime()).toBe(idleMomentMs);
    expect(ended.endReason).toBe(REVIEWER_END_REASONS.IDLE);
    expect(ended.account.tokenVersion).toBe(session.account.tokenVersion + 1);
    const rows = await idleRowsOf(session.account.documentId);
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      actorType: 'system',
      actorId: null,
      ip: null,
      metadata: {
        reviewerSessionId: session.account.documentId,
        idleTimeoutSeconds: REVIEWER_IDLE_TIMEOUT_SECONDS,
        endedBy: REVIEWER_IDLE_ENDED_BY.REQUEST,
      },
    });

    const listed = await http()
      .get(`${API}/audit-logs`)
      .query({ reviewerOnly: true, reviewerSessionId: session.account.documentId })
      .set(from())
      .set('Authorization', `Bearer ${owner}`);
    expect(listed.status).toBe(200);
    expect(
      (listed.body as { data: { action: string }[] }).data.map((item) => item.action),
    ).toContain(IDLE_END_ACTION);
  });

  it('frees the seat at the idle moment: the owner log shows no held seat and a full house admits a new reviewer', async () => {
    const lastActiveAt = new Date(Date.now() - 60 * ONE_SECOND_MS);
    const session = await enterActiveAt(lastActiveAt);
    const idleMomentMs = lastActiveAt.getTime() + REVIEWER_IDLE_TIMEOUT_MS;
    const seatsInUse = async () => {
      const res = await http()
        .get(`${API}/reviewer/sessions`)
        .set(from())
        .set('Authorization', `Bearer ${owner}`);
      return (res.body as { meta: { seatsInUse: number } }).meta.seatsInUse;
    };

    freezeClockAt(idleMomentMs - 1);
    expect(await seatsInUse()).toBe(1);
    freezeClockAt(idleMomentMs);
    expect(await seatsInUse()).toBe(0);

    await idle.endIfIdle(session.id, REVIEWER_IDLE_ENDED_BY.JOB);
    expect(await seatsInUse()).toBe(0);

    for (let seat = 0; seat < REVIEWER_MAX_SEATS; seat += 1) {
      const res = await http()
        .post(`${API}/reviewer/sessions`)
        .set({ ...from(), 'User-Agent': `${AGENT}-${seat}` })
        .send({ visitorRole: 'recruiter', note: '<p>seat</p>', turnstileToken: 'token' });
      expect(res.status).toBe(201);
    }
  });

  it('leaves exactly one row when requests and the job end one session at once', async () => {
    const lastActiveAt = new Date(Date.now() - 60 * ONE_SECOND_MS);
    const session = await enterActiveAt(lastActiveAt);
    freezeClockAt(lastActiveAt.getTime() + REVIEWER_IDLE_TIMEOUT_MS + ONE_SECOND_MS);

    const results = await Promise.all([
      idle.endIfIdle(session.id, REVIEWER_IDLE_ENDED_BY.REQUEST),
      idle.endIfIdle(session.id, REVIEWER_IDLE_ENDED_BY.REQUEST),
      idle.endIfIdle(session.id, REVIEWER_IDLE_ENDED_BY.JOB),
    ]);

    expect(results.filter(Boolean)).toHaveLength(1);
    expect(await idleRowsOf(session.account.documentId)).toHaveLength(1);
    expect((await reload(session.id)).account.tokenVersion).toBe(session.account.tokenVersion + 1);
  });

  it('the job ends only the idle sessions it finds and a second run ends none', async () => {
    const lastActiveAt = new Date(Date.now() - 60 * ONE_SECOND_MS);
    const session = await enterActiveAt(lastActiveAt);
    freezeClockAt(lastActiveAt.getTime() + REVIEWER_IDLE_TIMEOUT_MS + ONE_SECOND_MS);

    await expect(idle.sweep()).resolves.toBe(1);
    await expect(idle.sweep()).resolves.toBe(0);

    expect(await idleRowsOf(session.account.documentId)).toHaveLength(1);
    expect((await reload(session.id)).endReason).toBe(REVIEWER_END_REASONS.IDLE);
  });

  it('writes no row for a session already ended by leave, replacement or switch-off', async () => {
    const lastActiveAt = new Date(Date.now() - 60 * ONE_SECOND_MS);
    const session = await enterActiveAt(lastActiveAt);
    const endedAt = new Date(lastActiveAt.getTime() + ONE_SECOND_MS);
    await db.prisma.reviewerSession.update({ where: { id: session.id }, data: { endedAt } });
    freezeClockAt(lastActiveAt.getTime() + REVIEWER_IDLE_TIMEOUT_MS + ONE_SECOND_MS);

    await expect(idle.endIfIdle(session.id, REVIEWER_IDLE_ENDED_BY.REQUEST)).resolves.toBe(false);
    await expect(idle.sweep()).resolves.toBe(0);

    const after = await reload(session.id);
    expect(after.endedAt).toEqual(endedAt);
    expect(after.endReason).toBeNull();
    expect(await idleRowsOf(session.account.documentId)).toHaveLength(0);
  });

  it('does not end idle a session whose pass expired before its idle moment', async () => {
    const lastActiveAt = new Date(Date.now() - 60 * ONE_SECOND_MS);
    const session = await enterActiveAt(lastActiveAt);
    await db.prisma.reviewerSession.update({
      where: { id: session.id },
      data: { expiresAt: new Date(lastActiveAt.getTime() + ONE_SECOND_MS) },
    });
    freezeClockAt(lastActiveAt.getTime() + REVIEWER_IDLE_TIMEOUT_MS + ONE_SECOND_MS);

    await expect(idle.endIfIdle(session.id, REVIEWER_IDLE_ENDED_BY.REQUEST)).resolves.toBe(false);

    expect((await reload(session.id)).endedAt).toBeNull();
    expect(await idleRowsOf(session.account.documentId)).toHaveLength(0);
  });

  describe('the per-request check (RV-16)', () => {
    it('a request just under the idle length keeps the session and restarts the idle length', async () => {
      const lastActiveAt = new Date(Date.now() - 60 * ONE_SECOND_MS);
      const session = await enterActiveAt(lastActiveAt);
      const justUnderMs = lastActiveAt.getTime() + REVIEWER_IDLE_TIMEOUT_MS - 1;
      freezeClockAt(justUnderMs);

      const res = await callWith(session.accessToken);

      expect(res.status).toBe(200);
      const after = await reload(session.id);
      expect(after.lastActiveAt.getTime()).toBe(justUnderMs);
      expect(after.endedAt).toBeNull();
      expect(await idleRowsOf(session.account.documentId)).toHaveLength(0);

      freezeClockAt(justUnderMs + REVIEWER_IDLE_TIMEOUT_MS - 1);
      expect((await callWith(session.accessToken)).status).toBe(200);
    });

    it('a request just over ends it at the idle moment with REVIEWER_SESSION_IDLE; the token is dead after', async () => {
      const lastActiveAt = new Date(Date.now() - 60 * ONE_SECOND_MS);
      const session = await enterActiveAt(lastActiveAt);
      const idleMomentMs = lastActiveAt.getTime() + REVIEWER_IDLE_TIMEOUT_MS;
      freezeClockAt(idleMomentMs);

      const res = await callWith(session.accessToken);

      expect(res.status).toBe(401);
      expect((res.body as { errorCode?: string }).errorCode).toBe('REVIEWER_SESSION_IDLE');
      const ended = await reload(session.id);
      expect(ended.endedAt?.getTime()).toBe(idleMomentMs);
      expect(ended.endReason).toBe(REVIEWER_END_REASONS.IDLE);
      expect(await idleRowsOf(session.account.documentId)).toHaveLength(1);

      const again = await callWith(session.accessToken);
      expect(again.status).toBe(401);
      expect((again.body as { errorCode?: string }).errorCode).not.toBe('REVIEWER_SESSION_IDLE');
      expect(await idleRowsOf(session.account.documentId)).toHaveLength(1);
    });

    it('answers the plain 401 and writes no row for a token of a session that already ended', async () => {
      const lastActiveAt = new Date(Date.now() - 60 * ONE_SECOND_MS);
      const session = await enterActiveAt(lastActiveAt);
      await db.prisma.reviewerSession.update({
        where: { id: session.id },
        data: { endedAt: new Date(lastActiveAt.getTime() + ONE_SECOND_MS) },
      });
      freezeClockAt(lastActiveAt.getTime() + REVIEWER_IDLE_TIMEOUT_MS + ONE_SECOND_MS);

      const res = await callWith(session.accessToken);

      expect(res.status).toBe(401);
      expect((res.body as { errorCode?: string }).errorCode).not.toBe('REVIEWER_SESSION_IDLE');
      expect((await reload(session.id)).endReason).toBeNull();
      expect(await idleRowsOf(session.account.documentId)).toHaveLength(0);
    });

    it('requests racing the job leave one row', async () => {
      const lastActiveAt = new Date(Date.now() - 60 * ONE_SECOND_MS);
      const session = await enterActiveAt(lastActiveAt);
      freezeClockAt(lastActiveAt.getTime() + REVIEWER_IDLE_TIMEOUT_MS + ONE_SECOND_MS);

      await Promise.all([
        callWith(session.accessToken),
        callWith(session.accessToken),
        idle.sweep(),
      ]);

      expect(await idleRowsOf(session.account.documentId)).toHaveLength(1);
    });
  });

  describe('the pass renewal (RV-16)', () => {
    /** One browser entering: the entry answer, the `name=value` pass cookie and the client address. */
    async function enterWithPass(lastActiveAt: Date) {
      await db.prisma.reviewerSession.deleteMany();
      const ip = `10.78.0.${(ipCounter += 1)}`;
      const entered = await http()
        .post(`${API}/reviewer/sessions`)
        .set({ 'X-Forwarded-For': ip, 'User-Agent': AGENT })
        .send({ visitorRole: 'recruiter', note: '<p>pass</p>', turnstileToken: 'token' });
      expect(entered.status).toBe(201);
      const setCookie = entered.headers['set-cookie'] as unknown as string[];
      const cookie = (setCookie[0] ?? '').split(';')[0] ?? '';
      const session = await db.prisma.reviewerSession.findFirstOrThrow({
        orderBy: { id: 'desc' },
      });
      await db.prisma.reviewerSession.update({
        where: { id: session.id },
        data: { lastActiveAt },
      });
      return { entered, cookie, ip, session };
    }

    const renew = (cookie: string, ip: string) =>
      http().post(`${API}/reviewer/pass/token`).set({
        'X-Forwarded-For': ip,
        'User-Agent': AGENT,
        Cookie: cookie,
        Origin: TEST_ADMIN_ORIGIN,
      });

    it('the entry and the renewal answers carry idleTimeoutSeconds', async () => {
      const { entered, cookie, ip } = await enterWithPass(new Date());

      expect((entered.body as { idleTimeoutSeconds: number }).idleTimeoutSeconds).toBe(
        REVIEWER_IDLE_TIMEOUT_SECONDS,
      );
      const renewed = await renew(cookie, ip);
      expect(renewed.status).toBe(200);
      expect((renewed.body as { idleTimeoutSeconds: number }).idleTimeoutSeconds).toBe(
        REVIEWER_IDLE_TIMEOUT_SECONDS,
      );
    });

    it('a renewal is no activity: last_active_at stays and the idle moment is not pushed back', async () => {
      const lastActiveAt = new Date(Date.now() - 60 * ONE_SECOND_MS);
      const { cookie, ip, session } = await enterWithPass(lastActiveAt);

      expect((await renew(cookie, ip)).status).toBe(200);

      expect((await reload(session.id)).lastActiveAt).toEqual(lastActiveAt);
    });

    it('a renewal just under the idle length renews; just over answers 401 REVIEWER_SESSION_IDLE, clears the cookie and leaves one row', async () => {
      const lastActiveAt = new Date(Date.now() - 60 * ONE_SECOND_MS);
      const { cookie, ip, session } = await enterWithPass(lastActiveAt);
      const idleMomentMs = lastActiveAt.getTime() + REVIEWER_IDLE_TIMEOUT_MS;

      freezeClockAt(idleMomentMs - 1);
      expect((await renew(cookie, ip)).status).toBe(200);

      freezeClockAt(idleMomentMs);
      const idleAnswer = await renew(cookie, ip);
      expect(idleAnswer.status).toBe(401);
      expect((idleAnswer.body as { errorCode: string }).errorCode).toBe('REVIEWER_SESSION_IDLE');
      const cleared = (idleAnswer.headers['set-cookie'] as unknown as string[]).join(';');
      expect(cleared).toMatch(/Expires=Thu, 01 Jan 1970/);

      const again = await renew(cookie, ip);
      expect(again.status).toBe(401);
      expect((again.body as { errorCode: string }).errorCode).toBe('REVIEWER_SESSION_IDLE');
      const rows = await idleRowsOf((await reload(session.id)).account.documentId);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ metadata: { endedBy: REVIEWER_IDLE_ENDED_BY.REQUEST } });
    });

    it('a renewal after the job ended the session answers REVIEWER_SESSION_IDLE with no second row', async () => {
      const lastActiveAt = new Date(Date.now() - 60 * ONE_SECOND_MS);
      const { cookie, ip, session } = await enterWithPass(lastActiveAt);
      freezeClockAt(lastActiveAt.getTime() + REVIEWER_IDLE_TIMEOUT_MS + ONE_SECOND_MS);
      await expect(idle.sweep()).resolves.toBe(1);

      const res = await renew(cookie, ip);

      expect(res.status).toBe(401);
      expect((res.body as { errorCode: string }).errorCode).toBe('REVIEWER_SESSION_IDLE');
      const rows = await idleRowsOf((await reload(session.id)).account.documentId);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ metadata: { endedBy: REVIEWER_IDLE_ENDED_BY.JOB } });
    });

    it('a renewal from another IP gets the plain REVIEWER_PASS_INVALID, not the idle answer', async () => {
      const lastActiveAt = new Date(Date.now() - 60 * ONE_SECOND_MS);
      const { cookie } = await enterWithPass(lastActiveAt);
      freezeClockAt(lastActiveAt.getTime() + REVIEWER_IDLE_TIMEOUT_MS + ONE_SECOND_MS);

      const res = await renew(cookie, '10.99.0.1');

      expect(res.status).toBe(401);
      expect((res.body as { errorCode: string }).errorCode).toBe('REVIEWER_PASS_INVALID');
    });
  });
});
