import type { NestExpressApplication } from '@nestjs/platform-express';
import { Client } from 'pg';
import request from 'supertest';

import {
  openPrisma,
  type PrismaHandle,
} from '../../src/infrastructure/database/PrismaClient.adapter';
import { ContentRegistry } from '../../src/modules/content-engine/application/ContentRegistry.service';
import { ContentTypeRegistry } from '../../src/modules/content-engine/domain/ContentTypeRegistry.entity';
import { rootTableName } from '../../src/modules/content-engine/domain/Naming.rules';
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

const PAGE_DEFINITION = {
  slug: 'page-items',
  displayName: 'Page items',
  kind: 'collection',
  draftAndPublish: true,
  fields: [{ name: 'title', type: 'string' }],
} as const;
const SETTINGS_DEFINITION = {
  slug: 'site-settings',
  displayName: 'Site settings',
  kind: 'single',
  draftAndPublish: true,
  fields: [{ name: 'title', type: 'string' }],
} as const;

const PASSWORD = 'correct horse battery staple';
const API = '/api/v1';
const COLLECTION = COLLECTION_DOCUMENTS;
const STALE_VERSION = 99;
const OCTET_RANGE = 250;
const BULK_MAX_ITEMS = 50;
/** Together over the 100 KB of the global parser, each under the cap of a `string` value. */
const BULK_LARGE_ITEMS = 20;
const BULK_LARGE_ITEM_CHARS = 15_000;
const PAGE = PAGE_DEFINITION.slug;
const REVIEWER_READ_ONLY = 'REVIEWER_READ_ONLY';
const verifier = {
  isConfigured: true,
  verify: (): Promise<HumanCheckOutcome> => Promise.resolve('passed'),
} satisfies TurnstileVerifier;

let ipCounter = 0;
function nextIp(): string {
  ipCounter += 1;
  return `10.5.${Math.floor(ipCounter / OCTET_RANGE)}.${(ipCounter % OCTET_RANGE) + 1}`;
}

type Headers = Record<string, string>;

