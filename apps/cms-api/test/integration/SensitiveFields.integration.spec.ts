import { randomUUID } from 'node:crypto';

import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Kysely } from 'kysely';
import request from 'supertest';

import {
  openPrisma,
  type PrismaHandle,
} from '../../src/infrastructure/database/PrismaClient.adapter';
import { MASKED_FIELDS_KEY } from '../../src/modules/access/domain/Access.constants';
import { createContentDb } from '../../src/modules/content-engine/adapters/ContentDatabase.adapter';
import { KyselyContentRepository } from '../../src/modules/content-engine/adapters/KyselyContent.repository';
import { DEFAULT_CONTENT_PATHS } from '../../src/modules/content-engine/adapters/MigrationFiles.adapter';
import { runContentMigrations } from '../../src/modules/content-engine/adapters/MigrationRunner.adapter';
import type { ContentDatabase } from '../../src/modules/content-engine/adapters/TreeLoader.adapter';
import { ContentRegistry } from '../../src/modules/content-engine/application/ContentRegistry.service';
import { createMigrationDb } from '../../src/modules/content-engine/cli/ContentEngineCli.setup';
import type { ContentTypeRegistry } from '../../src/modules/content-engine/domain/ContentTypeRegistry.entity';
import { TURNSTILE_VERIFIER, type TurnstileVerifier } from '../../src/modules/human-check';
import { hashPassword } from '../../src/modules/identity/application/account/Password.service';
import { seedRolePermissions, seedSystemRoles } from '../fixtures/Access.fixture';
import { loadRegistryFromDatabase } from '../fixtures/ContentRegistry.fixture';
import { inContentUnit } from '../fixtures/ContentUnit.fixture';
import { createCoreTemplate } from '../fixtures/CoreDb.fixture';
import { COLLECTION_DOCUMENTS, SINGLE_DOCUMENTS } from '../fixtures/DocumentRoutes.fixture';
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
const PROFILE = `${SINGLE_DOCUMENTS}/cv-profile`;
const PAGE_CV_A = `${COLLECTION_DOCUMENTS}/page-cv-a`;
const GRAPHQL = `${API}/graphql`;
const RAW = {
  phone: 'RAW-PHONE-5550100',
  email: 'RAW-EMAIL@example.com',
  address: 'RAW-ADDRESS-1',
  github: 'RAW-GITHUB',
  company: 'RAW-COMPANY',
};
const VISIBLE = { name: 'Visible Name', linkedin: 'visible-linkedin' };

let ipCounter = 0;
const nextIp = () => `10.51.0.${(ipCounter += 1)}`;

const verifier = {
  isConfigured: true,
  verify: () => Promise.resolve('passed' as const),
} satisfies TurnstileVerifier;

interface Page {
  data: {
    values: Record<string, unknown>;
    components: Record<string, { values: Record<string, unknown> }[]>;
    [MASKED_FIELDS_KEY]: string[];
  }[];
}

