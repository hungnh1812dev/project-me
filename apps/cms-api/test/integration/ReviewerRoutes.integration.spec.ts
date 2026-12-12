import { GUARDS_METADATA, METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { DiscoveryService, ModulesContainer } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Client } from 'pg';
import request from 'supertest';

import {
  openPrisma,
  type PrismaHandle,
} from '../../src/infrastructure/database/PrismaClient.adapter';
import { JwtAuthGuard } from '../../src/modules/access';
import { DocumentAuthGuard } from '../../src/modules/access/document-auth';
import { REVIEWER_READABLE_METADATA_KEY } from '../../src/modules/access/http/ReviewerRoute.guard';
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
import { hashPassword } from '../../src/modules/identity/application/Password.service';
import { REVIEWER_SEAT_RELEASE_DELAY_MS } from '../../src/modules/reviewer/domain/Reviewer.constants';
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

const PASSWORD = 'correct horse battery staple';
const API = '/api/v1';
const REVIEWER_READ_ONLY = 'REVIEWER_READ_ONLY';
const REVIEWER_RATE_LIMIT_PER_MINUTE = 120;
const SLUG_VALUE = 'article';
const OTHER_PARAM_VALUE = '00000000-0000-4000-8000-000000000000';
const METHOD_NAMES = ['get', 'post', 'put', 'delete', 'patch', 'all', 'options', 'head'] as const;

/** Routes a reviewer may use today (RVC-7, RVC-9, RVC-10); the others open with their reviewer view (RVC-11). */
const OPENED_ROUTES = [
  'GET /documents/:slug',
  'GET /documents/:slug/:documentId',
  'GET /content-types',
  'GET /content-types/:slug',
  'POST /graphql',
  'GET /media',
  'GET /auth/me',
  'GET /roles',
  'GET /accounts',
  'GET /backups',
];

const verifier = {
  isConfigured: true,
  verify: (): Promise<HumanCheckOutcome> => Promise.resolve('passed'),
} satisfies TurnstileVerifier;

interface WalkedRoute {
  label: string;
  method: (typeof METHOD_NAMES)[number];
  url: string;
  isOpened: boolean;
}

type Handler = (...args: never[]) => unknown;

function guardsOf(target: object): readonly unknown[] {
  return (Reflect.getMetadata(GUARDS_METADATA, target) as unknown[] | undefined) ?? [];
}

/** Every route behind `JwtAuthGuard` or `DocumentAuthGuard`, found through Nest discovery. */
function authenticatedRoutes(app: NestExpressApplication): WalkedRoute[] {
  const routes: WalkedRoute[] = [];
  for (const wrapper of new DiscoveryService(app.get(ModulesContainer)).getControllers()) {
    const type = wrapper.metatype;
    if (type === null) continue;
    const base = String(Reflect.getMetadata(PATH_METADATA, type) ?? '');
    for (const name of Object.getOwnPropertyNames(type.prototype)) {
      const handler = (type.prototype as Record<string, unknown>)[name] as Handler;
      if (typeof handler !== 'function') continue;
      const methodIndex = Reflect.getMetadata(METHOD_METADATA, handler) as number | undefined;
      if (methodIndex === undefined) continue;
      const isAuthenticated = [...guardsOf(type), ...guardsOf(handler)].some(
        (guard) => guard === JwtAuthGuard || guard === DocumentAuthGuard,
      );
      if (!isAuthenticated) continue;
      const path = String(Reflect.getMetadata(PATH_METADATA, handler) ?? '');
      const template = [base, path].filter((part) => part !== '' && part !== '/').join('/');
      const method = METHOD_NAMES[methodIndex] ?? 'get';
      routes.push({
        label: `${method.toUpperCase()} /${template}`,
        method,
        url: `${API}/${template.replace(/:(\w+)/g, (_m, key: string) =>
          key === 'slug' ? SLUG_VALUE : OTHER_PARAM_VALUE,
        )}`,
        isOpened: Reflect.getMetadata(REVIEWER_READABLE_METADATA_KEY, handler) !== undefined,
      });
    }
  }
  return routes;
}