describe('collection writes and bulk by kind (CE-16; Postgres 17 via Testcontainers)', () => {
  let postgres: TestPostgres;
  let app: NestExpressApplication;
  let db: PrismaHandle;
  let owner: string;
  let reviewer: string;

  beforeAll(async () => {
    postgres = await startPostgres();
    const template = await createCoreTemplate(postgres.getConnectionUri());
    const databaseUrl = await template.fresh();
    db = openPrisma(databaseUrl);
    await seedSystemRoles(db.prisma);
    await seedRolePermissions(db.prisma);

    const registry = ContentTypeRegistry.fromDefinitions([
      ARTICLE_DEFINITION,
      NOTE_DEFINITION,
      SETTINGS_DEFINITION,
      PAGE_DEFINITION,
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
        REVIEWER_FEATURE_ENABLED: 'true',
      }),
      [
        { token: ContentRegistry, value: { registry: () => Promise.resolve(registry) } },
        { token: TURNSTILE_VERIFIER, value: verifier },
      ],
    );
    owner = await signedIn('owner');
    const enabled = await http()
      .put(`${API}/reviewer/settings`)
      .set(bearer(owner))
      .send({ enabled: true });
    if (enabled.status !== 200) throw new Error(`reviewer toggle failed: ${enabled.status}`);
    reviewer = await reviewerToken();
  });

  afterAll(async () => {
    await app?.close();
    await db?.close();
    await postgres?.stop();
  });

  const http = () => request(app.getHttpServer());
  const anonymous = (): Headers => ({ 'X-Forwarded-For': nextIp() });
  const bearer = (token: string): Headers => ({
    Authorization: `Bearer ${token}`,
    'X-Forwarded-For': nextIp(),
  });
  const code = (res: request.Response) => (res.body as { errorCode?: string }).errorCode;
  const create = (token: string, title = 'First', slug: string = PAGE) =>
    http().post(`${COLLECTION}/${slug}`).set(bearer(token)).send({ values: { title } });
  const idOf = (res: request.Response) => (res.body as { documentId: string }).documentId;
  const write = (
    method: 'put' | 'post' | 'delete',
    token: string,
    path: string,
    body?: Record<string, unknown>,
  ) => http()[method](`${COLLECTION}/${PAGE}${path}`).set(bearer(token)).send(body);
  const bulk = (op: string, token: string, body: unknown, slug: string = PAGE) =>
    http()
      .post(`${COLLECTION}/${slug}/bulk/${op}`)
      .set(bearer(token))
      .send(body as Record<string, unknown>);
  const countRows = async (slug: string) =>
    Number(
      (
        await db.prisma.$queryRawUnsafe<{ n: bigint }[]>(
          `select count(*) as n from content."${rootTableName(slug)}"`,
        )
      )[0]?.n,
    );

  async function signedIn(roleSlug: string): Promise<string> {
    await db.prisma.account.create({
      data: {
        email: 'collection-owner@example.test',
        displayName: 'Owner',
        passwordHash: await hashPassword(PASSWORD),
        status: 'active',
        role: { connect: { slug: roleSlug } },
      },
    });
    const res = await http()
      .post(`${API}/auth/login`)
      .set(anonymous())
      .send({ email: 'collection-owner@example.test', password: PASSWORD });
    expect(res.status).toBe(200);
    return (res.body as { accessToken: string }).accessToken;
  }

  async function reviewerToken(): Promise<string> {
    await db.prisma.reviewerSession.updateMany({
      data: { endedAt: new Date(Date.now() - REVIEWER_SEAT_RELEASE_DELAY_MS - 1_000) },
    });
    const res = await http()
      .post(`${API}/reviewer/sessions`)
      .set(anonymous())
      .send({ visitorRole: 'recruiter', note: '<p>single</p>', turnstileToken: 'token' });
    expect(res.status).toBe(201);
    return (res.body as { accessToken: string }).accessToken;
  }

  it('creates, saves, publishes, discards, unpublishes, shows presence and deletes by document id', async () => {
    const created = await create(owner, 'One');
    expect(created.status).toBe(201);
    const id = idOf(created);
    const saved = await write('put', owner, `/${id}`, { version: 1, values: { title: 'Two' } });
    expect(saved.status).toBe(200);
    expect((saved.body as { version: number }).version).toBe(2);

    const published = await write('post', owner, `/${id}/publish`, { expectedVersion: 2 });
    expect(published.status).toBe(200);
    expect(published.body).toMatchObject({ documentId: id, version: 2 });

    expect(
      (await write('put', owner, `/${id}`, { version: 2, values: { title: 'Three' } })).status,
    ).toBe(200);
    expect((await write('post', owner, `/${id}/discard`, { expectedVersion: 3 })).status).toBe(200);

    const presence = await write('post', owner, `/${id}/presence`, { state: 'editing' });
    expect(presence.status).toBe(200);
    expect(presence.body as unknown[]).toHaveLength(1);

    expect((await write('post', owner, `/${id}/unpublish`)).status).toBe(204);
    expect((await write('delete', owner, `/${id}`)).status).toBe(204);
    const after = await http().get(`${COLLECTION}/${PAGE}/${id}?status=draft`).set(bearer(owner));
    expect(after.status).toBe(404);
  });

  it('answers a stale version 409 DOCUMENT_VERSION_CONFLICT on save and publish', async () => {
    const id = idOf(await create(owner, 'Stale'));
    const save = await write('put', owner, `/${id}`, {
      version: STALE_VERSION,
      values: { title: 'x' },
    });
    expect(save.status).toBe(409);
    expect(code(save)).toBe('DOCUMENT_VERSION_CONFLICT');
    const publish = await write('post', owner, `/${id}/publish`, {
      expectedVersion: STALE_VERSION,
    });
    expect(publish.status).toBe(409);
    expect(code(publish)).toBe('DOCUMENT_VERSION_CONFLICT');
  });

  it('answers 404 for a single type on every collection write and bulk route', async () => {
    const slug = SETTINGS_DEFINITION.slug;
    const id = '00000000-0000-4000-8000-000000000000';
    const calls = [
      create(owner, 'x', slug),
      http().put(`${COLLECTION}/${slug}/${id}`).set(bearer(owner)).send({ version: 1, values: {} }),
      http().delete(`${COLLECTION}/${slug}/${id}`).set(bearer(owner)),
      http()
        .post(`${COLLECTION}/${slug}/${id}/publish`)
        .set(bearer(owner))
        .send({ expectedVersion: 1 }),
      http().post(`${COLLECTION}/${slug}/${id}/unpublish`).set(bearer(owner)),
      http()
        .post(`${COLLECTION}/${slug}/${id}/discard`)
        .set(bearer(owner))
        .send({ expectedVersion: 1 }),
      http()
        .post(`${COLLECTION}/${slug}/${id}/presence`)
        .set(bearer(owner))
        .send({ state: 'editing' }),
      bulk('create', owner, { items: [{ values: { title: 'x' } }] }, slug),
      bulk('publish', owner, { items: [{ documentId: id, expectedVersion: 1 }] }, slug),
      bulk('unpublish', owner, { items: [{ documentId: id }] }, slug),
      bulk('delete', owner, { items: [{ documentId: id }] }, slug),
    ];
    for (const res of await Promise.all(calls)) expect(res.status).toBe(404);
    expect(await countRows(slug)).toBe(0);
  });

  it('answers 404 on every old route without a kind segment (CE-13)', async () => {
    const slug = ARTICLE_DEFINITION.slug;
    const old = COLLECTION.replace(/\/collection$/, '');
    const id = '00000000-0000-4000-8000-000000000000';
    const auth = bearer(owner);
    const calls = [
      http().get(`${old}/${slug}`).set(auth),
      http()
        .post(`${old}/${slug}`)
        .set(auth)
        .send({ values: { title: 'x' } }),
      http().get(`${old}/${slug}/${id}`).set(auth),
      http().put(`${old}/${slug}/${id}`).set(auth).send({ version: 1, values: {} }),
      http().delete(`${old}/${slug}/${id}`).set(auth),
      http().post(`${old}/${slug}/${id}/publish`).set(auth).send({ expectedVersion: 1 }),
      http().post(`${old}/${slug}/${id}/unpublish`).set(auth),
      http().post(`${old}/${slug}/${id}/discard`).set(auth).send({ expectedVersion: 1 }),
      http().post(`${old}/${slug}/${id}/presence`).set(auth).send({ state: 'editing' }),
      ...['create', 'publish', 'unpublish', 'delete'].map((action) =>
        http().post(`${old}/${slug}/bulk/${action}`).set(auth).send({ items: [] }),
      ),
    ];
    for (const res of await Promise.all(calls)) expect(res.status).toBe(404);
  });

  it('answers a reviewer 403 REVIEWER_READ_ONLY on every write and bulk route', async () => {
    const id = '00000000-0000-4000-8000-000000000000';
    const calls = [
      create(reviewer),
      write('put', reviewer, `/${id}`, { version: 1, values: {} }),
      write('delete', reviewer, `/${id}`),
      write('post', reviewer, `/${id}/publish`, { expectedVersion: 1 }),
      write('post', reviewer, `/${id}/unpublish`),
      write('post', reviewer, `/${id}/discard`, { expectedVersion: 1 }),
      write('post', reviewer, `/${id}/presence`, { state: 'editing' }),
      bulk('create', reviewer, { items: [{ values: { title: 'x' } }] }),
      bulk('publish', reviewer, { items: [{ documentId: id, expectedVersion: 1 }] }),
      bulk('unpublish', reviewer, { items: [{ documentId: id }] }),
      bulk('delete', reviewer, { items: [{ documentId: id }] }),
    ];
    for (const res of await Promise.all(calls)) {
      expect(res.status).toBe(403);
      expect(code(res)).toBe(REVIEWER_READ_ONLY);
    }
  });

  describe('bulk', () => {
    const items = (count: number, tag: string) =>
      Array.from({ length: count }, (_, i) => ({ values: { title: `${tag}${i}` } }));

    it('creates, publishes, unpublishes and deletes items', async () => {
      const made = await bulk('create', owner, { atomic: false, items: items(3, 'b') });
      expect(made.status).toBe(200);
      const results = made.body as { succeeded: number; results: { documentId: string }[] };
      expect(results.succeeded).toBe(3);
      const ids = results.results.map((r) => r.documentId);

      const published = await bulk('publish', owner, {
        atomic: false,
        items: ids.map((documentId) => ({ documentId, expectedVersion: 1 })),
      });
      expect((published.body as { succeeded: number }).succeeded).toBe(3);
      const unpublished = await bulk('unpublish', owner, {
        atomic: false,
        items: ids.map((documentId) => ({ documentId })),
      });
      expect((unpublished.body as { succeeded: number }).succeeded).toBe(3);
      const removed = await bulk('delete', owner, {
        atomic: false,
        items: ids.map((documentId) => ({ documentId })),
      });
      expect((removed.body as { succeeded: number }).succeeded).toBe(3);
    });

    it('answers 400 over the item limit and accepts exactly the limit', async () => {
      const over = await bulk('create', owner, {
        atomic: false,
        items: items(BULK_MAX_ITEMS + 1, 'o'),
      });
      expect(over.status).toBe(400);
      const exact = await bulk('create', owner, {
        atomic: false,
        items: items(BULK_MAX_ITEMS, 'e'),
      });
      expect(exact.status).toBe(200);
      expect((exact.body as { succeeded: number }).succeeded).toBe(BULK_MAX_ITEMS);
    });

    it('accepts a body between 100 KB and 1 MB on the kind path (the bulk limit covers it)', async () => {
      const res = await bulk('create', owner, {
        atomic: false,
        items: Array.from({ length: BULK_LARGE_ITEMS }, () => ({
          values: { title: 'y'.repeat(BULK_LARGE_ITEM_CHARS) },
        })),
      });
      expect(res.status).toBe(200);
      expect((res.body as { succeeded: number }).succeeded).toBe(BULK_LARGE_ITEMS);
    });
  });
});