describe('sensitive owner-only types are closed to everyone but the owner (SPEC D2, RV-mask)', () => {
  let postgres: TestPostgres;
  let app: NestExpressApplication;
  let db: PrismaHandle;
  let content: Kysely<ContentDatabase>;

  beforeAll(async () => {
    postgres = await startPostgres();
    const template = await createCoreTemplate(postgres.getConnectionUri());
    const databaseUrl = await template.fresh();
    db = openPrisma(databaseUrl);
    await seedSystemRoles(db.prisma);
    await seedRolePermissions(db.prisma);

    const migrationDb = createMigrationDb(databaseUrl);
    let registry: ContentTypeRegistry;
    try {
      await runContentMigrations(migrationDb, DEFAULT_CONTENT_PATHS.migrationsDir);
      registry = await loadRegistryFromDatabase(migrationDb);
    } finally {
      await migrationDb.destroy();
    }
    content = createContentDb(databaseUrl);
    const repository = new KyselyContentRepository(registry);
    await inContentUnit(content, async (unit) => {
      await repository.insertTree(unit, 'cv-profile', {
        documentId: randomUUID(),
        publishedAt: new Date(),
        values: {
          ...VISIBLE,
          ...pick(RAW, ['phone', 'email', 'address', 'github']),
        },
        components: {},
      });
      await repository.insertTree(unit, 'page-cv-a', {
        documentId: randomUUID(),
        publishedAt: new Date(),
        values: { position: 'Engineer', isMain: true },
        components: {
          experiences: [
            {
              componentUid: randomUUID(),
              values: { company: RAW.company, location: 'Remote' },
              components: {},
            },
          ],
          projects: [
            {
              componentUid: randomUUID(),
              values: { name: 'Project Name' },
              components: {},
            },
          ],
        },
      });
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
  });

  afterAll(async () => {
    await app?.close();
    await content?.destroy();
    await db?.close();
    await postgres?.stop();
  });

  const http = () => request(app.getHttpServer());
  const from = () => ({ 'X-Forwarded-For': nextIp() });
  const bearer = (token: string) => ({
    Authorization: `Bearer ${token}`,
    ...from(),
  });
  const expectNoRawValue = (body: unknown) => {
    for (const value of Object.values(RAW)) {
      expect(JSON.stringify(body)).not.toContain(value);
    }
  };

  let accountCount = 0;
  async function signedIn(roleSlug: string): Promise<string> {
    accountCount += 1;
    const email = `rv-mask-${accountCount}@example.test`;
    await db.prisma.account.create({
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
      .set(from())
      .send({ email, password: PASSWORD });
    return (res.body as { accessToken: string }).accessToken;
  }

  let ownerSignIn: Promise<string> | undefined;
  const ownerToken = () => (ownerSignIn ??= signedIn('owner'));

  async function reviewerToken(): Promise<string> {
    const owner = await ownerToken();
    const enabled = await http()
      .put(`${API}/reviewer/settings`)
      .set(bearer(owner))
      .send({ enabled: true });
    expect(enabled.status).toBe(200);
    const res = await http().post(`${API}/reviewer/sessions`).set(from()).send({
      note: '<p>hello</p>',
      turnstileToken: 'token',
    });
    expect(res.status).toBe(201);
    return (res.body as { accessToken: string }).accessToken;
  }

  const profileOf = (token?: string) =>
    http()
      .get(`${PROFILE}?status=published`)
      .set(token === undefined ? from() : bearer(token));

  describe.each([
    ['an anonymous visitor', () => Promise.resolve(undefined), 403],
    ['a reviewer session', reviewerToken, 404],
    ['an editor', () => signedIn('editor'), 403],
  ])('%s', (_label, tokenOf, closedStatus) => {
    let token: string | undefined;
    beforeAll(async () => {
      token = await tokenOf();
    });
    const authed = () => (token === undefined ? from() : bearer(token));

    it.each([
      ['cv-profile', PROFILE],
      ['page-cv-a', PAGE_CV_A],
    ])('REST: owner-only %s is closed with no raw value', async (_slug, url) => {
      const res = await http().get(`${url}?status=published`).set(authed());
      expect(res.status).toBe(closedStatus);
      expectNoRawValue(res.body);
    });

    it('GraphQL: owner-only cvProfile sends no raw value', async () => {
      const res = await http()
        .post(GRAPHQL)
        .set(authed())
        .send({ query: '{ cvProfile { name phone _maskedFields } }' });
      expectNoRawValue(res.body);
      expect(JSON.stringify(res.body)).not.toContain(VISIBLE.name);
    });

    it('filter or sort on a sensitive field never reaches the data', async () => {
      for (const query of [
        `?filter[phone]=${RAW.phone}`,
        '?sort=phone',
        `?filter[email][eq]=${RAW.email}`,
      ]) {
        const res = await http().get(`${PROFILE}${query}`).set(authed());
        expect(res.status).toBe(closedStatus);
        expectNoRawValue(res.body);
      }
    });
  });

  it('the owner reads the raw values (owner-only types, SPEC D2)', async () => {
    const owner = await ownerToken();
    const res = await profileOf(owner);
    expect(res.status).toBe(200);
    const record = (res.body as { data: Page['data'][number] | null }).data;
    expect(record?.values.phone).toBe(RAW.phone);
    expect(record?.[MASKED_FIELDS_KEY]).toEqual([]);
  });
});

function pick<T extends object, K extends keyof T>(source: T, keys: K[]) {
  return Object.fromEntries(keys.map((key) => [key, source[key]])) as Pick<T, K>;
}
