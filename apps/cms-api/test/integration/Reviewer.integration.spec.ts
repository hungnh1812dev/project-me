import { randomUUID } from 'node:crypto';

import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Kysely } from 'kysely';
import { Client } from 'pg';
import request from 'supertest';

import { Clock } from '../../src/common/time/Clock.service';
import {
  openPrisma,
  type PrismaHandle,
} from '../../src/infrastructure/database/PrismaClient.adapter';
import { createContentDb } from '../../src/modules/content-engine/adapters/ContentDatabase.adapter';
import { KyselyContentRepository } from '../../src/modules/content-engine/adapters/KyselyContent.repository';
import type { ContentDatabase } from '../../src/modules/content-engine/adapters/TreeLoader.adapter';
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
import {
  REVIEWER_ACCESS_TOKEN_TTL_MS,
  REVIEWER_MAX_SEATS,
  REVIEWER_MAX_SEATS_PER_IP,
  REVIEWER_PASS_TTL_MS,
  REVIEWER_SEAT_RELEASE_DELAY_MS,
} from '../../src/modules/reviewer/domain/Reviewer.constants';
import { ReviewerCleanupJob } from '../../src/modules/reviewer/jobs/ReviewerCleanup.job';
import { AUDIT_ACTIONS } from '../../src/modules/security-audit';
import {
  ARTICLE_DEFINITION,
  seedRolePermissions,
  seedSystemRoles,
} from '../fixtures/Access.fixture';
import { inContentUnit } from '../fixtures/ContentUnit.fixture';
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
const REVIEWER = '/api/v1/reviewer';
const LOGIN = '/api/v1/auth/login';
const DOCS = `${COLLECTION_DOCUMENTS}/article`;
const OCTET_RANGE = 250;

let ipCounter = 0;
function nextIp(): string {
  ipCounter += 1;
  return `10.31.${Math.floor(ipCounter / OCTET_RANGE)}.${(ipCounter % OCTET_RANGE) + 1}`;
}

/** The guard is bypassed here (`HumanCheck.integration.spec.ts` covers it); the status reads `isConfigured`. */
const verifier = {
  isConfigured: true,
  verify: (): Promise<HumanCheckOutcome> => Promise.resolve('passed'),
} satisfies TurnstileVerifier;

const SESSION_BODY = {
  visitorRole: 'recruiter',
  note: '<p>hello <strong>there</strong></p>',
  turnstileToken: 'token',
};

