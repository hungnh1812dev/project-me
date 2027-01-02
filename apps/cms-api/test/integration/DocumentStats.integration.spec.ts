import { HttpStatus } from '@nestjs/common';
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
import { DocumentStatsService } from '../../src/modules/documents';
import { KyselyPublishStateCounter } from '../../src/modules/documents/adapters/KyselyPublishState.counter';
import {
  DOCUMENT_STATS_CACHE_TTL_MS,
  type DocumentStats,
} from '../../src/modules/documents/application/DocumentStats.service';
import { hashPassword } from '../../src/modules/identity/application/account/Password.service';
import {
  ARTICLE_DEFINITION,
  NOTE_DEFINITION,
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

const STATS = '/api/v1/document-stats';
const PASSWORD = 'correct horse battery staple';
/** A second type with draft and publish, so the totals cross two tables. */
const REPORT_DEFINITION = { ...ARTICLE_DEFINITION, slug: 'report', displayName: 'Report' };

describe('GET /document-stats (CE-25; Postgres 17 via Testcontainers)', () => {
  let postgres: TestPostgres;
  let app: NestExpressApplication;
  let db: PrismaHandle;
  let owner: string;
  let clockOffset = 0;
  let ipCount = 0;
  let count: jest.SpyInstance;

  const realNow = Date.now.bind(Date);
  const http = () => request(app.getHttpServer());
  const ip = () => ({ 'X-Forwarded-For': `10.63.0.${(ipCount += 1)}` });
  const bearer = (token: string) => ({ Authorization: `Bearer ${token}`, ...ip() });
  const stats = (token: string, query = '') => http().get(`${STATS}${query}`).set(bearer(token));
  const countsNow = async () => {
    app.get(DocumentStatsService).dropCached();
    return ((await stats(owner).expect(HttpStatus.OK)).body as DocumentStats).counts;
  };

  async function signedIn(roleSlug: string): Promise<string> {
    const email = `docstats-${roleSlug}@example.test`;
    await db.prisma.account.create({
      data: {
        email,
        displayName: roleSlug,
        passwordHash: await hashPassword(PASSWORD),
        status: 'active',
        role: { connect: { slug: roleSlug } },
      },
    });
    const res = await http()
      .post('/api/v1/auth/login')
      .set(ip())
      .send({ email, password: PASSWORD })
      .expect(HttpStatus.OK);
    return (res.body as { accessToken: string }).accessToken;
  }

  async function create(slug: string, values: object = { title: 'SECRETTITLE' }): Promise<string> {
    const res = await http()
      .post(`${COLLECTION_DOCUMENTS}/${slug}`)
      .set(bearer(owner))
      .send({ values });
    expect([slug, res.status]).toEqual([slug, HttpStatus.CREATED]);
    return (res.body as { documentId: string }).documentId;
  }
  const publish = (slug: string, id: string) =>
    http()
      .post(`${COLLECTION_DOCUMENTS}/${slug}/${id}/publish`)
      .set(bearer(owner))
      .send({ expectedVersion: 1 })
      .expect(HttpStatus.OK);

  beforeAll(async () => {
    postgres = await startPostgres();
    const template = await createCoreTemplate(postgres.getConnectionUri());
    const databaseUrl = await template.fresh();
    db = openPrisma(databaseUrl);
    await seedSystemRoles(db.prisma);
    await seedRolePermissions(db.prisma);
    const registry = ContentTypeRegistry.fromDefinitions([
      ARTICLE_DEFINITION,
      REPORT_DEFINITION,
      NOTE_DEFINITION,
    ]);
    const definitions = registry.slugs().map((slug) => registry.resolve(slug).definition);
    const client = new Client({ connectionString: databaseUrl });
    await client.connect();
    await client.query(planMigration(emptySnapshot(), definitions).statements.join('\n'));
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
      }),
      [{ token: ContentRegistry, value: { registry: () => Promise.resolve(registry) } }],
    );
    jest.spyOn(app.get(Clock), 'now').mockImplementation(() => realNow() + clockOffset);
    count = jest.spyOn(KyselyPublishStateCounter.prototype, 'countByPublishState');
    owner = await signedIn('owner');
  });

  beforeEach(() => count.mockClear());

  afterAll(async () => {
    count?.mockRestore();
    await app?.close();
    await db?.close();
    await postgres?.stop();
  });

  it('counts each document once, over every type with draft and publish', async () => {
    expect(await countsNow()).toEqual({ draft: 0, modified: 0, published: 0 });
    await create('article');
    await create('note', { text: 'SECRETTITLE' });
    const report = await create('report');
    const article = await create('article');
    expect(await countsNow()).toEqual({ draft: 3, modified: 0, published: 0 });
    await publish('article', article);
    await publish('report', report);
    expect(await countsNow()).toEqual({ draft: 1, modified: 0, published: 2 });
    await http()
      .put(`${COLLECTION_DOCUMENTS}/article/${article}`)
      .set(bearer(owner))
      .send({ version: 1, values: { title: 'Changed' } })
      .expect(HttpStatus.OK);
    expect(await countsNow()).toEqual({ draft: 1, modified: 1, published: 1 });
  });

  it('answers totals only, no-store, and counts again after 30 minutes', async () => {
    app.get(DocumentStatsService).dropCached();
    const all = await Promise.all(Array.from({ length: 5 }, () => stats(owner)));
    const first = all[0];
    expect(Object.keys(first?.body as object).sort()).toEqual(['countedAt', 'counts']);
    expect(first?.headers['cache-control']).toBe('no-store');
    expect(first?.text).not.toMatch(/SECRETTITLE|article|report/);
    await create('article');
    expect((await stats(owner)).text).toBe(first?.text);
    expect(count).toHaveBeenCalledTimes(1);
    clockOffset += DOCUMENT_STATS_CACHE_TTL_MS;
    owner = await http()
      .post('/api/v1/auth/login')
      .set(ip())
      .send({ email: 'docstats-owner@example.test', password: PASSWORD })
      .then((res) => (res.body as { accessToken: string }).accessToken);
    expect((await stats(owner)).text).not.toBe(first?.text);
    expect(count).toHaveBeenCalledTimes(2);
  });

  it('opens to a granted role only, whatever the cache holds', async () => {
    await db.prisma.role.create({
      data: {
        slug: 'docstats-reader',
        name: 'Reader',
        rank: 21,
        permissions: { create: [{ subject: 'activity_stats', action: 'read' }] },
      },
    });
    await stats(owner).expect(HttpStatus.OK);
    await stats(await signedIn('docstats-reader')).expect(HttpStatus.OK);
    for (const role of ['admin', 'editor', 'guest']) {
      const res = await stats(await signedIn(role));
      expect([role, res.status]).toEqual([role, HttpStatus.FORBIDDEN]);
      expect(res.body).not.toHaveProperty('counts');
    }
    const token = await http()
      .post('/api/v1/api-tokens')
      .set(bearer(owner))
      .send({ name: 'CI', scope: { permissions: [{ subject: 'article', action: 'read' }] } });
    await stats((token.body as { token: string }).token).expect(HttpStatus.UNAUTHORIZED);
    await http().get(STATS).set(ip()).expect(HttpStatus.UNAUTHORIZED);
  });

  it('refuses any query key, hides a failure and keeps none', async () => {
    await stats(owner, '?type=article').expect(HttpStatus.BAD_REQUEST);
    app.get(DocumentStatsService).dropCached();
    count.mockRejectedValueOnce(new Error('relation content.article SELECT'));
    const failed = await stats(owner).expect(HttpStatus.INTERNAL_SERVER_ERROR);
    expect(failed.text).not.toMatch(/relation|article|select/i);
    await stats(owner).expect(HttpStatus.OK);
  });
});
