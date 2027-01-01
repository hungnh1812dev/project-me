import type { NestExpressApplication } from '@nestjs/platform-express';
import { decode, sign } from 'jsonwebtoken';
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
import { REVIEWER_SEAT_RELEASE_DELAY_MS } from '../../src/modules/reviewer/domain/Reviewer.constants';
import {
  ARTICLE_DEFINITION,
  seedRolePermissions,
  seedSystemRoles,
} from '../fixtures/Access.fixture';
import { createCoreTemplate } from '../fixtures/CoreDb.fixture';
import { COLLECTION_DOCUMENTS } from '../fixtures/DocumentRoutes.fixture';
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
const REVIEWER_READ_ONLY = 'REVIEWER_READ_ONLY';
const REVIEWER_RATE_LIMIT_PER_MINUTE = 120;
const AGENT = 'reviewer-activity-agent';
const REQUEST_ACTION = 'reviewer.request';
const ROW_WAIT_MS = 5_000;
const ROW_POLL_MS = 50;
const QUIET_PERIOD_MS = 400;
const EXPIRED_BY_SECONDS = 60;
const TOKEN_LIFETIME_SECONDS = 15 * 60;
const REFUSED_ROWS_PER_MINUTE = 10;
const VALID_ROWS_PER_MINUTE = 150;
const CALLS_PER_UNGUARDED_ROUTE = 25;
const CALLS_OVER_VALID_LIMIT = 160;
/** Header `{"typ":"JWT"}`, payload `notjson`: jws JSON.parses it without a try (AL-B-security#1). */
const TYP_JWT_NON_JSON_PAYLOAD = 'eyJ0eXAiOiJKV1QifQ.bm90anNvbg.x';
const DOCUMENT_ID = 'c0ffee00c0ffee00c0ffee00';
const IP_HMAC_PATTERN = /^[0-9a-f]{64}$/;

const verifier = {
  isConfigured: true,
  verify: (): Promise<HumanCheckOutcome> => Promise.resolve('passed'),
} satisfies TurnstileVerifier;

interface Entered {
  readonly ip: string;
  readonly token: string;
  readonly cookie: string;
  readonly sessionId: string;
}