describe('reviewer backend (T31, D2; Postgres 17 via Testcontainers)', () => {
  let postgres: TestPostgres;
  let app: NestExpressApplication;
  let db: PrismaHandle;
  let content: Kysely<ContentDatabase>;
  let owner: string;
  let admin: string;
  let clockOffset = 0;

  beforeAll(async () => {
    postgres = await startPostgres();
    const template = await createCoreTemplate(postgres.getConnectionUri());
    const databaseUrl = await template.fresh();
    db = openPrisma(databaseUrl);
    await seedSystemRoles(db.prisma);
    await seedRolePermissions(db.prisma);
    // The reviewer role starts empty (RV-6): the Owner's grant, as the console needs it.
    await db.prisma.role.update({
      where: { slug: 'reviewer' },
      data: {
        permissions: {
          create: [
            { subject: '*', action: 'read' },
            { subject: 'media', action: 'read' },
          ],
        },
      },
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
    content = createContentDb(databaseUrl);
    const repository = new KyselyContentRepository(registry);
    await inContentUnit(content, async (unit) => {
      for (const [published, title] of [
        [true, 'Live'],
        [false, 'Draft only'],
      ] as const) {
        await repository.insertTree(unit, 'article', {
          documentId: randomUUID(),
          publishedAt: published ? new Date() : null,
          values: { title, body: '<p>x</p>', priority: 1 },
          components: {},
        });
      }
    });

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
        {
          token: ContentRegistry,
          value: { registry: () => Promise.resolve(registry) },
        },
        { token: TURNSTILE_VERIFIER, value: verifier },
      ],
    );
    const realNow = Date.now.bind(Date);
    jest.spyOn(app.get(Clock), 'now').mockImplementation(() => realNow() + clockOffset);
    owner = await signedIn('owner');
    admin = await signedIn('admin');
  });

  afterAll(async () => {
    await app?.close();
    await content?.destroy();
    await db?.close();
    await postgres?.stop();
  });

  const http = () => request(app.getHttpServer());
  const from = (ip = nextIp()) => ({ 'X-Forwarded-For': ip });
  const bearer = (token: string, ip = nextIp()) => ({
    Authorization: `Bearer ${token}`,
    ...from(ip),
  });
  let accountCount = 0;

  async function signedIn(roleSlug: string): Promise<string> {
    accountCount += 1;
    const email = `t31-user${accountCount}@example.test`;
    await db.prisma.account.create({
      data: {
        email,
        displayName: `User ${accountCount}`,
        passwordHash: await hashPassword(PASSWORD),
        status: 'active',
        role: { connect: { slug: roleSlug } },
      },
    });
    const res = await http().post(LOGIN).set(from()).send({ email, password: PASSWORD });
    expect(res.status).toBe(200);
    return (res.body as { accessToken: string }).accessToken;
  }

  const setEnabled = (enabled: boolean, token = owner) =>
    http().put(`${REVIEWER}/settings`).set(bearer(token)).send({ enabled });

  const startSession = (body: object = SESSION_BODY, ip = nextIp()) =>
    http().post(`${REVIEWER}/sessions`).set(from(ip)).send(body);

  const AGENT = 'reviewer-test-agent';
  const passRequests = {
    renew: (cookie: string | undefined, ip: string, origin: string | null = TEST_ADMIN_ORIGIN) =>
      passCall(http().post(`${REVIEWER}/pass/token`), cookie, ip, origin),
    leave: (cookie: string | undefined, ip: string, origin: string | null = TEST_ADMIN_ORIGIN) =>
      passCall(http().delete(`${REVIEWER}/pass`), cookie, ip, origin),
  };
  function passCall(
    call: request.Test,
    cookie: string | undefined,
    ip: string,
    origin: string | null,
    agent = AGENT,
  ): request.Test {
    call.set(from(ip)).set('User-Agent', agent);
    if (cookie !== undefined) call.set('Cookie', cookie);
    if (origin !== null) call.set('Origin', origin);
    return call;
  }

  /** Enters as one browser: the access token, and the `name=value` pass cookie to send back. */
  async function enter(ip = nextIp(), cookie?: string) {
    const call = http().post(`${REVIEWER}/sessions`).set(from(ip)).set('User-Agent', AGENT);
    if (cookie !== undefined) call.set('Cookie', cookie);
    const res = await call.send(SESSION_BODY);
    expect(res.status).toBe(201);
    const header = (res.headers['set-cookie'] as unknown as string[] | undefined)?.[0] ?? '';
    return {
      ip,
      res,
      header,
      cookie: header.split(';')[0] ?? '',
      accessToken: (res.body as { accessToken: string }).accessToken,
    };
  }

  /**
   * Releases every seat long enough ago, but leaves the sessions open: a valid token of an ended
   * session is a 401 (D32), and these tests keep using their tokens.
   */
  async function freeSeats(): Promise<void> {
    await db.prisma.reviewerSession.updateMany({
      where: { endedAt: null },
      data: {
        seatReleasedAt: new Date(Date.now() + clockOffset - REVIEWER_SEAT_RELEASE_DELAY_MS - 1_000),
      },
    });
  }

  async function newReviewerToken(): Promise<string> {
    const res = await startSession();
    expect(res.status).toBe(201);
    return (res.body as { accessToken: string }).accessToken;
  }

  it('is off by default: status false, session creation 403', async () => {
    const status = await http().get(`${REVIEWER}/status`).set(from());
    expect(status.body).toEqual({ enabled: false, isOpen: false });
    const res = await startSession();
    expect(res.status).toBe(403);
    expect(res.body).toMatchObject({ errorCode: 'REVIEWER_DISABLED' });
  });

  it('settings are owner only (401 anonymous, 403 admin) and listing too', async () => {
    expect((await http().put(`${REVIEWER}/settings`).set(from()).send({})).status).toBe(401);
    expect((await setEnabled(true, admin)).status).toBe(403);
    expect((await http().get(`${REVIEWER}/sessions`).set(bearer(admin))).status).toBe(403);
    expect((await setEnabled(true, owner)).status).toBe(200);
    const bad = await http()
      .put(`${REVIEWER}/settings`)
      .set(bearer(owner))
      .send({ enabled: 'yes' });
    expect(bad.status).toBe(400);
    const status = await http().get(`${REVIEWER}/status`).set(from());
    expect(status.body).toEqual({ enabled: true, isOpen: true });
    const audit = await db.prisma.auditLog.findMany({
      where: { action: AUDIT_ACTIONS.REVIEWER_SETTINGS_CHANGED },
    });
    expect(audit.length).toBeGreaterThan(0);
  });

  it('creates a read-only session with a 15-minute token and a 48 h pass: published only, drafts 400, writes 403', async () => {
    const ip = nextIp();
    const res = await startSession(SESSION_BODY, ip);
    expect(res.status).toBe(201);
    const body = res.body as { accessToken: string; expiresAt: string };
    expect(res.headers['cache-control']).toBe('no-store');
    const [setCookie = ''] = res.headers['set-cookie'] as unknown as string[];
    expect(setCookie).toMatch(/^__Secure-abyss_reviewer=[A-Za-z0-9_-]{43};/);
    expect(setCookie).toContain('Path=/api/v1/reviewer');
    expect(setCookie).toContain('HttpOnly');
    expect(setCookie).toContain('Secure');
    expect(setCookie).toContain('SameSite=Strict');
    expect(setCookie).toContain(`Max-Age=${REVIEWER_PASS_TTL_MS / 1_000}`);
    expect(setCookie).not.toContain('Domain');
    expect(JSON.stringify(res.body)).not.toContain(setCookie.split(';')[0]?.split('=')[1] ?? 'x');
    const ttl = new Date(body.expiresAt).getTime() - Date.now();
    expect(ttl).toBeGreaterThan(REVIEWER_ACCESS_TOKEN_TTL_MS - 60_000);
    expect(ttl).toBeLessThanOrEqual(REVIEWER_ACCESS_TOKEN_TTL_MS);

    const me = await http().get('/api/v1/auth/me').set(bearer(body.accessToken));
    expect(me.status).toBe(200);
    expect(Object.keys(me.body as object).sort()).toEqual(['displayName', 'role']);

    const list = await http().get(`${DOCS}?status=published`).set(bearer(body.accessToken));
    expect(list.status).toBe(200);
    expect((list.body as { data: unknown[] }).data).toHaveLength(1);
    const draft = await http().get(`${DOCS}?status=draft`).set(bearer(body.accessToken));
    expect(draft.status).toBe(400);
    const write = await http()
      .post(DOCS)
      .set(bearer(body.accessToken))
      .send({ values: { title: 'x' } });
    expect(write.status).toBe(403);
    expect(write.body).toMatchObject({ errorCode: 'REVIEWER_READ_ONLY' });
    const roles = await http().get('/api/v1/roles').set(bearer(body.accessToken));
    expect(roles.status).toBe(403);

    const stored = await db.prisma.reviewerSession.findFirstOrThrow({
      orderBy: { id: 'desc' },
    });
    expect(stored.ipHmac).toMatch(/^[0-9a-f]{64}$/);
    expect(stored.ipHmac).not.toContain(ip);
    expect(stored.noteHtml).toBe(SESSION_BODY.note);
    expect(stored.passHash).toMatch(/^[0-9a-f]{64}$/);
    expect(stored.passHash).not.toContain(setCookie.split(';')[0]?.split('=')[1] ?? 'x');
    expect(stored.expiresAt.getTime() - stored.createdAt.getTime()).toBe(REVIEWER_PASS_TTL_MS);
    expect(stored.visitorRole).toBe(SESSION_BODY.visitorRole);
    expect(stored.notes).toBeNull();
    const account = await db.prisma.account.findUniqueOrThrow({
      where: { id: stored.accountId },
    });
    expect(account.passwordHash).toBeNull();
    expect(account.roleSlug).toBe('reviewer');
    const audit = await db.prisma.auditLog.findMany({
      where: { action: AUDIT_ACTIONS.REVIEWER_SESSION_CREATED },
    });
    expect(audit.length).toBeGreaterThan(0);
  });

  it('answers the entry and each renewal with the subjects the reviewer role may read, names only (RV-6)', async () => {
    const entered = await enter();
    const entryBody = entered.res.body as { readableSubjects: string[] };
    expect(entryBody.readableSubjects).toEqual(['article', 'media']);

    const roleId = (await db.prisma.role.findUniqueOrThrow({ where: { slug: 'reviewer' } }))
      .documentId;
    const put = (permissions: object[]) =>
      http().put(`/api/v1/roles/${roleId}/permissions`).set(bearer(owner)).send({ permissions });
    const widened = await put([
      { subject: '*', action: 'read' },
      { subject: 'media', action: 'read' },
      { subject: 'roles', action: 'read' },
      { subject: 'backups', action: 'read' },
    ]);
    expect(widened.status).toBe(200);
    const renewed = await passRequests.renew(entered.cookie, entered.ip);
    expect(renewed.status).toBe(200);
    expect((renewed.body as { readableSubjects: string[] }).readableSubjects).toEqual([
      'article',
      'backups',
      'media',
      'roles',
    ]);

    const emptied = await put([]);
    expect(emptied.status).toBe(200);
    const empty = await passRequests.renew(entered.cookie, entered.ip);
    expect((empty.body as { readableSubjects: string[] }).readableSubjects).toEqual([]);

    const restored = await put([
      { subject: '*', action: 'read' },
      { subject: 'media', action: 'read' },
    ]);
    expect(restored.status).toBe(200);
    await freeSeats();
  });

  it('refuses a reviewer role row that writes or reads an internal subject (400 with the path)', async () => {
    const roleId = (await db.prisma.role.findUniqueOrThrow({ where: { slug: 'reviewer' } }))
      .documentId;
    const put = (permissions: object[]) =>
      http().put(`/api/v1/roles/${roleId}/permissions`).set(bearer(owner)).send({ permissions });
    const write = await put([{ subject: 'article', action: 'update' }]);
    expect(write.status).toBe(400);
    expect(JSON.stringify(write.body)).toContain('action');
    const internal = await put([{ subject: 'api_tokens', action: 'read' }]);
    expect(internal.status).toBe(400);
    expect(JSON.stringify(internal.body)).toContain('subject');
  });

  it('reviewer tokens are refused on self-service identity routes (403)', async () => {
    const token = await newReviewerToken();
    await freeSeats();
    for (const [path, body] of [
      ['/api/v1/auth/2fa/totp/setup', {}],
      ['/api/v1/auth/2fa/email/send-code', {}],
      ['/api/v1/auth/2fa/enable', { code: '123456', password: 'x' }],
      ['/api/v1/auth/2fa/disable', { code: '123456', password: 'x' }],
      ['/api/v1/auth/password/change', { currentPassword: 'x', newPassword: 'y' }],
    ] as const) {
      const res = await http().post(path).set(bearer(token)).send(body);
      expect(res.status).toBe(403);
    }
    const avatar = await http()
      .patch('/api/v1/auth/me')
      .set(bearer(token))
      .send({ avatarMediaId: null });
    expect(avatar.status).toBe(403);
  });

  it('reviewer accounts are invisible to and unmanageable through the accounts API', async () => {
    const reviewer = await db.prisma.account.findFirstOrThrow({
      where: { roleSlug: 'reviewer' },
    });
    const list = await http().get('/api/v1/accounts').set(bearer(owner));
    const ids = (list.body as { data: { id: string }[] }).data.map((a) => a.id);
    expect(ids).not.toContain(reviewer.documentId);
    const managed = await db.prisma.account.count({
      where: { deletedAt: null, roleSlug: { not: 'reviewer' } },
    });
    expect(await db.prisma.account.count({ where: { roleSlug: 'reviewer' } })).toBeGreaterThan(0);
    expect((list.body as { meta: { total: number } }).meta.total).toBe(managed);
    const lastPage = await http()
      .get(`/api/v1/accounts?page=${managed}&pageSize=1`)
      .set(bearer(owner));
    expect((lastPage.body as { data: unknown[] }).data).toHaveLength(1);
    const pastLastPage = await http()
      .get(`/api/v1/accounts?page=${managed + 1}&pageSize=1`)
      .set(bearer(owner));
    expect((pastLastPage.body as { data: unknown[] }).data).toHaveLength(0);
    expect((pastLastPage.body as { meta: { total: number } }).meta.total).toBe(managed);
    for (const path of [
      `/api/v1/accounts/${reviewer.documentId}/disable`,
      `/api/v1/accounts/${reviewer.documentId}/enable`,
      `/api/v1/accounts/${reviewer.documentId}/invite/resend`,
      `/api/v1/accounts/${reviewer.documentId}/sessions/revoke`,
    ]) {
      expect((await http().post(path).set(bearer(owner))).status).toBe(404);
    }
    const patch = await http()
      .patch(`/api/v1/accounts/${reviewer.documentId}`)
      .set(bearer(owner))
      .send({ displayName: 'x' });
    expect(patch.status).toBe(404);
  });

  it('audit rows of a reviewer session hold the IP hash, never the raw IP', async () => {
    const ip = nextIp();
    expect((await startSession(SESSION_BODY, ip)).status).toBe(201);
    const row = await db.prisma.auditLog.findFirstOrThrow({
      where: { action: AUDIT_ACTIONS.REVIEWER_SESSION_CREATED },
      orderBy: { id: 'desc' },
    });
    expect(row.ipHash).toMatch(/^[0-9a-f]{64}$/);
    expect(row.ip).toBeNull();
    await freeSeats();
  });

  it('a reviewer cannot log in with a password', async () => {
    const account = await db.prisma.account.findFirstOrThrow({
      where: { roleSlug: 'reviewer' },
    });
    const res = await http()
      .post(LOGIN)
      .set(from())
      .send({ email: account.email, password: PASSWORD });
    expect(res.status).toBe(401);
  });

  it('validates input: long note, missing or unknown visitor role, old fields, unknown keys, missing token', async () => {
    for (const patch of [
      { note: `<p>${'a'.repeat(501)}</p>` },
      { note: 'a'.repeat(2_001) },
      { extra: true },
      { turnstileToken: '' },
      { visitorRole: undefined },
      { visitorRole: 'Recruiter' },
      { purposeTags: ['hiring'] },
      { notes: 'hi' },
    ]) {
      const res = await startSession({ ...SESSION_BODY, ...patch });
      expect(res.status).toBe(400);
    }
  });

  it('starts a session without a note and stores none', async () => {
    await freeSeats();
    for (const note of [undefined, '', '<p> </p>']) {
      const res = await startSession({ ...SESSION_BODY, note });
      expect(res.status).toBe(201);
      const stored = await db.prisma.reviewerSession.findFirstOrThrow({ orderBy: { id: 'desc' } });
      expect(stored.noteHtml).toBeNull();
      expect(stored.visitorRole).toBe(SESSION_BODY.visitorRole);
    }
    await freeSeats();
  });

  it('stores the note sanitised: no script, handler, link or style survives', async () => {
    const res = await startSession({
      ...SESSION_BODY,
      note: '<p onclick="x()" style="a:b">Hi <a href="javascript:x()">link</a><script>alert(1)</script><img src=x onerror=x()></p>',
    });
    expect(res.status).toBe(201);
    const stored = await db.prisma.reviewerSession.findFirstOrThrow({ orderBy: { id: 'desc' } });
    expect(stored.noteHtml).toBe('<p>Hi link</p>');
  });

  it('allows 2 seats per IP, then 429 REVIEWER_IP_LIMITED with Retry-After', async () => {
    await freeSeats();
    const ip = nextIp();
    for (let seat = 0; seat < REVIEWER_MAX_SEATS_PER_IP; seat += 1) {
      expect((await startSession(SESSION_BODY, ip)).status).toBe(201);
    }
    const third = await startSession(SESSION_BODY, ip);
    expect(third.status).toBe(429);
    expect(third.body).toMatchObject({ errorCode: 'REVIEWER_IP_LIMITED' });
    expect(Number(third.headers['retry-after'])).toBeGreaterThan(0);
    // Another address still gets a seat.
    expect((await startSession()).status).toBe(201);
    await freeSeats();
    expect((await startSession(SESSION_BODY, ip)).status).toBe(201);
    await freeSeats();
  });

  it('refuses the sixth seat from 6 addresses with 429 REVIEWER_CAPACITY_REACHED', async () => {
    const statuses: number[] = [];
    let last: request.Response | undefined;
    for (let seat = 0; seat <= REVIEWER_MAX_SEATS; seat += 1) {
      last = await startSession();
      statuses.push(last.status);
    }
    expect(statuses).toEqual([201, 201, 201, 201, 201, 429]);
    expect(last?.body).toMatchObject({ errorCode: 'REVIEWER_CAPACITY_REACHED' });
    expect(Number(last?.headers['retry-after'])).toBeGreaterThan(0);
    await freeSeats();
  });

  it('holds 5 seats under 8 parallel entries', async () => {
    const results = await Promise.all(Array.from({ length: 8 }, () => startSession()));
    const statuses = results.map((res) => res.status).sort();
    expect(statuses.filter((status) => status === 201)).toHaveLength(REVIEWER_MAX_SEATS);
    expect(statuses.filter((status) => status === 429)).toHaveLength(3);
    await freeSeats();
  });

  it('owner lists sessions (sanitised note, no ip), newest first', async () => {
    expect((await startSession()).status).toBe(201);
    const res = await http().get(`${REVIEWER}/sessions?pageSize=2`).set(bearer(owner));
    expect(res.status).toBe(200);
    const page = res.body as {
      data: Record<string, unknown>[];
      meta: { total: number; pageSize: number; seatsInUse: number; maxSeats: number };
    };
    expect(page.data).toHaveLength(2);
    expect(page.meta.pageSize).toBe(2);
    expect(page.meta.maxSeats).toBe(REVIEWER_MAX_SEATS);
    expect(page.meta.seatsInUse).toBeGreaterThan(0);
    expect(page.data[0]).toMatchObject({
      visitorRole: SESSION_BODY.visitorRole,
      note: SESSION_BODY.note,
      endedAt: null,
      holdsSeat: true,
    });
    expect(Object.keys(page.data[0] ?? {}).sort()).toEqual(
      [
        'createdAt',
        'endedAt',
        'expiresAt',
        'holdsSeat',
        'id',
        'note',
        'notes',
        'purposeTags',
        'userAgent',
        'visitorRole',
      ].sort(),
    );
    expect(JSON.stringify(page)).not.toMatch(/ipHmac|ip_hmac|uaHmac|reviewerKey|passHash/);
  });

  it('switching off revokes live sessions on their next request; on again does not revive them', async () => {
    const token = await newReviewerToken();
    await freeSeats();
    const ok = await http().get(`${DOCS}?status=published`).set(bearer(token));
    expect(ok.status).toBe(200);

    const roleBefore = await db.prisma.role.findUniqueOrThrow({
      where: { slug: 'reviewer' },
    });
    expect((await setEnabled(false)).status).toBe(200);
    expect(await db.prisma.reviewerSession.count({ where: { seatReleasedAt: null } })).toBe(0);
    expect(await db.prisma.reviewerSession.count({ where: { endedAt: null } })).toBe(0);
    const listed = await http().get(`${REVIEWER}/sessions`).set(bearer(owner));
    const body = listed.body as {
      data: { holdsSeat: boolean; endedAt: string | null }[];
      meta: { seatsInUse: number };
    };
    expect(body.data.length).toBeGreaterThan(0);
    expect(body.data.every((row) => !row.holdsSeat && row.endedAt !== null)).toBe(true);
    expect(body.meta.seatsInUse).toBe(0);
    const roleAfter = await db.prisma.role.findUniqueOrThrow({
      where: { slug: 'reviewer' },
    });
    expect(roleAfter.policyVersion).toBe(roleBefore.policyVersion + 1);

    const dead = await http().get(`${DOCS}?status=published`).set(bearer(token));
    expect(dead.status).toBe(401);
    expect((await startSession()).status).toBe(403);

    await setEnabled(true);
    const stillDead = await http().get(`${DOCS}?status=published`).set(bearer(token));
    expect(stillDead.status).toBe(401);
  });

  it('renews a token from the pass, never beyond 48 h from the entry', async () => {
    await freeSeats();
    const entered = await enter();
    const renewed = await passRequests.renew(entered.cookie, entered.ip);
    expect(renewed.status).toBe(200);
    expect(renewed.headers['cache-control']).toBe('no-store');
    const token = (renewed.body as { accessToken: string }).accessToken;
    const ok = await http().get(`${DOCS}?status=published`).set(bearer(token));
    expect(ok.status).toBe(200);

    clockOffset += REVIEWER_PASS_TTL_MS + 1_000;
    const late = await passRequests.renew(entered.cookie, entered.ip);
    expect(late.status).toBe(401);
    expect(late.body).toMatchObject({ errorCode: 'REVIEWER_PASS_INVALID' });
    expect((late.headers['set-cookie'] as unknown as string[])[0]).toMatch(
      /^__Secure-abyss_reviewer=;.*Expires=Thu, 01 Jan 1970/,
    );
    clockOffset -= REVIEWER_PASS_TTL_MS + 1_000;
    await freeSeats();
  });

  it('renews just before 48 h and keeps renewing until then, refusing right after', async () => {
    await freeSeats();
    const entered = await enter();
    const oneMinuteMs = 60_000;
    clockOffset += REVIEWER_PASS_TTL_MS - oneMinuteMs;
    // A renewal is no activity (D32): a reviewer who kept working would have moved this.
    await db.prisma.reviewerSession.updateMany({
      data: { lastActiveAt: new Date(Date.now() + clockOffset) },
    });
    expect((await passRequests.renew(entered.cookie, entered.ip)).status).toBe(200);
    expect((await passRequests.renew(entered.cookie, entered.ip)).status).toBe(200);
    clockOffset += oneMinuteMs + 1_000;
    expect((await passRequests.renew(entered.cookie, entered.ip)).status).toBe(401);
    clockOffset = 0;
    await freeSeats();
  });

  it('refuses a pass from another IP or browser, without a cookie, or from a foreign origin', async () => {
    await freeSeats();
    const entered = await enter();
    const otherIp = await passRequests.renew(entered.cookie, nextIp());
    expect(otherIp.status).toBe(401);
    const otherAgent = await passCall(
      http().post(`${REVIEWER}/pass/token`),
      entered.cookie,
      entered.ip,
      TEST_ADMIN_ORIGIN,
      'another-browser',
    );
    expect(otherAgent.status).toBe(401);
    expect((await passRequests.renew(undefined, entered.ip)).status).toBe(401);
    expect((await passRequests.renew('__Secure-abyss_reviewer=nope', entered.ip)).status).toBe(401);
    const foreign = await passRequests.renew(entered.cookie, entered.ip, 'https://evil.example');
    expect(foreign.status).toBe(403);
    const noOrigin = await passRequests.renew(entered.cookie, entered.ip, null);
    expect(noOrigin.status).toBe(403);
    // The pass itself is untouched by the refusals above.
    expect((await passRequests.renew(entered.cookie, entered.ip)).status).toBe(200);
    await freeSeats();
  });

  it('leave ends the session, kills the token and clears the cookie; the seat frees after the delay', async () => {
    await freeSeats();
    const entered = await enter();
    const left = await passRequests.leave(entered.cookie, entered.ip);
    expect(left.status).toBe(204);
    expect((left.headers['set-cookie'] as unknown as string[])[0]).toMatch(
      /^__Secure-abyss_reviewer=;/,
    );
    const dead = await http().get(`${DOCS}?status=published`).set(bearer(entered.accessToken));
    expect(dead.status).toBe(401);
    expect((await passRequests.renew(entered.cookie, entered.ip)).status).toBe(401);
    expect((await passRequests.leave(entered.cookie, entered.ip)).status).toBe(401);

    const stored = await db.prisma.reviewerSession.findFirstOrThrow({ orderBy: { id: 'desc' } });
    expect(stored.endedAt).not.toBeNull();
    expect(stored.seatReleasedAt).toBeNull();
    clockOffset += REVIEWER_SEAT_RELEASE_DELAY_MS + 1_000;
    await freeSeats();
  });

  it('a second entry with a live pass ends the first session and keeps one seat', async () => {
    await freeSeats();
    const first = await enter();
    const second = await enter(first.ip, first.cookie);
    expect(second.cookie).not.toBe(first.cookie);
    expect((await passRequests.renew(first.cookie, first.ip)).status).toBe(401);
    expect((await passRequests.renew(second.cookie, second.ip)).status).toBe(200);
    const live = await db.prisma.reviewerSession.findMany({
      where: { endedAt: null, seatReleasedAt: null },
    });
    expect(live).toHaveLength(1);
    await freeSeats();
  });

  it('a replaced session frees its seat at once and keeps its first end time (RV-4, RV-5)', async () => {
    clockOffset += REVIEWER_SEAT_RELEASE_DELAY_MS + 1_000;
    await freeSeats();
    const first = await enter();
    const replaced = await db.prisma.reviewerSession.findFirstOrThrow({ orderBy: { id: 'desc' } });
    const second = await enter(first.ip, first.cookie);
    const ended = await db.prisma.reviewerSession.findUniqueOrThrow({ where: { id: replaced.id } });
    expect(ended.endedAt).not.toBeNull();
    expect(ended.seatReleasedAt).toEqual(ended.endedAt);

    // An earlier end whose seat is still held (a session replaced before this rule).
    await db.prisma.reviewerSession.update({
      where: { id: replaced.id },
      data: { seatReleasedAt: null },
    });
    clockOffset += 1_000;
    await enter(second.ip, second.cookie);
    const again = await db.prisma.reviewerSession.findUniqueOrThrow({ where: { id: replaced.id } });
    expect(again.endedAt).toEqual(ended.endedAt);
    expect(again.seatReleasedAt).not.toBeNull();

    // One reviewer counts as one seat, so a second one still fits under the per-IP cap.
    expect((await startSession(SESSION_BODY, first.ip)).status).toBe(201);
    expect((await startSession(SESSION_BODY, first.ip)).status).toBe(429);
    clockOffset += REVIEWER_SEAT_RELEASE_DELAY_MS + 1_000;
    await freeSeats();
  });

  it('switching off refuses a renewal and the pass stays dead after switching on', async () => {
    await freeSeats();
    const entered = await enter();
    expect((await setEnabled(false)).status).toBe(200);
    expect((await passRequests.renew(entered.cookie, entered.ip)).status).toBe(401);
    expect((await setEnabled(true)).status).toBe(200);
    expect((await passRequests.renew(entered.cookie, entered.ip)).status).toBe(401);
    await freeSeats();
  });

  it('cleanup keeps a pass whose seat is held and deletes the account once it is released', async () => {
    await freeSeats();
    const job = app.get(ReviewerCleanupJob);
    await job.run();
    const entered = await enter();
    expect(entered.cookie).toBeTruthy();
    clockOffset += REVIEWER_PASS_TTL_MS + 1_000;
    // Past 48 h but the last token is still within its lifetime plus the seat delay: no delete yet.
    await db.prisma.reviewerSession.updateMany({
      data: { lastActiveAt: new Date(Date.now() + clockOffset) },
    });
    await job.run();
    expect(await db.prisma.reviewerSession.count({ where: { endedAt: null } })).toBe(1);
    clockOffset += REVIEWER_ACCESS_TOKEN_TTL_MS + REVIEWER_SEAT_RELEASE_DELAY_MS + 1_000;
    expect(await job.run()).toBe(1);
    expect(await db.prisma.reviewerSession.count()).toBe(0);
    clockOffset = 0;
  });

  it('cleanup deletes expired reviewer accounts and their sessions only', async () => {
    const job = app.get(ReviewerCleanupJob);
    await job.run();
    const token = await newReviewerToken();
    const before = await db.prisma.reviewerSession.count();
    expect(await job.run()).toBe(0);
    clockOffset +=
      REVIEWER_PASS_TTL_MS + REVIEWER_ACCESS_TOKEN_TTL_MS + REVIEWER_SEAT_RELEASE_DELAY_MS + 1_000;
    const deleted = await job.run();
    expect(deleted).toBe(before);
    expect(await db.prisma.reviewerSession.count()).toBe(0);
    expect(await db.prisma.account.count({ where: { roleSlug: 'reviewer' } })).toBe(0);
    // Owner and admin accounts and audit rows survive.
    expect(await db.prisma.account.count()).toBe(2);
    expect(
      await db.prisma.auditLog.count({
        where: { action: AUDIT_ACTIONS.REVIEWER_SESSION_CREATED },
      }),
    ).toBeGreaterThan(0);
    expect(token).toBeTruthy();
  });
});
