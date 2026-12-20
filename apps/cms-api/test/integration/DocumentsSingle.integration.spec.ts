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
import { hashPassword } from '../../src/modules/identity/application/Password.service';
import { REVIEWER_SEAT_RELEASE_DELAY_MS } from '../../src/modules/reviewer/domain/Reviewer.constants';
import {
  ARTICLE_DEFINITION,
  NOTE_DEFINITION,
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
const OLD_ROUTE_DEFINITION = { ...SETTINGS_DEFINITION, slug: 'old-route-settings' } as const;

const PASSWORD = 'correct horse battery staple';
const API = '/api/v1';
const SINGLE = `${API}/documents/single`;
const OLD_ROOT = `${API}/documents`;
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
      OLD_ROUTE_DEFINITION,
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
      .send({ note: '<p>single</p>', turnstileToken: 'token' });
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

  it('applies the same check to the old create route of a single type', async () => {
    const first = await http()
      .post(`${OLD_ROOT}/${OLD_ROUTE_DEFINITION.slug}`)
      .set(bearer(owner))
      .send({ values: { title: 'A' } });
    expect(first.status).toBe(201);
    const second = await http()
      .post(`${OLD_ROOT}/${OLD_ROUTE_DEFINITION.slug}`)
      .set(bearer(owner))
      .send({ values: { title: 'B' } });
    expect(second.status).toBe(409);
    expect(code(second)).toBe('DOCUMENT_SINGLE_EXISTS');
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
});
