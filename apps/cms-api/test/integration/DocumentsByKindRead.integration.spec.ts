import { randomUUID } from 'node:crypto';

import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Kysely } from 'kysely';
import { Client } from 'pg';
import request from 'supertest';

import {
  openPrisma,
  type PrismaHandle,
} from '../../src/infrastructure/database/PrismaClient.adapter';
import { MASKED_FIELDS_KEY } from '../../src/modules/access/domain/Access.constants';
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
import { hashPassword } from '../../src/modules/identity/application/Password.service';
import { REVIEWER_SEAT_RELEASE_DELAY_MS } from '../../src/modules/reviewer/domain/Reviewer.constants';
import {
  ARTICLE_DEFINITION,
  NOTE_DEFINITION,
  seedRolePermissions,
  seedSystemRoles,
} from '../fixtures/Access.fixture';
import { inContentUnit } from '../fixtures/ContentUnit.fixture';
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
const EMPTY_SINGLE_DEFINITION = { ...SETTINGS_DEFINITION, slug: 'empty-settings' } as const;

const PASSWORD = 'correct horse battery staple';
const API = '/api/v1';
const SINGLE = `${API}/documents/single`;
const COLLECTION = `${API}/documents/collection`;
const OCTET_RANGE = 250;
const UNKNOWN_SLUG = 'no-such-type';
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

const ids = { article: randomUUID(), settings: randomUUID() };
type Headers = Record<string, string>;
interface DocBody {
  documentId: string;
  values: { title?: string; phone?: string };
  [MASKED_FIELDS_KEY]: string[];
}

