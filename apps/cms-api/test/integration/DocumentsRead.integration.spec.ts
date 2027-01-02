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
import { hashPassword } from '../../src/modules/identity/application/account/Password.service';
import {
  ARTICLE_DEFINITION,
  NOTE_DEFINITION,
  OWNER_ONLY_DEFINITION,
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

const LINK_ONLY_DEFINITION = {
  slug: 'cv-page',
  displayName: 'CV page',
  kind: 'collection',
  draftAndPublish: true,
  linkOnly: true,
  fields: [{ name: 'title', type: 'string' }],
} as const;
const LINK_ONLY_SLUG = LINK_ONLY_DEFINITION.slug;
const OWNER_ONLY_SLUG = OWNER_ONLY_DEFINITION.slug;
const LINK_ONLY_LIST_QUERIES = [
  '',
  '?filter[title][eq]=Private',
  '?sort=title',
  '?filter[title][contains]=Priv',
  '?page=2&pageSize=1',
];

const PASSWORD = 'correct horse battery staple';
const DOCUMENTS = COLLECTION_DOCUMENTS;
const ROLES = '/api/v1/roles';
const TOKENS = '/api/v1/api-tokens';
const LOGIN = '/api/v1/auth/login';
const OCTET_RANGE = 250;
const CREATOR_ID = 424_242;
const RAW_PHONE = 'RAW-PHONE-5551234';
const RAW_BODY = '<p>RAW-BODY-SECRET</p>';

let ipCounter = 0;
function nextIp(): string {
  ipCounter += 1;
  return `10.4.${Math.floor(ipCounter / OCTET_RANGE)}.${(ipCounter % OCTET_RANGE) + 1}`;
}

interface DocRecord {
  id?: number;
  documentId: string;
  version: number;
  values: JsonObject;
  components: { reference: { values: JsonObject }[] | null };
  createdBy?: number;
  updatedBy?: number;
  [MASKED_FIELDS_KEY]: string[];
}
type JsonObject = { [key: string]: unknown };
interface Page {
  data: DocRecord[];
  meta: { page: number; pageSize: number; total: number };
}

const ids = {
  alpha: randomUUID(),
  beta: randomUUID(),
  gamma: randomUUID(),
  delta: randomUUID(),
  draftOnly: randomUUID(),
  note: randomUUID(),
  linkOnly: randomUUID(),
  ownerOnly: randomUUID(),
};

interface Seed {
  documentId: string;
  published: boolean;
  title: string;
  priority: number;
  score: string;
  featured: boolean;
  releaseDate: string;
  releasedAt: string;
  phone: string;
}

const SEEDS: Seed[] = [
  {
    documentId: ids.alpha,
    published: true,
    title: 'Alpha',
    priority: 3,
    score: '1.50',
    featured: true,
    releaseDate: '2026-03-01',
    releasedAt: '2026-03-01T10:00:00Z',
    phone: RAW_PHONE,
  },
  {
    documentId: ids.beta,
    published: true,
    title: 'Beta 100% real',
    priority: 1,
    score: '20.00',
    featured: false,
    releaseDate: '2026-01-15',
    releasedAt: '2026-01-15T10:00:00Z',
    phone: RAW_PHONE,
  },
  {
    documentId: ids.gamma,
    published: true,
    title: 'Gamma',
    priority: 2,
    score: '3.25',
    featured: true,
    releaseDate: '2026-02-10',
    releasedAt: '2026-02-10T10:00:00Z',
    phone: RAW_PHONE,
  },
  {
    documentId: ids.delta,
    published: true,
    title: 'Delta',
    priority: 4,
    score: '4.00',
    featured: false,
    releaseDate: '2026-04-01',
    releasedAt: '2026-04-01T10:00:00Z',
    phone: RAW_PHONE,
  },
  {
    documentId: ids.delta,
    published: false,
    title: 'Delta DRAFT',
    priority: 4,
    score: '4.00',
    featured: false,
    releaseDate: '2026-04-01',
    releasedAt: '2026-04-01T10:00:00Z',
    phone: RAW_PHONE,
  },
  {
    documentId: ids.draftOnly,
    published: false,
    title: 'Only a draft',
    priority: 9,
    score: '9.00',
    featured: false,
    releaseDate: '2026-05-01',
    releasedAt: '2026-05-01T10:00:00Z',
    phone: RAW_PHONE,
  },
];

describe('document read API (T20; Postgres 17 via Testcontainers)', () => {
  let postgres: TestPostgres;
  let app: NestExpressApplication;
  let db: PrismaHandle;
  let content: Kysely<ContentDatabase>;
  let accountCount = 0;
  let owner: string;
  let editor: string;
  let noAccess: string;
  let narrowReader: string;
  let priorityThree: string;
  let publicRoleId: string;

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
      LINK_ONLY_DEFINITION,
      OWNER_ONLY_DEFINITION,
    ]);
    const definitions = registry.slugs().map((slug) => registry.resolve(slug).definition);
    const client = new Client({ connectionString: databaseUrl });
    await client.connect();
    await client.query(planMigration(emptySnapshot(), definitions).statements.join('\n'));
    await client.end();

    content = createContentDb(databaseUrl);
    const repository = new KyselyContentRepository(registry);
    await inContentUnit(content, async (unit) => {
      for (const seed of SEEDS) {
        await repository.insertTree(unit, 'article', {
          documentId: seed.documentId,
          publishedAt: seed.published ? new Date() : null,
          createdBy: CREATOR_ID,
          values: {
            title: seed.title,
            body: RAW_BODY,
            priority: seed.priority,
            score: seed.score,
            featured: seed.featured,
            releaseDate: seed.releaseDate,
            releasedAt: seed.releasedAt,
            meta: { secret: 'RAW-META' },
          },
          components: {
            reference: [{ values: { name: 'Ann', phone: seed.phone } }],
          },
        });
      }
      await repository.insertTree(unit, 'note', {
        documentId: ids.note,
        publishedAt: null,
        values: { text: 'a live note' },
      });
      await repository.insertTree(unit, LINK_ONLY_SLUG, {
        documentId: ids.linkOnly,
        publishedAt: new Date(),
        values: { title: 'Private' },
      });
      await repository.insertTree(unit, OWNER_ONLY_SLUG, {
        documentId: ids.ownerOnly,
        publishedAt: new Date(),
        values: { title: 'Owner secret' },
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
      }),
      [
        {
          token: ContentRegistry,
          value: { registry: () => Promise.resolve(registry) },
        },
      ],
    );
    const roles = await db.prisma.role.findMany({
      select: { slug: true, documentId: true },
    });
    publicRoleId = roles.find((r) => r.slug === 'public')?.documentId ?? '';
    owner = await signedIn('owner');
    editor = await signedIn('editor');
    await customRole('no-access', 15, []);
    noAccess = await signedIn('no-access');
    await customRole('narrow-readers', 20, [
      {
        subject: 'article',
        action: 'read',
        readableFields: ['title', 'reference.name'],
      },
    ]);
    narrowReader = await signedIn('narrow-readers');
    await customRole('priority-three', 21, [
      {
        subject: 'article',
        action: 'read',
        conditions: {
          all: [{ field: 'priority', op: 'eq', value: 3 }],
        },
      },
    ]);
    priorityThree = await signedIn('priority-three');
  });

  afterAll(async () => {
    await app?.close();
    await content?.destroy();
    await db?.close();
    await postgres?.stop();
  });

  const http = () => request(app.getHttpServer());
  const asAnonymous = () => ({ 'X-Forwarded-For': nextIp() });
  const bearer = (token: string) => ({
    Authorization: `Bearer ${token}`,
    'X-Forwarded-For': nextIp(),
  });

  async function signedIn(roleSlug: string): Promise<string> {
    accountCount += 1;
    const email = `t20-user${accountCount}@example.test`;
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
      .post(LOGIN)
      .set('X-Forwarded-For', nextIp())
      .send({ email, password: PASSWORD });
    expect(res.status).toBe(200);
    return (res.body as { accessToken: string }).accessToken;
  }

  async function customRole(slug: string, rank: number, permissions: JsonObject[]) {
    const created = await http().post(ROLES).set(bearer(owner)).send({ slug, name: slug, rank });
    expect(created.status).toBe(201);
    await setPermissions((created.body as { id: string }).id, permissions);
  }

  async function setPermissions(roleId: string, permissions: JsonObject[]) {
    const put = await http()
      .put(`${ROLES}/${roleId}/permissions`)
      .set(bearer(owner))
      .send({ permissions });
    expect(put.status).toBe(200);
  }

  async function apiToken(scope: JsonObject[]): Promise<string> {
    const res = await http()
      .post(TOKENS)
      .set(bearer(owner))
      .send({ name: 't20', scope: { permissions: scope } });
    expect(res.status).toBe(201);
    return (res.body as { token: string }).token;
  }

  const list = (query: string, headers: JsonObject = asAnonymous()) =>
    http()
      .get(`${DOCUMENTS}/article${query}`)
      .set(headers as Record<string, string>);
  const titles = (res: request.Response) => (res.body as Page).data.map((r) => r.values.title);
  const code = (res: request.Response) => (res.body as { errorCode: string }).errorCode;

  describe('anonymous (public role), published only', () => {
    it('lists published rows with meta, no drafts, no account references', async () => {
      const res = await list('?sort=title');
      expect(res.status).toBe(200);
      expect(res.headers['cache-control']).toContain('no-store');
      expect(titles(res)).toEqual(['Alpha', 'Beta 100% real', 'Delta', 'Gamma']);
      const page = res.body as Page;
      expect(page.meta).toEqual({ page: 1, pageSize: 20, total: 4 });
      expect(page.data[0]).not.toHaveProperty('createdBy');
      expect(page.data[0]).not.toHaveProperty('updatedBy');
      expect(page.data[0]?.[MASKED_FIELDS_KEY]).toEqual([]);
    });

    it('returns date columns as YYYY-MM-DD strings and decimals as strings', async () => {
      const page = (await list('?sort=releaseDate')).body as Page;
      expect(page.data.map((r) => r.values.releaseDate)).toEqual([
        '2026-01-15',
        '2026-02-10',
        '2026-03-01',
        '2026-04-01',
      ]);
      expect(page.data[0]?.values.score).toBe('20.00');
    });

    it('refuses drafts (403) and still allows the published list', async () => {
      const res = await list('?status=draft');
      expect(res.status).toBe(403);
      expect((await list('?status=published')).status).toBe(200);
    });

    it('reads a type without draft and publish as live', async () => {
      const res = await http().get(`${DOCUMENTS}/note`).set(asAnonymous());
      expect(res.status).toBe(200);
      expect((res.body as Page).data[0]?.values.text).toBe('a live note');
    });

    it('404 for an unknown slug, 400 for a bad document id', async () => {
      const unknown = await http().get(`${DOCUMENTS}/nope`).set(asAnonymous());
      expect(unknown.status).toBe(404);
      const bad = await http().get(`${DOCUMENTS}/article/not-a-uuid`).set(asAnonymous());
      expect(bad.status).toBe(400);
    });

    it('a malformed Authorization header is 401, never a public read', async () => {
      for (const header of ['Bearer', 'Bearer not.a.jwt', 'Basic abc', '']) {
        const res = await list('', {
          Authorization: header,
          'X-Forwarded-For': nextIp(),
        });
        expect(res.status).toBe(401);
      }
      const token = await list('', bearer('ak_live_unknown'));
      expect(token.status).toBe(401);
    });

    it('fails closed when the public role has no read row', async () => {
      await setPermissions(publicRoleId, []);
      expect((await list('')).status).toBe(403);
      await setPermissions(publicRoleId, [{ subject: '*', action: 'read' }]);
      expect((await list('')).status).toBe(200);
    });
  });

  describe('anonymous throttle (120 per minute per IP)', () => {
    it('answers the 121st anonymous read from one IP with 429 and Retry-After', async () => {
      const ip = { 'X-Forwarded-For': nextIp() };
      for (let i = 0; i < 120; i += 1) {
        const res = await list('?pageSize=1', ip);
        expect(res.status).toBe(200);
      }
      const limited = await list('?pageSize=1', ip);
      expect(limited.status).toBe(429);
      expect(limited.headers['retry-after']).toBeDefined();
      expect(code(limited)).toBe('TOO_MANY_REQUESTS');
      const detail = await http().get(`${DOCUMENTS}/article/${ids.alpha}`).set(ip);
      expect(detail.status).toBe(429);
    });

    it('does not count signed-in reads, even from the throttled IP', async () => {
      const ip = { 'X-Forwarded-For': nextIp() };
      for (let i = 0; i < 125; i += 1) {
        const res = await list('?pageSize=1', {
          ...ip,
          Authorization: `Bearer ${editor}`,
        });
        expect(res.status).toBe(200);
      }
      expect((await list('?pageSize=1', ip)).status).toBe(200);
    });
  });

  describe('pagination and sorting', () => {
    it('pages with page and pageSize and keeps the total', async () => {
      const first = (await list('?sort=title&pageSize=3&page=1')).body as Page;
      const second = (await list('?sort=title&pageSize=3&page=2')).body as Page;
      expect(first.data.map((r) => r.values.title)).toEqual(['Alpha', 'Beta 100% real', 'Delta']);
      expect(second.data.map((r) => r.values.title)).toEqual(['Gamma']);
      expect(second.meta).toEqual({ page: 2, pageSize: 3, total: 4 });
      const beyond = (await list('?pageSize=3&page=9')).body as Page;
      expect(beyond.data).toEqual([]);
      expect(beyond.meta.total).toBe(4);
    });

    it('sorts descending with a minus and by several keys', async () => {
      expect(titles(await list('?sort=-priority'))).toEqual([
        'Delta',
        'Alpha',
        'Gamma',
        'Beta 100% real',
      ]);
      expect(titles(await list('?sort=featured,-priority'))).toEqual([
        'Delta',
        'Beta 100% real',
        'Alpha',
        'Gamma',
      ]);
    });

    it('orders ties by the default order, last updated first (CE-20)', async () => {
      const setUpdatedAt = (updatedAt: Date) =>
        content
          .withSchema('content')
          .updateTable('article')
          .set({ updated_at: updatedAt })
          .where('document_id', '=', ids.gamma)
          .returning('updated_at')
          .execute();
      const [before] = await content
        .withSchema('content')
        .selectFrom('article')
        .select('updated_at')
        .where('document_id', '=', ids.gamma)
        .execute();
      await setUpdatedAt(new Date(Date.now() + 60_000));
      try {
        expect(titles(await list('?sort=-featured'))).toEqual([
          'Gamma',
          'Alpha',
          'Beta 100% real',
          'Delta',
        ]);
      } finally {
        await setUpdatedAt(before?.updated_at as Date);
      }
    });

    it.each([
      '?page=0',
      '?pageSize=101',
      '?pageSize=abc',
      '?page=1.5',
      '?sort=',
      '?sort=a,a',
      '?sort=a,b,c,d',
      '?unknown=1',
      '?status=archived',
      '?page=1&page=2',
    ])('rejects %s with 400', async (query) => {
      expect((await list(query)).status).toBe(400);
    });
  });

  describe('filters', () => {
    it.each([
      ['?filter[title]=Alpha', ['Alpha']],
      ['?filter[title][eq]=Alpha', ['Alpha']],
      ['?filter[title][ne]=Alpha&sort=title', ['Beta 100% real', 'Delta', 'Gamma']],
      ['?filter[priority][gte]=3&sort=title', ['Alpha', 'Delta']],
      ['?filter[priority][lt]=2', ['Beta 100% real']],
      ['?filter[priority][in]=1&filter[priority][in]=2&sort=title', ['Beta 100% real', 'Gamma']],
      ['?filter[featured]=true&sort=title', ['Alpha', 'Gamma']],
      ['?filter[score][gt]=3.25&sort=title', ['Beta 100% real', 'Delta']],
      ['?filter[releaseDate][gte]=2026-03-01&sort=title', ['Alpha', 'Delta']],
      ['?filter[releasedAt][lt]=2026-02-01T00:00:00Z', ['Beta 100% real']],
      ['?filter[title][contains]=ALP', ['Alpha']],
      ['?filter[title][contains]=100%25', ['Beta 100% real']],
      ['?filter[title][contains]=%25', ['Beta 100% real']],
      ['?filter[title][contains]=_lpha', []],
      [`?filter[documentId]=${ids.gamma}`, ['Gamma']],
      ['?filter[title]=x%27%3B%20drop%20table%20article%3B--', []],
    ])('%s', async (query, expected) => {
      const res = await list(query);
      expect(res.status).toBe(200);
      expect(titles(res)).toEqual(expected);
      expect((res.body as Page).meta.total).toBe(expected.length);
    });

    it.each([
      ['an unknown field', '?filter[nope]=1', 'FIELD_UNKNOWN'],
      ['a json field', '?filter[meta]=x', 'BAD_REQUEST'],
      ['a component field', '?filter[reference]=x', 'BAD_REQUEST'],
      ['a nested field', '?filter[reference.name]=Ann', 'BAD_REQUEST'],
      ['createdBy for an anonymous actor', '?filter[createdBy]=1', 'FIELD_NOT_READABLE'],
      ['sort by createdBy for an anonymous actor', '?sort=createdBy', 'FIELD_NOT_READABLE'],
      ['an integer out of range', '?filter[priority]=99999999999', 'BAD_REQUEST'],
      ['a non-integer', '?filter[priority]=abc', 'BAD_REQUEST'],
      ['an impossible date', '?filter[releaseDate]=2026-02-31', 'BAD_REQUEST'],
      ['year zero', '?filter[releasedAt]=0000-01-01T00:00:00Z', 'BAD_REQUEST'],
      ['contains on an integer', '?filter[priority][contains]=1', 'BAD_REQUEST'],
      ['an ordering operator on a boolean', '?filter[featured][gt]=true', 'BAD_REQUEST'],
      ['an unknown operator', '?filter[title][like]=a', 'ACCESS_INVALID_REQUEST'],
      ['a malformed key', '?filter[title=a', 'ACCESS_INVALID_REQUEST'],
      ['two values for eq', '?filter[title]=a&filter[title]=b', 'ACCESS_INVALID_REQUEST'],
    ])('rejects %s with 400', async (_name, query, errorCode) => {
      const res = await list(query);
      expect(res.status).toBe(400);
      expect(code(res)).toBe(errorCode);
    });

    it.each([
      ['ncontains', '?filter[title][ncontains]=ta&sort=title', ['Alpha', 'Gamma']],
      [
        'ncontains with its wildcards escaped',
        '?filter[title][ncontains]=%25&sort=title',
        ['Alpha', 'Delta', 'Gamma'],
      ],
      [
        'between on an integer, both bounds included',
        '?filter[priority][between]=2&filter[priority][between]=3&sort=title',
        ['Alpha', 'Gamma'],
      ],
      [
        'nbetween on an integer',
        '?filter[priority][nbetween]=2&filter[priority][nbetween]=3&sort=title',
        ['Beta 100% real', 'Delta'],
      ],
      [
        'between on a date',
        '?filter[releaseDate][between]=2026-03-01&filter[releaseDate][between]=2099-01-01&sort=title',
        ['Alpha', 'Delta'],
      ],
      [
        'between on a datetime',
        '?filter[releasedAt][between]=2000-01-01T00:00:00Z&filter[releasedAt][between]=2026-02-01T00:00:00Z',
        ['Beta 100% real'],
      ],
    ])('the %s filter', async (_name, query, expected) => {
      const res = await list(query);
      expect(res.status).toBe(200);
      expect(titles(res)).toEqual(expected);
    });

    it.each([
      [
        'two conditions joined by and',
        '?where[0][priority][gte]=3&where[1][featured]=true&sort=title',
        ['Alpha'],
      ],
      [
        'two conditions joined by or',
        '?where[0][title]=Alpha&where[1][title]=Gamma&join[1]=or&sort=title',
        ['Alpha', 'Gamma'],
      ],
      [
        'A and B or C as (A and B) or C',
        '?where[0][priority][gte]=3&where[1][featured]=true&where[2][title]=Delta&join[1]=and&join[2]=or&sort=title',
        ['Alpha', 'Delta'],
      ],
      [
        'A or B and C as A or (B and C)',
        '?where[0][title]=Delta&where[1][priority][gte]=3&where[2][featured]=true&join[1]=or&join[2]=and&sort=title',
        ['Alpha', 'Delta'],
      ],
      [
        'the indexes out of order',
        '?where[1][title]=Gamma&where[0][title]=Alpha&join[1]=or&sort=title',
        ['Alpha', 'Gamma'],
      ],
      [
        'a range given as repeated keys',
        '?where[0][priority][between]=2&where[0][priority][between]=3&sort=title',
        ['Alpha', 'Gamma'],
      ],
      ['a single where condition', '?where[0][title][contains]=ALP', ['Alpha']],
    ])('the where form: %s', async (_name, query, expected) => {
      const res = await list(query);
      expect(res.status).toBe(200);
      expect(titles(res)).toEqual(expected);
      expect((res.body as Page).meta.total).toBe(expected.length);
    });

    it('answers the old filter form and the same where form alike', async () => {
      const old = await list('?filter[priority][gte]=3&filter[featured]=true');
      const next = await list('?where[0][priority][gte]=3&where[1][featured]=true');
      expect(titles(old)).toEqual(titles(next));
    });

    it('never lets an or group return a row the role row condition excludes', async () => {
      const res = await list(
        '?where[0][title]=Alpha&where[1][title]=Gamma&where[2][priority][gte]=1&join[1]=or&join[2]=or&sort=title',
        bearer(priorityThree),
      );
      expect(titles(res)).toEqual(['Alpha']);
      expect((res.body as Page).meta.total).toBe(1);
    });

    it.each([
      ['an index gap', '?where[0][title]=a&where[2][title]=b'],
      ['join[0]', '?where[0][title]=a&join[0]=or'],
      ['a join that is not and or or', '?where[0][title]=a&where[1][title]=b&join[1]=xor'],
      ['a join with no condition', '?where[0][title]=a&join[1]=or'],
      ['filter and where together', '?where[0][title]=a&filter[title]=b'],
      ['a between with one value', '?where[0][priority][between]=2'],
      [
        'a nbetween with three values',
        '?where[0][priority][nbetween]=1&where[0][priority][nbetween]=2&where[0][priority][nbetween]=3',
      ],
      ['a between on text', '?where[0][title][between]=a&where[0][title][between]=b'],
      ['ncontains on an integer', '?where[0][priority][ncontains]=1'],
      [
        'a between value of the wrong type',
        '?where[0][priority][between]=1&where[0][priority][between]=x',
      ],
      ['a malformed where key', '?where[0][title=a'],
      [
        'more conditions than the limit',
        `?${Array.from({ length: 11 }, (_, index) => `where[${index}][title]=a`).join('&')}`,
      ],
    ])('rejects %s with 400', async (_name, query) => {
      const res = await list(query);
      expect(res.status).toBe(400);
      expect(JSON.stringify(res.body)).not.toContain('xor');
    });

    it('lets signed-in accounts filter and sort by createdBy', async () => {
      const res = await list(`?filter[createdBy]=${CREATOR_ID}&sort=createdBy`, bearer(editor));
      expect(res.status).toBe(200);
      expect((res.body as Page).meta.total).toBe(4);
      expect((res.body as Page).data[0]?.createdBy).toBe(CREATOR_ID);
    });
  });

  describe('signed-in accounts', () => {
    it('editor reads drafts; the draft list has its own rows', async () => {
      const res = await list('?status=draft&sort=title', bearer(editor));
      expect(res.status).toBe(200);
      expect(titles(res)).toEqual(['Delta DRAFT', 'Only a draft']);
    });

    it('a role without read on the type gets 403', async () => {
      expect((await list('', bearer(noAccess))).status).toBe(403);
    });

    it('masks unreadable fields and never sends their raw values', async () => {
      const res = await list('?sort=title', bearer(narrowReader));
      expect(res.status).toBe(200);
      const first = (res.body as Page).data[0];
      expect(first?.values.title).toBe('Alpha');
      expect(first?.values.body).toBe('***');
      expect(first?.values.priority).toBeNull();
      expect(first?.values.meta).toBeNull();
      expect(first?.[MASKED_FIELDS_KEY]).toEqual(expect.arrayContaining(['body', 'priority']));
      expect(first).not.toHaveProperty('components');
      expect(first?.[MASKED_FIELDS_KEY]).not.toContain('reference.phone');
      expect(JSON.stringify(res.body)).not.toContain('RAW');
      expect(JSON.stringify(res.body)).not.toContain('2026-03-01');
    });

    it('filter or sort on a masked field is 400 FIELD_NOT_READABLE', async () => {
      for (const query of [
        '?filter[priority]=3',
        '?filter[body][contains]=SECRET',
        '?sort=priority',
        '?sort=-score',
      ]) {
        const res = await list(query, bearer(narrowReader));
        expect(res.status).toBe(400);
        expect(code(res)).toBe('FIELD_NOT_READABLE');
      }
      expect((await list('?filter[title]=Alpha', bearer(narrowReader))).status).toBe(200);
    });

    it('applies the role row conditions to list, total and detail', async () => {
      const res = await list('', bearer(priorityThree));
      expect(titles(res)).toEqual(['Alpha']);
      expect((res.body as Page).meta.total).toBe(1);
      const hidden = await http()
        .get(`${DOCUMENTS}/article/${ids.gamma}`)
        .set(bearer(priorityThree));
      expect(hidden.status).toBe(404);
      const shown = await http()
        .get(`${DOCUMENTS}/article/${ids.alpha}`)
        .set(bearer(priorityThree));
      expect(shown.status).toBe(200);
    });
  });

  describe('detail', () => {
    const detail = (id: string, query = '', headers = asAnonymous()) =>
      http().get(`${DOCUMENTS}/article/${id}${query}`).set(headers);

    it('returns the published row, masked like the list', async () => {
      const res = await detail(ids.alpha);
      expect(res.status).toBe(200);
      const body = res.body as DocRecord;
      expect(body.documentId).toBe(ids.alpha);
      expect(body.values.releaseDate).toBe('2026-03-01');
      expect(body.components.reference?.[0]?.values.phone).toBe(RAW_PHONE);
      const narrow = await detail(ids.alpha, '', bearer(narrowReader));
      expect(JSON.stringify(narrow.body)).not.toContain('RAW');
    });

    it('masks component fields for a narrow reader (components are read here, not in the list)', async () => {
      const res = await detail(ids.alpha, '', bearer(narrowReader));
      expect(res.status).toBe(200);
      const body = res.body as DocRecord;
      expect(body.components.reference?.[0]?.values).toEqual({ name: 'Ann', phone: '***' });
      expect(body[MASKED_FIELDS_KEY]).toEqual(expect.arrayContaining(['reference.phone']));
    });

    it('serves the draft and the published row of one document apart', async () => {
      const published = (await detail(ids.delta)).body as DocRecord;
      const draft = (await detail(ids.delta, '?status=draft', bearer(editor))).body as DocRecord;
      expect(published.values.title).toBe('Delta');
      expect(draft.values.title).toBe('Delta DRAFT');
    });

    it('404 for a draft-only document read as published, 403 for drafts without rights', async () => {
      const res = await detail(ids.draftOnly);
      expect(res.status).toBe(404);
      expect(code(res)).toBe('DOCUMENT_NOT_FOUND');
      expect((await detail(ids.draftOnly, '?status=draft')).status).toBe(403);
      expect((await detail(ids.draftOnly, '?status=draft', bearer(editor))).status).toBe(200);
      expect((await detail(randomUUID())).status).toBe(404);
    });
  });

  describe('publishState (SPEC §16.2)', () => {
    const MANY_DOCUMENTS = 20;
    const stateOf = async (id: string, status: 'draft' | 'published', token = editor) =>
      (
        (await http().get(`${DOCUMENTS}/article/${id}?status=${status}`).set(bearer(token)))
          .body as { publishState?: string }
      ).publishState;
    const createDraft = async (title: string) => {
      const res = await http()
        .post(`${DOCUMENTS}/article`)
        .set(bearer(editor))
        .send({ values: { title } });
      expect(res.status).toBe(201);
      return res.body as DocRecord;
    };

    it('follows create, publish, save, no-op save and unpublish', async () => {
      const doc = await createDraft('State walk');
      const id = doc.documentId;
      expect(await stateOf(id, 'draft')).toBe('draft');

      const publish = await http()
        .post(`${DOCUMENTS}/article/${id}/publish`)
        .set(bearer(editor))
        .send({ expectedVersion: doc.version });
      expect(publish.status).toBe(200);
      expect(await stateOf(id, 'draft')).toBe('published');
      expect(await stateOf(id, 'published')).toBe('published');

      const save = await http()
        .put(`${DOCUMENTS}/article/${id}`)
        .set(bearer(editor))
        .send({ version: doc.version, values: { title: 'State walk 2' } });
      expect(save.status).toBe(200);
      expect(await stateOf(id, 'draft')).toBe('modified');
      expect(await stateOf(id, 'published')).toBe('modified');

      const noOpSave = await http()
        .put(`${DOCUMENTS}/article/${id}`)
        .set(bearer(editor))
        .send({ version: (save.body as DocRecord).version, values: { title: 'State walk 2' } });
      expect(noOpSave.status).toBe(200);
      expect(await stateOf(id, 'draft')).toBe('modified');

      const unpublish = await http()
        .post(`${DOCUMENTS}/article/${id}/unpublish`)
        .set(bearer(editor));
      expect(unpublish.status).toBe(204);
      expect(await stateOf(id, 'draft')).toBe('draft');
    });

    it('is absent for anonymous reads, a published-only token and a type without drafts', async () => {
      const anonymous = await list('');
      expect(JSON.stringify(anonymous.body)).not.toContain('publishState');
      const readOnly = await apiToken([{ subject: 'article', action: 'read' }]);
      const tokenList = await list('', bearer(readOnly));
      expect(JSON.stringify(tokenList.body)).not.toContain('publishState');
      const note = await http().get(`${DOCUMENTS}/note`).set(bearer(editor));
      expect(note.status).toBe(200);
      expect(JSON.stringify(note.body)).not.toContain('publishState');
    });

    it('is present on both list statuses for a draft reader', async () => {
      const drafts = (await list('?status=draft', bearer(editor))).body as Page;
      expect(drafts.data.every((record) => 'publishState' in record)).toBe(true);
      const published = (await list('?status=published', bearer(editor))).body as Page;
      expect(published.data.every((record) => 'publishState' in record)).toBe(true);
    });

    it('is sortable and filterable on the draft list only', async () => {
      await createDraft('Order draft');
      const published = await createDraft('Order published');
      const modified = await createDraft('Order modified');
      for (const doc of [published, modified]) {
        const res = await http()
          .post(`${DOCUMENTS}/article/${doc.documentId}/publish`)
          .set(bearer(editor))
          .send({ expectedVersion: doc.version });
        expect(res.status).toBe(200);
      }
      const save = await http()
        .put(`${DOCUMENTS}/article/${modified.documentId}`)
        .set(bearer(editor))
        .send({ version: modified.version, values: { title: 'Order modified' } });
      expect(save.status).toBe(200);
      const inOrder = (res: request.Response) =>
        (res.body as Page).data.map((record) => record.values.title);
      const scope = '?status=draft&filter[title][contains]=Order%20';

      expect(inOrder(await list(`${scope}&sort=publishState`, bearer(editor)))).toEqual([
        'Order draft',
        'Order modified',
        'Order published',
      ]);
      expect(inOrder(await list(`${scope}&sort=-publishState`, bearer(editor)))).toEqual([
        'Order published',
        'Order modified',
        'Order draft',
      ]);
      expect(inOrder(await list(`${scope}&filter[publishState]=modified`, bearer(editor)))).toEqual(
        ['Order modified'],
      );
      expect(
        inOrder(
          await list(
            `${scope}&filter[publishState][in]=draft&filter[publishState][in]=published&sort=title`,
            bearer(editor),
          ),
        ),
      ).toEqual(['Order draft', 'Order published']);
    });

    it('is refused as a sort or filter on the published list, for anonymous and for a type without drafts', async () => {
      for (const query of [
        '?status=published&sort=publishState',
        '?status=published&filter[publishState]=draft',
        '?filter[publishState]=draft',
      ]) {
        const res = await list(query, bearer(editor));
        expect(res.status).toBe(400);
        expect(code(res)).toBe('FIELD_NOT_READABLE');
      }
      expect((await list('?sort=publishState')).status).toBe(400);
      const note = await http().get(`${DOCUMENTS}/note?sort=publishState`).set(bearer(editor));
      expect(note.status).toBe(400);
    });

    it('refuses a filter value that is not a state, or an operator that is not equality', async () => {
      for (const query of [
        '?status=draft&filter[publishState]=live',
        '?status=draft&filter[publishState]=1',
        '?status=draft&filter[publishState][gt]=draft',
        '?status=draft&filter[publishState]=%27%3B%20drop%20table%20article%3B--',
      ]) {
        expect((await list(query, bearer(editor))).status).toBe(400);
      }
    });

    it('runs the same statements for a list of 1 and of 20 rows', async () => {
      for (let index = 0; index < MANY_DOCUMENTS; index += 1) await createDraft(`Many ${index}`);
      const statementsOf = async (pageSize: number) => {
        const seen = jest.spyOn(Client.prototype, 'query');
        try {
          const res = await list(`?status=draft&pageSize=${pageSize}`, bearer(editor));
          expect((res.body as Page).data).toHaveLength(pageSize);
          return seen.mock.calls.filter(([text]) => String(text).includes('"article"')).length;
        } finally {
          seen.mockRestore();
        }
      };
      expect(await statementsOf(MANY_DOCUMENTS)).toBe(await statementsOf(1));
    });
  });

  describe('id (CE-19)', () => {
    const create = async (title: string) => {
      const res = await http()
        .post(`${DOCUMENTS}/article`)
        .set(bearer(editor))
        .send({ values: { title } });
      expect(res.status).toBe(201);
      return res.body as DocRecord;
    };
    const idOf = async (documentId: string, status: 'draft' | 'published') => {
      const res = await http()
        .get(`${DOCUMENTS}/article/${documentId}?status=${status}`)
        .set(bearer(editor));
      return (res.body as DocRecord).id;
    };
    const listedId = async (title: string, status: 'draft' | 'published') => {
      const res = await list(
        `?status=${status}&filter[title]=${encodeURIComponent(title)}`,
        bearer(editor),
      );
      return (res.body as Page).data[0]?.id;
    };

    it('is the draft row id, the same on both copies, in the list and the item read, across publish, unpublish and discard', async () => {
      const doc = await create('Id walk');
      const id = await idOf(doc.documentId, 'draft');
      expect(typeof id).toBe('number');
      expect(await listedId('Id walk', 'draft')).toBe(id);

      const publish = await http()
        .post(`${DOCUMENTS}/article/${doc.documentId}/publish`)
        .set(bearer(editor))
        .send({ expectedVersion: doc.version });
      expect(publish.status).toBe(200);
      expect(await idOf(doc.documentId, 'published')).toBe(id);
      expect(await listedId('Id walk', 'published')).toBe(id);
      expect(await idOf(doc.documentId, 'draft')).toBe(id);

      const save = await http()
        .put(`${DOCUMENTS}/article/${doc.documentId}`)
        .set(bearer(editor))
        .send({ version: doc.version, values: { title: 'Id walk' } });
      expect(save.status).toBe(200);
      const discard = await http()
        .post(`${DOCUMENTS}/article/${doc.documentId}/discard`)
        .set(bearer(editor))
        .send({ expectedVersion: (save.body as DocRecord).version });
      expect(discard.status).toBe(200);
      expect(await idOf(doc.documentId, 'draft')).toBe(id);
      expect(await idOf(doc.documentId, 'published')).toBe(id);

      const unpublish = await http()
        .post(`${DOCUMENTS}/article/${doc.documentId}/unpublish`)
        .set(bearer(editor));
      expect(unpublish.status).toBe(204);
      expect(await idOf(doc.documentId, 'draft')).toBe(id);
    });

    it('sorts and filters as an integer', async () => {
      const first = await create('Id sort one');
      const second = await create('Id sort two');
      const firstId = (await idOf(first.documentId, 'draft')) as number;
      const secondId = (await idOf(second.documentId, 'draft')) as number;
      const scope = '?status=draft&filter[title][contains]=Id%20sort%20';
      expect(titles(await list(`${scope}&sort=id`, bearer(editor)))).toEqual([
        'Id sort one',
        'Id sort two',
      ]);
      expect(titles(await list(`${scope}&sort=-id`, bearer(editor)))).toEqual([
        'Id sort two',
        'Id sort one',
      ]);
      expect(titles(await list(`${scope}&filter[id][gt]=${firstId}`, bearer(editor)))).toEqual([
        'Id sort two',
      ]);
      expect(titles(await list(`${scope}&filter[id]=${secondId}`, bearer(editor)))).toEqual([
        'Id sort two',
      ]);
      expect((await list(`${scope}&filter[id]=abc`, bearer(editor))).status).toBe(400);
      expect((await list(`${scope}&filter[id][contains]=1`, bearer(editor))).status).toBe(400);
    });

    it('is answered to an API token and refused to an anonymous caller', async () => {
      const token = await apiToken([{ subject: 'article', action: 'read' }]);
      const tokenList = (await list('', bearer(token))).body as Page;
      expect(tokenList.data.every((record) => typeof record.id === 'number')).toBe(true);

      const anonymous = await list('');
      expect(JSON.stringify(anonymous.body)).not.toContain('"id"');
      for (const query of ['?sort=id', '?filter[id]=1', '?filter[id][gt]=0']) {
        const res = await list(query);
        expect(res.status).toBe(400);
        expect(code(res)).toBe('FIELD_NOT_READABLE');
      }
    });

    it('is not written: a body with id is refused as an unknown key', async () => {
      const res = await http()
        .post(`${DOCUMENTS}/article`)
        .set(bearer(editor))
        .send({ id: 1, values: { title: 'Id write' } });
      expect(res.status).toBe(400);
    });
  });

  describe('link-only type (CM-13)', () => {
    const listLinkOnly = (query: string, headers: JsonObject) =>
      http()
        .get(`${DOCUMENTS}/${LINK_ONLY_SLUG}${query}`)
        .set(headers as Record<string, string>);
    const readById = (headers: JsonObject) =>
      http()
        .get(`${DOCUMENTS}/${LINK_ONLY_SLUG}/${ids.linkOnly}`)
        .set(headers as Record<string, string>);
    let guest: string;
    let readOnlyRole: string;
    let readOnlyToken: string;
    let writerToken: string;

    beforeAll(async () => {
      guest = await signedIn('guest');
      await customRole('read-only-cv', 22, [{ subject: LINK_ONLY_SLUG, action: 'read' }]);
      readOnlyRole = await signedIn('read-only-cv');
      readOnlyToken = await apiToken([{ subject: LINK_ONLY_SLUG, action: 'read' }]);
      writerToken = await apiToken([
        { subject: LINK_ONLY_SLUG, action: 'read' },
        { subject: LINK_ONLY_SLUG, action: 'update' },
      ]);
    });

    it.each(LINK_ONLY_LIST_QUERIES)(
      'refuses the list %j with 403 to anonymous, guest, a read-only role and a read-only token',
      async (query) => {
        const readers = [asAnonymous(), bearer(guest), bearer(readOnlyRole), bearer(readOnlyToken)];
        for (const headers of readers) {
          const res = await listLinkOnly(query, headers);
          expect(res.status).toBe(403);
          expect(code(res)).toBe('DOCUMENT_LIST_NOT_ALLOWED');
          expect(JSON.stringify(res.body)).not.toContain('Private');
        }
      },
    );

    it('lists for the owner, the editor and a token with a write scope', async () => {
      for (const headers of [bearer(owner), bearer(editor), bearer(writerToken)]) {
        const res = await listLinkOnly('', headers);
        expect(res.status).toBe(200);
        expect((res.body as Page).meta.total).toBe(1);
      }
    });

    it('reads one document by id as before for every actor', async () => {
      const readers = [
        asAnonymous(),
        bearer(guest),
        bearer(readOnlyRole),
        bearer(readOnlyToken),
        bearer(owner),
        bearer(editor),
        bearer(writerToken),
      ];
      for (const headers of readers) {
        const res = await readById(headers);
        expect(res.status).toBe(200);
        expect((res.body as DocRecord).values.title).toBe('Private');
      }
    });

    it('lists a type without linkOnly for read-only actors as before', async () => {
      expect((await list('', bearer(guest))).status).toBe(200);
      const articleToken = await apiToken([{ subject: 'article', action: 'read' }]);
      expect((await list('', bearer(articleToken))).status).toBe(200);
    });
  });

  describe('owner-only type (PS-10, Q-CVS5)', () => {
    const ownerOnlyPath = (documentId?: string) =>
      `${DOCUMENTS}/${OWNER_ONLY_SLUG}${documentId === undefined ? '' : `/${documentId}`}`;
    const get = (path: string, headers: JsonObject) =>
      http()
        .get(path)
        .set(headers as Record<string, string>);
    let refusedActors: JsonObject[];

    beforeAll(async () => {
      const wildcardToken = await apiToken([{ subject: '*', action: 'read' }]);
      refusedActors = [
        asAnonymous(),
        bearer(await signedIn('guest')),
        bearer(await signedIn('admin')),
        bearer(editor),
        bearer(wildcardToken),
      ];
    });

    it('refuses read by id with 403 FORBIDDEN, for a known and an unknown documentId alike', async () => {
      for (const documentId of [ids.ownerOnly, randomUUID()]) {
        for (const headers of refusedActors) {
          const res = await get(ownerOnlyPath(documentId), headers);
          expect(res.status).toBe(403);
          expect(code(res)).toBe('FORBIDDEN');
          expect(JSON.stringify(res.body)).not.toContain('Owner secret');
        }
      }
    });

    it('refuses the list without a count or an id', async () => {
      for (const headers of refusedActors) {
        const res = await get(ownerOnlyPath(), headers);
        expect(res.status).toBe(403);
        expect(JSON.stringify(res.body)).not.toContain(ids.ownerOnly);
        expect(res.body).not.toHaveProperty('meta');
      }
    });

    it('lets the owner read and list it, and a token naming the slug read it', async () => {
      expect((await get(ownerOnlyPath(ids.ownerOnly), bearer(owner))).status).toBe(200);
      const listed = await get(ownerOnlyPath(), bearer(owner));
      expect(listed.status).toBe(200);
      expect((listed.body as Page).meta.total).toBe(1);
      const named = await apiToken([{ subject: OWNER_ONLY_SLUG, action: 'read' }]);
      expect((await get(ownerOnlyPath(ids.ownerOnly), bearer(named))).status).toBe(200);
    });
  });

  describe('API tokens', () => {
    it('reads with a token scope; drafts need read and update', async () => {
      const readOnly = await apiToken([{ subject: 'article', action: 'read' }]);
      const res = await list('?sort=title', bearer(readOnly));
      expect(res.status).toBe(200);
      expect((res.body as Page).data[0]?.createdBy).toBe(CREATOR_ID);
      expect((await list('?status=draft', bearer(readOnly))).status).toBe(403);

      const withUpdate = await apiToken([
        { subject: 'article', action: 'read' },
        { subject: 'article', action: 'update' },
      ]);
      expect((await list('?status=draft', bearer(withUpdate))).status).toBe(200);
    });

    it('applies the token field scope and a scope without the type is 403', async () => {
      const narrow = await apiToken([
        { subject: 'article', action: 'read', readableFields: ['title'] },
      ]);
      const res = await list('?sort=title', bearer(narrow));
      expect((res.body as Page).data[0]?.values.body).toBe('***');
      expect(JSON.stringify(res.body)).not.toContain('RAW');
      expect((await list('?filter[priority]=1', bearer(narrow))).status).toBe(400);
      const other = await apiToken([{ subject: 'note', action: 'read' }]);
      expect((await list('', bearer(other))).status).toBe(403);
    });
  });

  describe('public role field profile', () => {
    it('masks what the public role cannot read, for anonymous reads', async () => {
      await setPermissions(publicRoleId, [
        { subject: 'article', action: 'read', readableFields: ['title'] },
      ]);
      try {
        const res = await list('?sort=title');
        const first = (res.body as Page).data[0];
        expect(first?.values.title).toBe('Alpha');
        expect(first?.values.body).toBe('***');
        expect(first?.values.releaseDate).toBeNull();
        expect(JSON.stringify(res.body)).not.toContain('RAW');
        const probe = await list('?filter[priority]=3');
        expect(probe.status).toBe(400);
        expect(code(probe)).toBe('FIELD_NOT_READABLE');
      } finally {
        await setPermissions(publicRoleId, [{ subject: '*', action: 'read' }]);
      }
    });
  });
});
