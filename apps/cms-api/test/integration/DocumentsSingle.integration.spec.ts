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
import { SINGLE_DOCUMENTS } from '../fixtures/DocumentRoutes.fixture';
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

const SETTINGS_DEFINITION = {
  slug: 'site-settings',
  displayName: 'Site settings',
  kind: 'single',
  draftAndPublish: true,
  fields: [
    { name: 'title', type: 'string' },
    { name: 'phone', type: 'string' },
  ],
} as const;
const WRITE_DEFINITION = { ...SETTINGS_DEFINITION, slug: 'write-settings' } as const;
const EMPTY_DEFINITION = { ...SETTINGS_DEFINITION, slug: 'empty-settings' } as const;

const PASSWORD = 'correct horse battery staple';
const API = '/api/v1';
const SINGLE = SINGLE_DOCUMENTS;
const STALE_VERSION = 99;
const OCTET_RANGE = 250;
const PARALLEL_CREATES = 4;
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

describe('single type create (CE-15; Postgres 17 via Testcontainers)', () => {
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
      WRITE_DEFINITION,
      EMPTY_DEFINITION,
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
  const createSingle = (slug: string, token: string, title = 'First') =>
    http().post(`${SINGLE}/${slug}`).set(bearer(token)).send({ values: { title } });
  const countRows = (slug: string) =>
    db.prisma.$queryRawUnsafe<{ n: bigint }[]>(
      `select count(*) as n from content."${rootTableName(slug)}"`,
    );

  async function signedIn(roleSlug: string): Promise<string> {
    await db.prisma.account.create({
      data: {
        email: 'single-owner@example.test',
        displayName: 'Owner',
        passwordHash: await hashPassword(PASSWORD),
        status: 'active',
        role: { connect: { slug: roleSlug } },
      },
    });
    const res = await http()
      .post(`${API}/auth/login`)
      .set(anonymous())
      .send({ email: 'single-owner@example.test', password: PASSWORD });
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

  it('creates the document of a single type with none', async () => {
    const res = await createSingle(SETTINGS_DEFINITION.slug, owner);
    expect(res.status).toBe(201);
    expect(res.headers['cache-control']).toContain('no-store');
    expect((res.body as { version: number }).version).toBe(1);
  });

  it('answers 409 DOCUMENT_SINGLE_EXISTS for a second create and writes nothing', async () => {
    const before = await countRows(SETTINGS_DEFINITION.slug);
    const res = await createSingle(SETTINGS_DEFINITION.slug, owner, 'Second');
    expect(res.status).toBe(409);
    expect(code(res)).toBe('DOCUMENT_SINGLE_EXISTS');
    expect(JSON.stringify(res.body)).not.toMatch(/documentId/);
    expect(await countRows(SETTINGS_DEFINITION.slug)).toEqual(before);
  });

  it('leaves exactly one document when creates arrive at once', async () => {
    await db.prisma.$executeRawUnsafe(
      `delete from content."${rootTableName(SETTINGS_DEFINITION.slug)}"`,
    );
    const results = await Promise.all(
      Array.from({ length: PARALLEL_CREATES }, (_, index) =>
        createSingle(SETTINGS_DEFINITION.slug, owner, `Racer ${index}`),
      ),
    );
    expect(results.filter((res) => res.status === 201)).toHaveLength(1);
    expect(results.filter((res) => res.status === 409)).toHaveLength(PARALLEL_CREATES - 1);
    const rows = await countRows(SETTINGS_DEFINITION.slug);
    expect(Number(rows[0]?.n)).toBe(1);
  });

  it('answers a reviewer 403 REVIEWER_READ_ONLY', async () => {
    const res = await createSingle(SETTINGS_DEFINITION.slug, reviewer);
    expect(res.status).toBe(403);
    expect(code(res)).toBe(REVIEWER_READ_ONLY);
  });

  it('answers 404 for a collection type on the single route', async () => {
    const res = await createSingle('article', owner);
    expect(res.status).toBe(404);
  });

  describe('writes without a document id (CE-15, CR-4)', () => {
    const slug = WRITE_DEFINITION.slug;
    const url = (suffix = '') => `${SINGLE}/${slug}${suffix}`;
    const write = (
      method: 'put' | 'post' | 'delete',
      token: string,
      suffix = '',
      body: object = {},
      target: string = slug,
    ) => http()[method](`${SINGLE}/${target}${suffix}`).set(bearer(token)).send(body);
    const draftVersion = async (): Promise<number> => {
      const res = await http().get(`${url()}?status=draft`).set(bearer(owner));
      return (res.body as { data: { version: number } }).data.version;
    };

    it('answers 404 for every write while the type has no document', async () => {
      const empty = EMPTY_DEFINITION.slug;
      const calls = [
        write('put', owner, '', { version: 1, values: { title: 'x' } }, empty),
        write('post', owner, '/publish', { expectedVersion: 1 }, empty),
        write('post', owner, '/unpublish', {}, empty),
        write('post', owner, '/discard', { expectedVersion: 1 }, empty),
        write('post', owner, '/presence', { state: 'editing' }, empty),
        write('delete', owner, '', {}, empty),
      ];
      for (const res of await Promise.all(calls)) {
        expect(res.status).toBe(404);
        expect(code(res)).toBe('DOCUMENT_NOT_FOUND');
      }
    });

    it('saves, publishes, discards, unpublishes, shows presence and deletes', async () => {
      expect((await createSingle(slug, owner, 'One')).status).toBe(201);
      const saved = await write('put', owner, '', { version: 1, values: { title: 'Two' } });
      expect(saved.status).toBe(200);
      expect((saved.body as { version: number }).version).toBe(2);

      const overCap = await write('put', owner, '', {
        version: 2,
        values: { title: 'x'.repeat(20_001) },
      });
      expect(overCap.status).toBe(400);
      expect(overCap.body).toMatchObject({
        errorCode: 'DOCUMENT_INVALID',
        details: { path: 'values.title' },
      });

      const published = await write('post', owner, '/publish', { expectedVersion: 2 });
      expect(published.status).toBe(200);
      expect(published.body).toMatchObject({ version: 2 });
      expect((published.body as { documentId: string }).documentId).toEqual(expect.any(String));

      const edited = await write('put', owner, '', { version: 2, values: { title: 'Three' } });
      expect(edited.status).toBe(200);
      const discarded = await write('post', owner, '/discard', { expectedVersion: 3 });
      expect(discarded.status).toBe(200);

      const presence = await write('post', owner, '/presence', { state: 'editing' });
      expect(presence.status).toBe(200);
      expect(presence.body as unknown[]).toHaveLength(1);

      expect((await write('post', owner, '/unpublish')).status).toBe(204);
      expect((await write('delete', owner)).status).toBe(204);
      const after = await http().get(`${url()}?status=draft`).set(bearer(owner));
      expect((after.body as { data: unknown }).data).toBeNull();
    });

    it('answers a stale version 409 DOCUMENT_VERSION_CONFLICT on save, publish and discard', async () => {
      await createSingle(slug, owner, 'Stale');
      const save = await write('put', owner, '', {
        version: STALE_VERSION,
        values: { title: 'x' },
      });
      expect(save.status).toBe(409);
      expect(code(save)).toBe('DOCUMENT_VERSION_CONFLICT');
      const publish = await write('post', owner, '/publish', { expectedVersion: STALE_VERSION });
      expect(publish.status).toBe(409);
      expect(code(publish)).toBe('DOCUMENT_VERSION_CONFLICT');
      const discard = await write('post', owner, '/discard', { expectedVersion: STALE_VERSION });
      expect(discard.status).toBe(409);
      expect(code(discard)).toBe('DOCUMENT_VERSION_CONFLICT');
    });

    it('acts on the most recently updated document when a type holds two', async () => {
      const table = rootTableName(slug);
      await db.prisma.$executeRawUnsafe(
        `insert into content."${table}" (document_id, title, updated_at)
         values ('00000000-0000-7000-8000-000000000001', 'Old', now() - interval '1 day')`,
      );
      const current = await draftVersion();
      const res = await write('put', owner, '', { version: current, values: { title: 'Newest' } });
      expect(res.status).toBe(200);
      const old = await db.prisma.$queryRawUnsafe<{ title: string }[]>(
        `select title from content."${table}" where document_id = '00000000-0000-7000-8000-000000000001'`,
      );
      expect(old[0]?.title).toBe('Old');
    });

    it('never acts on another row when a delete races a save', async () => {
      const table = rootTableName(slug);
      const current = await draftVersion();
      const [saved, removed] = await Promise.all([
        write('put', owner, '', { version: current, values: { title: 'Race' } }),
        write('delete', owner),
      ]);
      // The save runs before the delete (200), finds its row gone (404), or starts after the
      // delete commits and finds the older row, whose version is not the one sent (409).
      const saveOutcome = saved.status === 409 ? code(saved) : saved.status;
      expect([200, 404, 'DOCUMENT_VERSION_CONFLICT']).toContain(saveOutcome);
      expect(removed.status).toBe(204);
      const rows = await db.prisma.$queryRawUnsafe<{ title: string }[]>(
        `select title from content."${table}" order by id`,
      );
      expect(rows.map((row) => row.title)).toEqual(['Old']);
    });

    it('answers a reviewer 403 REVIEWER_READ_ONLY on every write route', async () => {
      const calls = [
        write('put', reviewer, '', { version: 1, values: {} }),
        write('post', reviewer, '/publish', { expectedVersion: 1 }),
        write('post', reviewer, '/unpublish'),
        write('post', reviewer, '/discard', { expectedVersion: 1 }),
        write('post', reviewer, '/presence', { state: 'editing' }),
        write('delete', reviewer),
      ];
      for (const res of await Promise.all(calls)) {
        expect(res.status).toBe(403);
        expect(code(res)).toBe(REVIEWER_READ_ONLY);
      }
    });
  });
});