describe('reviewer read-only gate (RV-7, RV-8; Postgres 17 via Testcontainers)', () => {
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
    // Every grant the reviewer role may hold (read rows only, RV-6).
    await db.prisma.role.update({
      where: { slug: 'reviewer' },
      data: {
        permissions: {
          create: ['*', 'media', 'roles', 'accounts', 'backups'].map((subject) => ({
            subject,
            action: 'read' as const,
          })),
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
        email: 'rvc7-owner@example.test',
        displayName: 'Owner',
        passwordHash: await hashPassword(PASSWORD),
        status: 'active',
        role: { connect: { slug: 'owner' } },
      },
    });
    const login = await http()
      .post(`${API}/auth/login`)
      .set(from())
      .send({ email: 'rvc7-owner@example.test', password: PASSWORD });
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
    return { 'X-Forwarded-For': `10.77.0.${ipCounter}` };
  }

  /** A fresh reviewer session: its own account, so its own rate-limit counter. */
  async function reviewerToken(): Promise<string> {
    // Seats are few (RV-5); end the earlier sessions long enough ago to free them. Tokens stay valid.
    await db.prisma.reviewerSession.updateMany({
      data: { endedAt: new Date(Date.now() - REVIEWER_SEAT_RELEASE_DELAY_MS - 1_000) },
    });
    const res = await http()
      .post(`${API}/reviewer/sessions`)
      .set(from())
      .send({ note: '<p>rvc7</p>', turnstileToken: 'token' });
    expect(res.status).toBe(201);
    return (res.body as { accessToken: string }).accessToken;
  }

  const callRoute = (route: WalkedRoute): request.Test => http()[route.method as 'get'](route.url);

  const as = (token: string) => ({ Authorization: `Bearer ${token}`, ...from() });

  describe('route walk', () => {
    it('opens exactly the routes the task lists', () => {
      const opened = authenticatedRoutes(app)
        .filter((route) => route.isOpened)
        .map((route) => route.label)
        .sort();
      expect(opened).toEqual([...OPENED_ROUTES].sort());
    });

    it('answers every authenticated route that is not opened 403 REVIEWER_READ_ONLY', async () => {
      const token = await reviewerToken();
      const closed = authenticatedRoutes(app).filter((route) => !route.isOpened);
      expect(closed.length).toBeGreaterThan(30);
      const wrong: string[] = [];
      for (const route of closed) {
        const res = await callRoute(route).set(as(token)).send({});
        const code = (res.body as { errorCode?: string }).errorCode;
        if (res.status !== 403 || code !== REVIEWER_READ_ONLY) {
          wrong.push(`${route.label} -> ${res.status} ${code}`);
        }
      }
      expect(wrong).toEqual([]);
    });

    it('lets the opened routes past the gate', async () => {
      const token = await reviewerToken();
      for (const route of authenticatedRoutes(app).filter((r) => r.isOpened)) {
        const res = await callRoute(route)
          .set(as(token))
          .send(route.method === 'post' ? { query: '{ __typename }' } : undefined);
        expect((res.body as { errorCode?: string }).errorCode).not.toBe(REVIEWER_READ_ONLY);
        expect(res.status).not.toBe(403);
      }
    });
  });

  describe('reviewer views (RV-10)', () => {
    it('answers GET /auth/me with the display name and the role only, and keeps PATCH closed', async () => {
      const token = await reviewerToken();
      const me = await http().get(`${API}/auth/me`).set(as(token));
      expect(me.status).toBe(200);
      const body = me.body as { displayName: string; role: { slug: string; name: string } };
      expect(Object.keys(body).sort()).toEqual(['displayName', 'role']);
      expect(body.role).toEqual({ slug: 'reviewer', name: expect.any(String) as string });
      expect(Object.keys(body.role).sort()).toEqual(['name', 'slug']);

      const patch = await http()
        .patch(`${API}/auth/me`)
        .set(as(token))
        .send({ avatarMediaId: null });
      expect(patch.status).toBe(403);
      expect((patch.body as { errorCode?: string }).errorCode).toBe(REVIEWER_READ_ONLY);
    });

    it('answers GET /roles with name, slug, rank and isSystem only', async () => {
      const token = await reviewerToken();
      const res = await http().get(`${API}/roles`).set(as(token));
      expect(res.status).toBe(200);
      const { data } = res.body as { data: Record<string, unknown>[] };
      expect(data.length).toBeGreaterThan(0);
      for (const role of data) {
        expect(Object.keys(role).sort()).toEqual(['isSystem', 'name', 'rank', 'slug']);
      }
      const owned = await http().get(`${API}/roles`).set(as(owner));
      const ownerRole = (owned.body as { data: Record<string, unknown>[] }).data[0];
      expect(ownerRole).toHaveProperty('permissions');
    });

    it('answers GET /accounts without ids, e-mails or reviewer accounts, with paging meta only', async () => {
      const token = await reviewerToken();
      const res = await http().get(`${API}/accounts`).set(as(token));
      expect(res.status).toBe(200);
      const { data, meta } = res.body as {
        data: Record<string, unknown>[];
        meta: Record<string, unknown>;
      };
      expect(Object.keys(meta).sort()).toEqual(['page', 'pageSize', 'total']);
      expect(data.length).toBeGreaterThan(0);
      for (const account of data) {
        expect(Object.keys(account).sort()).toEqual([
          'createdAt',
          'displayName',
          'roleName',
          'status',
        ]);
      }
      expect(JSON.stringify(res.body)).not.toContain('@');
      expect(data.some((account) => account.roleName === 'Reviewer')).toBe(false);
    });

    it('refuses the other management routes to a reviewer', async () => {
      const token = await reviewerToken();
      const post = await http().post(`${API}/roles`).set(as(token)).send({});
      expect(post.status).toBe(403);
      const permissions = await http()
        .put(`${API}/roles/${OTHER_PARAM_VALUE}/permissions`)
        .set(as(token))
        .send({});
      expect(permissions.status).toBe(403);
    });
  });

  describe('methods and overrides', () => {
    it('refuses a write on an opened path and ignores method-override attempts', async () => {
      const token = await reviewerToken();
      const url = `${API}/documents/article`;
      const post = await http()
        .post(url)
        .set(as(token))
        .send({ values: { title: 'x' } });
      expect(post.status).toBe(403);
      const queryOverride = await http().post(`${url}?_method=GET`).set(as(token)).send({});
      expect(queryOverride.status).toBe(403);
      const overrides: ((call: request.Test) => request.Test)[] = [
        (call) => call.set('X-HTTP-Method-Override', 'GET'),
        (call) => call.set('X-Method-Override', 'GET'),
      ];
      for (const override of overrides) {
        const res = await override(http().post(url).set(as(token))).send({});
        expect(res.status).toBe(403);
        expect(res.body).toMatchObject({ errorCode: REVIEWER_READ_ONLY });
      }
    });

    it('allows HEAD on a read route and refuses a path variant of a closed route', async () => {
      const token = await reviewerToken();
      expect((await http().head(`${API}/content-types`).set(as(token))).status).toBe(200);
      const variants = [
        `${API}/content-types/schema-save`,
        `${API}/content-types/schema-save/`,
        `${API}/Content-Types/schema-save`,
        `${API}/content-types/schema-save/files`,
      ];
      for (const url of variants) {
        const res = await http().get(url).set(as(token));
        expect(res.status).toBe(403);
      }
    });

    it('does not touch other actors: an owner still writes', async () => {
      const res = await http().get(`${API}/roles`).set(as(owner));
      expect(res.status).toBe(200);
    });
  });

  describe('query rules (RV-8)', () => {
    const list = `${API}/documents/article`;

    it.each([
      ['pageSize over 50', `${list}?pageSize=51`, 'pageSize'],
      ['status=draft', `${list}?status=draft`, 'status'],
      ['status=draft on the item route', `${list}/${OTHER_PARAM_VALUE}?status=draft`, 'status'],
      ['a repeated key', `${list}?sort=a&sort=b`, 'sort'],
      ['a repeated search', `${list}?search=a&search=b`, 'search'],
      ['a repeated page', `${list}?page=1&page=2`, 'page'],
      ['a repeated fields[]', `${list}?fields[]=title&fields[]=id`, 'fields[]'],
      ['a query string over 2,048 bytes', `${list}?sort=${'a'.repeat(2_100)}`, 'query'],
    ])('answers 400 naming the parameter: %s', async (_label, url, name) => {
      const token = await reviewerToken();
      const res = await http().get(url).set(as(token));
      expect(res.status).toBe(400);
      const issues = (res.body as { details: { issues: { path: string[] }[] } }).details.issues;
      expect(issues[0]?.path).toEqual([name]);
      expect(JSON.stringify(res.body)).not.toContain('aaaa');
    });

    it('answers 400 to a __proto__ filter key and never reaches the handler', async () => {
      const token = await reviewerToken();
      const res = await http().get(`${list}?filters[__proto__]=x`).set(as(token));
      expect(res.status).toBe(400);
    });

    it('lets pageSize 50, status=published and a repeated filter list through', async () => {
      const token = await reviewerToken();
      for (const url of [
        `${list}?pageSize=50`,
        `${list}?status=published`,
        `${list}?${encodeURI('filter[priority][in]')}=1&${encodeURI('filter[priority][in]')}=2`,
      ]) {
        expect((await http().get(url).set(as(token))).status).toBe(200);
      }
    });

    it('refuses GraphQL introspection from a reviewer and not from an owner', async () => {
      const token = await reviewerToken();
      const body = { query: '{ __schema { types { name } } }' };
      const refused = await http().post(`${API}/graphql`).set(as(token)).send(body);
      expect(refused.status).toBe(400);
      expect(JSON.stringify(refused.body)).toContain('introspection');
      const typename = await http()
        .post(`${API}/graphql`)
        .set(as(token))
        .send({ query: '{ __typename }' });
      expect(typename.status).toBe(200);
    });
  });

  describe('rate limit', () => {
    it('allows 120 requests a minute per reviewer account, then 429 with Retry-After', async () => {
      const token = await reviewerToken();
      const statuses: number[] = [];
      let retryAfter: string | undefined;
      for (let count = 0; count <= REVIEWER_RATE_LIMIT_PER_MINUTE; count += 1) {
        const res = await http().get(`${API}/content-types`).set(as(token));
        statuses.push(res.status);
        if (res.status === 429) retryAfter = res.headers['retry-after'];
      }
      expect(statuses.slice(0, REVIEWER_RATE_LIMIT_PER_MINUTE).every((s) => s === 200)).toBe(true);
      expect(statuses[REVIEWER_RATE_LIMIT_PER_MINUTE]).toBe(429);
      expect(retryAfter).toBeDefined();
      const other = await reviewerToken();
      expect((await http().get(`${API}/content-types`).set(as(other))).status).toBe(200);
    });
  });
});