describe('document reads by kind (CE-10..CE-12, CE-17; Postgres 17 via Testcontainers)', () => {
  let postgres: TestPostgres;
  let app: NestExpressApplication;
  let db: PrismaHandle;
  let content: Kysely<ContentDatabase>;
  let accountCount = 0;
  let owner: string;
  let editor: string;
  let narrowReader: string;
  let noAccess: string;
  let readOnlyToken: string;
  let reviewer: string;

  beforeAll(async () => {
    postgres = await startPostgres();
    const template = await createCoreTemplate(postgres.getConnectionUri());
    const databaseUrl = await template.fresh();
    db = openPrisma(databaseUrl);
    await seedSystemRoles(db.prisma);
    await seedRolePermissions(db.prisma);
    await db.prisma.role.update({
      where: { slug: 'reviewer' },
      data: {
        permissions: {
          create: ['article', SETTINGS_DEFINITION.slug].map((subject) => ({
            subject,
            action: 'read' as const,
          })),
        },
      },
    });

    const registry = ContentTypeRegistry.fromDefinitions([
      ARTICLE_DEFINITION,
      NOTE_DEFINITION,
      SETTINGS_DEFINITION,
      EMPTY_SINGLE_DEFINITION,
    ]);
    const definitions = registry.slugs().map((slug) => registry.resolve(slug).definition);
    const client = new Client({ connectionString: databaseUrl });
    await client.connect();
    await client.query(planMigration(emptySnapshot(), definitions).statements.join('\n'));
    await client.end();

    content = createContentDb(databaseUrl);
    const repository = new KyselyContentRepository(registry);
    await inContentUnit(content, async (unit) => {
      await repository.insertTree(unit, 'article', {
        documentId: ids.article,
        publishedAt: new Date(),
        values: { title: 'An article' },
        components: {},
      });
      await repository.insertTree(unit, SETTINGS_DEFINITION.slug, {
        documentId: ids.settings,
        publishedAt: new Date(),
        values: { title: 'Live title', phone: 'RAW-PHONE' },
        components: {},
      });
      await repository.insertTree(unit, SETTINGS_DEFINITION.slug, {
        documentId: ids.settings,
        publishedAt: null,
        values: { title: 'Draft title', phone: 'RAW-PHONE' },
        components: {},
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
        { token: ContentRegistry, value: { registry: () => Promise.resolve(registry) } },
        { token: TURNSTILE_VERIFIER, value: verifier },
      ],
    );
    owner = await signedIn('owner');
    editor = await signedIn('editor');
    await customRole('no-access', 15, []);
    noAccess = await signedIn('no-access');
    await customRole('narrow-readers', 20, [
      { subject: SETTINGS_DEFINITION.slug, action: 'read', readableFields: ['title'] },
    ]);
    narrowReader = await signedIn('narrow-readers');
    readOnlyToken = await apiToken([
      { subject: 'article', action: 'read' },
      { subject: SETTINGS_DEFINITION.slug, action: 'read' },
    ]);
    const enabled = await http()
      .put(`${API}/reviewer/settings`)
      .set(bearer(owner))
      .send({ enabled: true });
    if (enabled.status !== 200) throw new Error(`reviewer toggle failed: ${enabled.status}`);
    reviewer = await reviewerToken();
  });

  afterAll(async () => {
    await app?.close();
    await content?.destroy();
    await db?.close();
    await postgres?.stop();
  });

  const http = () => request(app.getHttpServer());
  const anonymous = (): Headers => ({ 'X-Forwarded-For': nextIp() });
  const bearer = (token: string): Headers => ({
    Authorization: `Bearer ${token}`,
    'X-Forwarded-For': nextIp(),
  });

  async function signedIn(roleSlug: string): Promise<string> {
    accountCount += 1;
    const email = `kind-user${accountCount}@example.test`;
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
      .set(anonymous())
      .send({ email, password: PASSWORD });
    expect(res.status).toBe(200);
    return (res.body as { accessToken: string }).accessToken;
  }

  async function customRole(slug: string, rank: number, permissions: object[]): Promise<void> {
    const created = await http()
      .post(`${API}/roles`)
      .set(bearer(owner))
      .send({ slug, name: slug, rank });
    expect(created.status).toBe(201);
    const put = await http()
      .put(`${API}/roles/${(created.body as { id: string }).id}/permissions`)
      .set(bearer(owner))
      .send({ permissions });
    expect(put.status).toBe(200);
  }

  async function apiToken(permissions: object[]): Promise<string> {
    const res = await http()
      .post(`${API}/api-tokens`)
      .set(bearer(owner))
      .send({ name: 'kind-read', scope: { permissions } });
    expect(res.status).toBe(201);
    return (res.body as { token: string }).token;
  }

  async function reviewerToken(): Promise<string> {
    await db.prisma.reviewerSession.updateMany({
      data: { endedAt: new Date(Date.now() - REVIEWER_SEAT_RELEASE_DELAY_MS - 1_000) },
    });
    const res = await http()
      .post(`${API}/reviewer/sessions`)
      .set(anonymous())
      .send({ note: '<p>kind</p>', turnstileToken: 'token' });
    expect(res.status).toBe(201);
    return (res.body as { accessToken: string }).accessToken;
  }

  /** The error body without its per-request id, to compare two refusals. */
  const refusalOf = (res: request.Response) => {
    const { requestId: _requestId, ...rest } = res.body as { requestId?: string };
    return { status: res.status, ...rest };
  };
  const code = (res: request.Response) => (res.body as { errorCode?: string }).errorCode;
  const getAs = (url: string, headers: Headers) => http().get(url).set(headers);

  describe('single read (CE-10)', () => {
    it('answers the published document by default, with no-store', async () => {
      const res = await getAs(`${SINGLE}/${SETTINGS_DEFINITION.slug}`, anonymous());
      expect(res.status).toBe(200);
      expect(res.headers['cache-control']).toContain('no-store');
      const { data } = res.body as { data: DocBody };
      expect(data.documentId).toBe(ids.settings);
      expect(data.values.title).toBe('Live title');
    });

    it('answers the draft to an editor and the owner', async () => {
      for (const token of [owner, editor]) {
        const res = await getAs(
          `${SINGLE}/${SETTINGS_DEFINITION.slug}?status=draft`,
          bearer(token),
        );
        expect(res.status).toBe(200);
        expect((res.body as { data: DocBody }).data.values.title).toBe('Draft title');
      }
    });

    it('answers { data: null } for a single type with no document', async () => {
      const res = await getAs(`${SINGLE}/${EMPTY_SINGLE_DEFINITION.slug}`, anonymous());
      expect(res.status).toBe(200);
      expect(res.body).toEqual({ data: null });
    });

    it('refuses any query key but status with 400', async () => {
      for (const query of ['?page=1', '?sort=title', '?filter[title]=x', '?status=nope']) {
        const res = await getAs(`${SINGLE}/${SETTINGS_DEFINITION.slug}${query}`, bearer(editor));
        expect(res.status).toBe(400);
      }
    });

    it('masks fields like an item read and lists them in _maskedFields', async () => {
      const res = await getAs(`${SINGLE}/${SETTINGS_DEFINITION.slug}`, bearer(narrowReader));
      expect(res.status).toBe(200);
      const { data } = res.body as { data: DocBody };
      expect(data.values.title).toBe('Live title');
      expect(data.values.phone).toBe('***');
      expect(data[MASKED_FIELDS_KEY]).toContain('phone');
      expect(JSON.stringify(res.body)).not.toContain('RAW-PHONE');
    });

    it('gives a read-only token and a reviewer the published document only', async () => {
      for (const token of [readOnlyToken, reviewer]) {
        const published = await getAs(`${SINGLE}/${SETTINGS_DEFINITION.slug}`, bearer(token));
        expect((published.body as { data: DocBody }).data.values.title).toBe('Live title');
        const draft = await getAs(
          `${SINGLE}/${SETTINGS_DEFINITION.slug}?status=draft`,
          bearer(token),
        );
        expect(draft.status).not.toBe(200);
      }
    });
  });

  describe('collection list and item read (CE-11, CE-12)', () => {
    it('lists as the old list route does', async () => {
      const url = `${COLLECTION}/article?status=draft&page=1&pageSize=20&sort=-updatedAt`;
      const kind = await getAs(url, bearer(editor));
      const old = await getAs(`${API}/documents/article?status=draft`, bearer(editor));
      expect(kind.status).toBe(200);
      expect(kind.body).toEqual(old.body);
      expect(kind.headers['cache-control']).toContain('no-store');
    });

    it('reads one item as the old item route does', async () => {
      const kind = await getAs(`${COLLECTION}/article/${ids.article}`, anonymous());
      const old = await getAs(`${API}/documents/article/${ids.article}`, anonymous());
      expect(kind.status).toBe(200);
      expect(kind.body).toEqual(old.body);
    });

    it('keeps the list query rules (400 on an unknown key)', async () => {
      const res = await getAs(`${COLLECTION}/article?nope=1`, bearer(editor));
      expect(res.status).toBe(400);
    });
  });

  describe('wrong kind answers like an unknown type (CE-17)', () => {
    const callers = (): [string, () => Headers][] => [
      ['anonymous', anonymous],
      ['owner', () => bearer(owner)],
      ['editor', () => bearer(editor)],
      ['read-only token', () => bearer(readOnlyToken)],
      ['reviewer', () => bearer(reviewer)],
    ];

    it.each(callers())(
      'gives %s one answer for wrong kind and unknown slug',
      async (_n, headers) => {
        const unknownSingle = await getAs(`${SINGLE}/${UNKNOWN_SLUG}`, headers());
        const unknownCollection = await getAs(`${COLLECTION}/${UNKNOWN_SLUG}`, headers());
        const collectionOnSingle = await getAs(`${SINGLE}/article`, headers());
        const singleOnCollection = await getAs(
          `${COLLECTION}/${SETTINGS_DEFINITION.slug}`,
          headers(),
        );
        const singleItemOnCollection = await getAs(
          `${COLLECTION}/${SETTINGS_DEFINITION.slug}/${ids.settings}`,
          headers(),
        );
        for (const wrong of [collectionOnSingle, singleOnCollection, singleItemOnCollection]) {
          expect(wrong.status).toBe(404);
          expect(refusalOf(wrong)).toEqual(refusalOf(unknownCollection));
        }
        expect(unknownSingle.status).toBe(404);
        expect(refusalOf(unknownSingle)).toEqual(refusalOf(unknownCollection));
      },
    );

    it('answers a reviewer for a hidden type like an unknown type', async () => {
      const unknown = await getAs(`${COLLECTION}/${UNKNOWN_SLUG}`, bearer(reviewer));
      const hidden = await getAs(`${COLLECTION}/note`, bearer(reviewer));
      const hiddenSingle = await getAs(`${SINGLE}/note`, bearer(reviewer));
      for (const res of [hidden, hiddenSingle]) {
        expect(res.status).toBe(404);
        expect(refusalOf(res)).toEqual(refusalOf(unknown));
      }
    });

    it('gives a caller without read the same refusal on the right and the wrong kind', async () => {
      const right = await getAs(`${COLLECTION}/article`, bearer(noAccess));
      const wrong = await getAs(`${SINGLE}/article`, bearer(noAccess));
      expect(right.status).toBe(403);
      expect(wrong.status).toBe(right.status);
      expect(refusalOf(wrong)).toEqual(refusalOf(right));
    });

    it('checks the kind before the query is parsed', async () => {
      const res = await getAs(`${SINGLE}/article?page=nope&sort=-x`, bearer(editor));
      expect(res.status).toBe(404);
      expect(code(res)).not.toBe('VALIDATION_ERROR');
    });
  });

  describe('reviewer on the new routes', () => {
    it('reads the new routes and still gets 403 REVIEWER_READ_ONLY on a write', async () => {
      const read = await getAs(`${COLLECTION}/article`, bearer(reviewer));
      expect(read.status).toBe(200);
      const write = await http().post(`${API}/documents/article`).set(bearer(reviewer)).send({});
      expect(write.status).toBe(403);
      expect(code(write)).toBe(REVIEWER_READ_ONLY);
    });
  });
});