describe('reviewer activity rows (SA-4; Postgres 17 via Testcontainers)', () => {
  let postgres: TestPostgres;
  let app: NestExpressApplication;
  let db: PrismaHandle;
  let owner: string;
  let ipCounter = 0;

  beforeAll(async () => {
    postgres = await startPostgres();
    const template = await createCoreTemplate(postgres.getConnectionUri());
    const databaseUrl = await template.fresh();
    db = openPrisma(databaseUrl);
    await seedSystemRoles(db.prisma);
    await seedRolePermissions(db.prisma);
    await db.prisma.role.update({
      where: { slug: 'reviewer' },
      data: { permissions: { create: [{ subject: '*', action: 'read' as const }] } },
    });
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
    await db.prisma.account.create({
      data: {
        email: 'sa4-owner@example.test',
        displayName: 'Owner',
        passwordHash: await hashPassword(PASSWORD),
        status: 'active',
        role: { connect: { slug: 'owner' } },
      },
    });
    const login = await http()
      .post(`${API}/auth/login`)
      .set(from())
      .send({ email: 'sa4-owner@example.test', password: PASSWORD });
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

  const http = () => request(app.getHttpServer());
  function from(): Record<string, string> {
    ipCounter += 1;
    return { 'X-Forwarded-For': `10.88.0.${ipCounter}` };
  }

  /** A fresh reviewer: its token, pass cookie, entry IP and session id (the account `document_id`). */
  async function enter(): Promise<Entered> {
    // Seats are few (RV-5); end the earlier sessions long enough ago to free them.
    await db.prisma.reviewerSession.updateMany({
      data: { endedAt: new Date(Date.now() - REVIEWER_SEAT_RELEASE_DELAY_MS - 1_000) },
    });
    const ip = from()['X-Forwarded-For'] as string;
    const res = await http()
      .post(`${API}/reviewer/sessions`)
      .set({ 'X-Forwarded-For': ip, 'User-Agent': AGENT })
      .send({ visitorRole: 'recruiter', note: '<p>sa4</p>', turnstileToken: 'token' });
    expect(res.status).toBe(201);
    const { accessToken } = res.body as { accessToken: string };
    const header = (res.headers['set-cookie'] as unknown as string[])[0] ?? '';
    const payload = JSON.parse(
      Buffer.from(accessToken.split('.')[1] ?? '', 'base64url').toString(),
    ) as { sub: string };
    return { ip, token: accessToken, cookie: header.split(';')[0] ?? '', sessionId: payload.sub };
  }

  /** The reviewer's token re-signed with the same claims, `secondsAgo` past its expiry. */
  function expiredTokenOf(who: Entered, secondsAgo: number): string {
    const claims = decode(who.token, { complete: true });
    if (claims === null || typeof claims.payload === 'string') throw new Error('bad token');
    const { exp: _exp, iat: _iat, ...rest } = claims.payload;
    return sign(rest, TEST_SECRET_32_BYTES, {
      algorithm: 'HS256',
      keyid: TEST_JWT_KID,
      expiresIn: -secondsAgo,
    });
  }

  const asReviewer = (who: Entered) => ({
    Authorization: `Bearer ${who.token}`,
    'X-Forwarded-For': who.ip,
    'User-Agent': AGENT,
  });

  async function accountIdOf(who: Entered): Promise<number> {
    const account = await db.prisma.account.findUniqueOrThrow({
      where: { documentId: who.sessionId },
    });
    return account.id;
  }

  const rowsOf = (sessionId: string) =>
    db.prisma.auditLog.findMany({
      where: {
        action: REQUEST_ACTION,
        metadata: { path: ['reviewerSessionId'], equals: sessionId },
      },
      orderBy: { id: 'asc' },
    });

  /** The row is written after the answer is sent: wait for it. */
  async function rowsAfter(sessionId: string, count: number) {
    const deadline = Date.now() + ROW_WAIT_MS;
    let rows = await rowsOf(sessionId);
    while (rows.length < count && Date.now() < deadline) {
      await new Promise((resolve) => setTimeout(resolve, ROW_POLL_MS));
      rows = await rowsOf(sessionId);
    }
    return rows;
  }

  const countAllRows = () => db.prisma.auditLog.count({ where: { action: REQUEST_ACTION } });

  async function expectNoNewRows(act: () => Promise<unknown>): Promise<void> {
    const before = await countAllRows();
    await act();
    await new Promise((resolve) => setTimeout(resolve, QUIET_PERIOD_MS));
    expect(await countAllRows()).toBe(before);
  }

  it('records an allowed GET with the pattern, status and IP HMAC, and no query value', async () => {
    const who = await enter();
    const res = await http().get(`${COLLECTION_DOCUMENTS}/article?pageSize=7`).set(asReviewer(who));
    expect(res.status).toBe(200);

    const rows = await rowsAfter(who.sessionId, 1);
    expect(rows).toHaveLength(1);
    const [row] = rows;
    expect(row).toMatchObject({
      actorType: 'account',
      subject: 'article',
      metadata: {
        reviewerSessionId: who.sessionId,
        method: 'GET',
        routePattern: '/documents/collection/:slug',
        status: 200,
      },
    });
    expect(row?.actorId).not.toBeNull();
    expect(row?.ipHash).toMatch(IP_HMAC_PATTERN);
    expect(row?.ip).toBeNull();
    expect(row?.requestId).toBe(res.headers['x-request-id']);
    const stored = JSON.stringify(row, (_key, value: unknown) =>
      typeof value === 'bigint' ? value.toString() : value,
    );
    expect(stored).not.toContain(who.ip);
    expect(stored).not.toContain('pageSize');
    expect(stored).not.toContain('=7');
  });

  it('records a refused POST (403 REVIEWER_READ_ONLY) and a refused query (400)', async () => {
    const who = await enter();
    const refusedWrite = await http()
      .post(`${COLLECTION_DOCUMENTS}/article`)
      .set(asReviewer(who))
      .send({});
    expect((refusedWrite.body as { errorCode?: string }).errorCode).toBe(REVIEWER_READ_ONLY);
    const refusedQuery = await http()
      .get(`${COLLECTION_DOCUMENTS}/article?pageSize=1000`)
      .set(asReviewer(who));
    expect(refusedQuery.status).toBe(400);

    const rows = await rowsAfter(who.sessionId, 2);
    expect(rows.map((row) => row.metadata)).toEqual([
      expect.objectContaining({
        method: 'POST',
        routePattern: '/documents/collection/:slug',
        status: 403,
      }),
      expect.objectContaining({
        method: 'GET',
        routePattern: '/documents/collection/:slug',
        status: 400,
      }),
    ]);
    expect(rows.map((row) => row.subject)).toEqual(['article', 'article']);
    expect(JSON.stringify(rows.map((row) => row.metadata))).not.toContain('1000');
  });

  it('records a rate-limited call (429) and an unknown route as unmatched', async () => {
    const who = await enter();
    // Freeze the limiter clock so the fixed window cannot roll over mid-burst (AL-B-qc#1).
    const frozenAt = Date.now();
    const frozenClock = jest.spyOn(app.get(Clock), 'now').mockReturnValue(frozenAt);
    try {
      for (let count = 0; count < REVIEWER_RATE_LIMIT_PER_MINUTE; count += 1) {
        // A successful read that is no document read writes no row (SA-4).
        await http().get(`${API}/content-types`).set(asReviewer(who));
      }
      const limited = await http().get(`${API}/content-types`).set(asReviewer(who));
      expect(limited.status).toBe(429);
    } finally {
      frozenClock.mockRestore();
    }

    const rows = await rowsAfter(who.sessionId, 1);
    expect(rows).toHaveLength(1);
    expect(rows.at(-1)?.metadata).toMatchObject({ routePattern: '/content-types', status: 429 });

    const other = await enter();
    const unknown = await http().get(`${API}/no-such-route/secret-value`).set(asReviewer(other));
    expect(unknown.status).toBe(404);
    const [row] = await rowsAfter(other.sessionId, 1);
    expect(row?.metadata).toMatchObject({ routePattern: 'unmatched', status: 404 });
    expect(JSON.stringify(row?.metadata)).not.toContain('secret-value');
    expect(row?.actorId).toBe(await accountIdOf(other));
  });

  it('records nothing for a successful request that reads no document', async () => {
    const who = await enter();
    await expectNoNewRows(async () => {
      for (const path of ['reviewer/status', 'auth/me', 'content-types', 'content-types/article']) {
        expect((await http().get(`${API}/${path}`).set(asReviewer(who))).status).toBe(200);
      }
    });
  });

  it('shows no deleted_account row to the owner while the reviewer account exists', async () => {
    const who = await enter();
    await http().get(`${API}/no-such-route`).set(asReviewer(who));
    await http()
      .get(`${COLLECTION_DOCUMENTS}/article`)
      .set({
        ...asReviewer(who),
        Authorization: `Bearer ${expiredTokenOf(who, EXPIRED_BY_SECONDS)}`,
      });
    await rowsAfter(who.sessionId, 2);

    const listed = await http()
      .get(`${API}/audit-logs?reviewerOnly=true&reviewerSessionId=${who.sessionId}`)
      .set({ Authorization: `Bearer ${owner}`, ...from() });
    expect(listed.status).toBe(200);
    const rows = (listed.body as { data: { action: string; actor: { type: string } }[] }).data;
    const requestRows = rows.filter((r) => r.action === REQUEST_ACTION);
    expect(requestRows).toHaveLength(2);
    expect(requestRows.map((r) => r.actor.type)).toEqual(['account', 'account']);
  });

  it('records nothing for a pass renewal, accepted or refused', async () => {
    const who = await enter();
    const renew = (cookie: string) =>
      http()
        .post(`${API}/reviewer/pass/token`)
        .set({ 'X-Forwarded-For': who.ip, 'User-Agent': AGENT, Origin: TEST_ADMIN_ORIGIN })
        .set('Cookie', cookie);
    await expectNoNewRows(async () => {
      expect((await renew(who.cookie)).status).toBe(200);
      expect((await renew('__Secure-abyss_reviewer=not-a-pass')).status).toBe(401);
    });
  });

  it('writes one reviewer.session_ended row for End review and for the toggle off', async () => {
    const endsOf = (sessionId: string) =>
      db.prisma.auditLog.findMany({
        where: {
          action: 'reviewer.session_ended',
          metadata: { path: ['reviewerSessionId'], equals: sessionId },
        },
      });
    const toggle = (enabled: boolean) =>
      http()
        .put(`${API}/reviewer/settings`)
        .set({ Authorization: `Bearer ${owner}`, ...from() })
        .send({ enabled });

    const leaver = await enter();
    const left = await http()
      .delete(`${API}/reviewer/pass`)
      .set({ 'X-Forwarded-For': leaver.ip, 'User-Agent': AGENT, Origin: TEST_ADMIN_ORIGIN })
      .set('Cookie', leaver.cookie);
    expect(left.status).toBe(204);

    const stayer = await enter();
    expect((await toggle(false)).status).toBe(200);
    expect((await toggle(true)).status).toBe(200);

    const [leftRow, ...moreLeft] = await endsOf(leaver.sessionId);
    expect(moreLeft).toEqual([]);
    expect(leftRow).toMatchObject({
      actorId: await accountIdOf(leaver),
      metadata: { endedBy: 'left' },
    });
    const [offRow, ...moreOff] = await endsOf(stayer.sessionId);
    expect(moreOff).toEqual([]);
    expect(offRow?.metadata).toMatchObject({ endedBy: 'switched_off' });
    expect(offRow?.actorId).not.toBe(await accountIdOf(stayer));
  });

  it('records a path document id and a GraphQL call as patterns, never the id or query text', async () => {
    const who = await enter();
    const byId = await http()
      .get(`${COLLECTION_DOCUMENTS}/article/${DOCUMENT_ID}?q=secret`)
      .set(asReviewer(who));
    expect(byId.status).toBeGreaterThanOrEqual(200);
    const graphql = await http()
      .post(`${API}/graphql`)
      .set(asReviewer(who))
      .send({ query: '{ secretQueryText }' });
    expect(graphql.status).toBeGreaterThanOrEqual(200);

    const rows = await rowsAfter(who.sessionId, 2);
    expect(rows.map((row) => row.metadata)).toEqual([
      expect.objectContaining({
        method: 'GET',
        routePattern: '/documents/collection/:slug/:documentId',
      }),
      expect.objectContaining({ method: 'POST', routePattern: '/graphql' }),
    ]);
    const stored = JSON.stringify(rows.map((row) => row.metadata));
    expect(stored).not.toContain(DOCUMENT_ID);
    expect(stored).not.toContain('secret');
  });

  it('records a call with an expired reviewer token under the reviewer account', async () => {
    const who = await enter();
    const expired = expiredTokenOf(who, EXPIRED_BY_SECONDS);
    const res = await http()
      .get(`${COLLECTION_DOCUMENTS}/article`)
      .set({ ...asReviewer(who), Authorization: `Bearer ${expired}` });
    expect(res.status).toBe(401);

    const [row] = await rowsAfter(who.sessionId, 1);
    expect(row?.actorId).toBe(await accountIdOf(who));
    expect(row?.metadata).toMatchObject({
      reviewerSessionId: who.sessionId,
      routePattern: '/documents/collection/:slug',
      status: 401,
    });
    expect(row?.subject).toBe('article');
  });

  it('keeps the system subject of a route refused with 401', async () => {
    const who = await enter();
    const expired = expiredTokenOf(who, EXPIRED_BY_SECONDS);
    const res = await http()
      .get(`${API}/roles`)
      .set({ ...asReviewer(who), Authorization: `Bearer ${expired}` });
    expect(res.status).toBe(401);

    const [row] = await rowsAfter(who.sessionId, 1);
    expect(row?.subject).toBe('roles');
  });

  it('records nothing for a token more than one token lifetime past its expiry', async () => {
    const who = await enter();
    const stale = expiredTokenOf(who, TOKEN_LIFETIME_SECONDS + EXPIRED_BY_SECONDS);
    await expectNoNewRows(async () => {
      const res = await http()
        .get(`${COLLECTION_DOCUMENTS}/article`)
        .set({ ...asReviewer(who), Authorization: `Bearer ${stale}` });
      expect(res.status).toBe(401);
    });
    expect(await rowsOf(who.sessionId)).toHaveLength(0);
  });

  it('records at most 10 refused-token requests per reviewer session per minute', async () => {
    const who = await enter();
    const expired = expiredTokenOf(who, EXPIRED_BY_SECONDS);
    for (let i = 0; i < REFUSED_ROWS_PER_MINUTE + 3; i += 1) {
      const res = await http()
        .get(`${COLLECTION_DOCUMENTS}/article`)
        .set({ ...asReviewer(who), Authorization: `Bearer ${expired}` });
      expect(res.status).toBe(401);
    }
    await rowsAfter(who.sessionId, REFUSED_ROWS_PER_MINUTE);
    await new Promise((resolve) => setTimeout(resolve, QUIET_PERIOD_MS));
    expect(await rowsOf(who.sessionId)).toHaveLength(REFUSED_ROWS_PER_MINUTE);
  });

  it('records each valid-token call on an unknown route, and none of its public route calls', async () => {
    const who = await enter();
    for (let i = 0; i < CALLS_PER_UNGUARDED_ROUTE; i += 1) {
      expect((await http().get(`${API}/no-such-route`).set(asReviewer(who))).status).toBe(404);
      expect((await http().get(`${API}/reviewer/status`).set(asReviewer(who))).status).toBe(200);
    }
    const rows = await rowsAfter(who.sessionId, CALLS_PER_UNGUARDED_ROUTE);
    await new Promise((resolve) => setTimeout(resolve, QUIET_PERIOD_MS));
    expect(await rowsOf(who.sessionId)).toHaveLength(CALLS_PER_UNGUARDED_ROUTE);
    expect(rows.length).toBe(CALLS_PER_UNGUARDED_ROUTE);
  });

  it('caps valid-token rows at 150 per session per minute without changing the answers', async () => {
    const who = await enter();
    const statuses: number[] = [];
    for (let i = 0; i < CALLS_OVER_VALID_LIMIT; i += 1) {
      statuses.push(
        (await http().get(`${COLLECTION_DOCUMENTS}/article`).set(asReviewer(who))).status,
      );
    }
    expect(statuses.slice(0, REVIEWER_RATE_LIMIT_PER_MINUTE).every((code) => code === 200)).toBe(
      true,
    );
    expect(statuses.slice(REVIEWER_RATE_LIMIT_PER_MINUTE).every((code) => code === 429)).toBe(true);
    await rowsAfter(who.sessionId, VALID_ROWS_PER_MINUTE);
    await new Promise((resolve) => setTimeout(resolve, QUIET_PERIOD_MS));
    expect(await rowsOf(who.sessionId)).toHaveLength(VALID_ROWS_PER_MINUTE);
  });

  it('keeps the refused-token limit for a revoked token that has not expired, on an unguarded route', async () => {
    const who = await enter();
    await db.prisma.account.update({
      where: { documentId: who.sessionId },
      data: { tokenVersion: { increment: 1 } },
    });
    for (let i = 0; i < REFUSED_ROWS_PER_MINUTE + 5; i += 1) {
      expect((await http().get(`${API}/no-such-route`).set(asReviewer(who))).status).toBe(404);
    }
    await rowsAfter(who.sessionId, REFUSED_ROWS_PER_MINUTE);
    await new Promise((resolve) => setTimeout(resolve, QUIET_PERIOD_MS));
    expect(await rowsOf(who.sessionId)).toHaveLength(REFUSED_ROWS_PER_MINUTE);
  });

  it('answers a typ-JWT token with a non-JSON payload, records nothing and keeps serving', async () => {
    await expectNoNewRows(async () => {
      const auth = { Authorization: `Bearer ${TYP_JWT_NON_JSON_PAYLOAD}` };
      const unknown = await http()
        .get(`${API}/anything`)
        .set({ ...auth, ...from() });
      expect(unknown.status).toBe(404);
      const guarded = await http()
        .get(`${COLLECTION_DOCUMENTS}/article`)
        .set({ ...auth, ...from() });
      expect(guarded.status).toBe(401);
    });
    const who = await enter();
    expect((await http().get(`${COLLECTION_DOCUMENTS}/article`).set(asReviewer(who))).status).toBe(
      200,
    );
  });

  it('records nothing for the owner, an API token, a forged token or no token', async () => {
    const created = await http()
      .post(`${API}/api-tokens`)
      .set({ Authorization: `Bearer ${owner}`, ...from() })
      .send({ name: 'sa4', scope: { permissions: [{ subject: 'article', action: 'read' }] } });
    expect(created.status).toBe(201);
    const { token: apiToken } = created.body as { token: string };
    const who = await enter();
    const forged = `${who.token.slice(0, -4)}AAAA`;
    await expectNoNewRows(async () => {
      for (const authorization of [`Bearer ${owner}`, `Bearer ${apiToken}`, `Bearer ${forged}`]) {
        await http()
          .get(`${COLLECTION_DOCUMENTS}/article`)
          .set({ Authorization: authorization, ...from() });
      }
      await http().get(`${API}/reviewer/status`).set(from());
    });
  });

  it('keeps the rows after the reviewer account is deleted, and the owner lists them', async () => {
    const who = await enter();
    await http().get(`${COLLECTION_DOCUMENTS}/article`).set(asReviewer(who));
    await rowsAfter(who.sessionId, 1);

    await db.prisma.account.delete({ where: { documentId: who.sessionId } });

    const [row] = await rowsOf(who.sessionId);
    expect(row?.actorId).toBeNull();
    expect(row?.metadata).toMatchObject({ reviewerSessionId: who.sessionId });

    const listed = await http()
      .get(`${API}/audit-logs?reviewerOnly=true&reviewerSessionId=${who.sessionId}`)
      .set({ Authorization: `Bearer ${owner}`, ...from() });
    expect(listed.status).toBe(200);
    const { data } = listed.body as { data: { action: string; actor: unknown }[] };
    const actions = data.map((r) => r.action);
    expect(data.map((r) => r.actor)).toEqual(
      data.map(() => ({ type: 'reviewer_session', sessionId: who.sessionId })),
    );
    expect(actions).toEqual(expect.arrayContaining([REQUEST_ACTION, 'reviewer.session_created']));
    const created = await db.prisma.auditLog.findFirstOrThrow({
      where: { action: 'reviewer.session_created' },
      orderBy: { id: 'desc' },
    });
    expect(created.authMethod).toBe('reviewer_pass');
    expect(created.ip).toBeNull();
  });
});
