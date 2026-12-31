import { randomUUID } from 'node:crypto';

import type { NestExpressApplication } from '@nestjs/platform-express';
import type { Kysely } from 'kysely';
import { Client } from 'pg';
import request from 'supertest';

import { DomainError } from '../../src/common/errors/Domain.errors';
import {
  openPrisma,
  type PrismaHandle,
} from '../../src/infrastructure/database/PrismaClient.adapter';
import {
  ACCESS_ERROR_CODES,
  MASK_SENTINEL,
  MASKED_FIELDS_KEY,
} from '../../src/modules/access/domain/Access.constants';
import { reviewerActor } from '../../src/modules/access/domain/ActorContext.entity';
import { QueryGuard } from '../../src/modules/access/domain/field-access/QueryFieldAccess.rules';
import { recordReadAccess } from '../../src/modules/access/domain/field-access/RecordReadAccess.rules';
import { PolicyEvaluator } from '../../src/modules/access/domain/policy/PolicyEvaluator.rules';
import { SubjectCatalog } from '../../src/modules/access/domain/SubjectCatalog.rules';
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
import { REVIEWER_SEAT_RELEASE_DELAY_MS } from '../../src/modules/reviewer/domain/Reviewer.constants';
import {
  grant,
  OTHER_OWNER_ONLY_DEFINITIONS,
  seedRolePermissions,
  seedSystemRoles,
  systemRole,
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
const API = '/api/v1';
const PAGES = `${COLLECTION_DOCUMENTS}/review-page`;
const GRAPHQL = `${API}/graphql`;
const SLUG = 'review-page';
const RAW_MEDIA_ID = 987_654_321;
const RAW = {
  summary: 'RAW-summary-text',
  body: '<p>RAW-body-html</p>',
  secretNote: 'RAW-sensitive-note',
  hidden: 'RAW-info-hidden',
  url: 'RAW-link-url',
  token: 'RAW-link-token',
  ownerOnly: 'RAW-owner-only-title',
  draftTitle: 'RAW-draft-only-title',
};
const PUBLISHED_ID = randomUUID();
const DRAFT_ONLY_ID = randomUUID();
const OWNER_ONLY_ID = randomUUID();
const FIELD_NOT_READABLE = ACCESS_ERROR_CODES.FIELD_NOT_READABLE;

/** Every field kind the matrix needs: scalar kinds, media, one component, one repeatable component, one sensitive field. */
const REVIEW_PAGE_DEFINITION = {
  slug: SLUG,
  displayName: 'Review page',
  kind: 'collection',
  draftAndPublish: true,
  fields: [
    { name: 'title', type: 'string' },
    { name: 'summary', type: 'text' },
    { name: 'body', type: 'richtext' },
    { name: 'rank', type: 'integer' },
    { name: 'cover', type: 'media' },
    { name: 'secretNote', type: 'string', sensitive: true },
    {
      name: 'info',
      type: 'component',
      component: 'review_info',
      fields: [
        { name: 'label', type: 'string' },
        { name: 'hidden', type: 'string' },
      ],
    },
    {
      name: 'links',
      type: 'component',
      component: 'review_link',
      repeatable: true,
      fields: [
        { name: 'label', type: 'string' },
        { name: 'url', type: 'string' },
        { name: 'token', type: 'string', sensitive: true },
      ],
    },
  ],
} as const;

const verifier = {
  isConfigured: true,
  verify: (): Promise<HumanCheckOutcome> => Promise.resolve('passed'),
} satisfies TurnstileVerifier;

interface RestRecord {
  documentId: string;
  values: Record<string, unknown>;
  components: Record<string, { values: Record<string, unknown> }[] | null>;
  [MASKED_FIELDS_KEY]: string[];
}
interface RestPage {
  data: RestRecord[];
  meta: { total: number };
}
interface GqlBody {
  data?: Record<string, unknown> | null;
  errors?: { extensions: { code: string } }[];
}

let ipCounter = 0;
const nextIp = () => `10.78.${Math.floor(ipCounter / 250)}.${(ipCounter += 1) % 250}`;

describe('reviewer field locks over REST and GraphQL (RV-9; Postgres 17 via Testcontainers)', () => {
  let postgres: TestPostgres;
  let app: NestExpressApplication;
  let db: PrismaHandle;
  let content: Kysely<ContentDatabase>;
  let registry: ContentTypeRegistry;
  let owner: string;
  let reviewerRoleId: string;

  beforeAll(async () => {
    postgres = await startPostgres();
    const template = await createCoreTemplate(postgres.getConnectionUri());
    const databaseUrl = await template.fresh();
    db = openPrisma(databaseUrl);
    await seedSystemRoles(db.prisma);
    await seedRolePermissions(db.prisma);

    registry = ContentTypeRegistry.fromDefinitions([
      REVIEW_PAGE_DEFINITION,
      ...OTHER_OWNER_ONLY_DEFINITIONS,
    ]);
    const definitions = registry.slugs().map((slug) => registry.resolve(slug).definition);
    const client = new Client({ connectionString: databaseUrl });
    await client.connect();
    await client.query(planMigration(emptySnapshot(), definitions).statements.join('\n'));
    await client.end();

    content = createContentDb(databaseUrl);
    const repository = new KyselyContentRepository(registry);
    await inContentUnit(content, async (unit) => {
      await repository.insertTree(unit, SLUG, {
        documentId: PUBLISHED_ID,
        publishedAt: new Date(),
        values: {
          title: 'Published page',
          summary: RAW.summary,
          body: RAW.body,
          rank: 7,
          cover: RAW_MEDIA_ID,
          secretNote: RAW.secretNote,
        },
        components: {
          info: [{ values: { label: 'Info label', hidden: RAW.hidden } }],
          links: [
            { values: { label: 'First', url: RAW.url, token: RAW.token } },
            { values: { label: 'Second', url: RAW.url, token: RAW.token } },
          ],
        },
      });
      await repository.insertTree(unit, SLUG, {
        documentId: DRAFT_ONLY_ID,
        publishedAt: null,
        values: { title: RAW.draftTitle, rank: 1 },
        components: {},
      });
      await repository.insertTree(unit, 'cv-profile', {
        documentId: OWNER_ONLY_ID,
        publishedAt: new Date(),
        values: { title: RAW.ownerOnly },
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
    await db.prisma.account.create({
      data: {
        email: 'rvc8-owner@example.test',
        displayName: 'Owner',
        passwordHash: await hashPassword(PASSWORD),
        status: 'active',
        role: { connect: { slug: 'owner' } },
      },
    });
    const login = await http()
      .post(`${API}/auth/login`)
      .set('X-Forwarded-For', nextIp())
      .send({ email: 'rvc8-owner@example.test', password: PASSWORD });
    owner = (login.body as { accessToken: string }).accessToken;
    const enabled = await http()
      .put(`${API}/reviewer/settings`)
      .set(bearer(owner))
      .send({ enabled: true });
    if (enabled.status !== 200) throw new Error(`reviewer toggle failed: ${enabled.status}`);
    reviewerRoleId =
      (await db.prisma.role.findUniqueOrThrow({ where: { slug: 'reviewer' } })).documentId ?? '';
  });

  afterAll(async () => {
    await app?.close();
    await content?.destroy();
    await db?.close();
    await postgres?.stop();
  });

  const http = () => request(app.getHttpServer());
  const bearer = (token: string) => ({
    Authorization: `Bearer ${token}`,
    'X-Forwarded-For': nextIp(),
  });

  /** The reviewer role's `read` rows, set the way the role editor does (bumps the policy version). */
  async function setReviewerRows(
    rows: { subject: string; readableFields?: string[] | null }[],
  ): Promise<void> {
    const res = await http()
      .put(`${API}/roles/${reviewerRoleId}/permissions`)
      .set(bearer(owner))
      .send({
        permissions: rows.map((row) => ({
          subject: row.subject,
          action: 'read',
          readableFields: row.readableFields ?? null,
        })),
      });
    expect(res.status).toBe(200);
  }

  /** A fresh reviewer session after the rows changed. */
  async function reviewerToken(): Promise<string> {
    await db.prisma.reviewerSession.updateMany({
      data: { endedAt: new Date(Date.now() - REVIEWER_SEAT_RELEASE_DELAY_MS - 1_000) },
    });
    const res = await http()
      .post(`${API}/reviewer/sessions`)
      .set('X-Forwarded-For', nextIp())
      .send({ visitorRole: 'recruiter', note: '<p>rvc8</p>', turnstileToken: 'token' });
    expect(res.status).toBe(201);
    return (res.body as { accessToken: string }).accessToken;
  }

  const rest = (token: string, query: string, path = PAGES) =>
    http().get(`${path}${query}`).set(bearer(token));
  const gql = (token: string, query: string, variables: Record<string, unknown> = {}) =>
    http().post(GRAPHQL).set(bearer(token)).send({ query, variables });
  const gqlBody = (res: request.Response) => res.body as GqlBody;
  const errorCodeOf = (res: request.Response) => (res.body as { errorCode?: string }).errorCode;

  const GQL_RECORD = `documentId title summary body rank cover { id } secretNote
    info { label hidden } links { label url token } _maskedFields`;
  const GQL_LIST = `query($filter: ReviewPageFilter, $sort: [ReviewPageSort!], $status: DocumentStatus = PUBLISHED) {
    reviewPageList(filter: $filter, sort: $sort, status: $status) { data { ${GQL_RECORD} } meta { total } } }`;

  interface GqlRecord {
    title: string | null;
    summary: string | null;
    body: string | null;
    rank: number | null;
    cover: unknown;
    secretNote: string | null;
    info: { label: string | null; hidden: string | null } | null;
    links: { label: string | null; url: string | null; token: string | null }[] | null;
    [MASKED_FIELDS_KEY]: string[];
  }
  const gqlRecords = (res: request.Response): GqlRecord[] =>
    (gqlBody(res).data?.reviewPageList as { data: GqlRecord[] } | null)?.data ?? [];

  const expectNoRaw = (body: unknown, ...raw: string[]) => {
    const text = JSON.stringify(body);
    for (const value of raw) expect(text).not.toContain(value);
  };
  const LOCKED_RAW = [RAW.summary, RAW.body, RAW.secretNote, RAW.hidden, RAW.url, RAW.token];

  describe('a row with a field list', () => {
    const ALLOWED = ['title', 'rank', 'info.label', 'links.label'];
    let token: string;

    beforeAll(async () => {
      await setReviewerRows([{ subject: SLUG, readableFields: ALLOWED }]);
      token = await reviewerToken();
    });

    it('REST list: listed fields shown, the others masked, _maskedFields in definition order', async () => {
      const res = await rest(token, '');
      expect(res.status).toBe(200);
      const page = res.body as RestPage;
      expect(page.meta.total).toBe(1);
      const [record] = page.data;
      expect(record?.values).toMatchObject({
        title: 'Published page',
        rank: 7,
        summary: MASK_SENTINEL,
        body: MASK_SENTINEL,
        cover: null,
        secretNote: MASK_SENTINEL,
      });
      expect(record).not.toHaveProperty('components');
      expect(record?.[MASKED_FIELDS_KEY]).toEqual(['summary', 'body', 'cover', 'secretNote']);

      // Components are read by the detail route; the same locks hold there.
      const detail = (await rest(token, '', `${PAGES}/${PUBLISHED_ID}`)).body as RestRecord;
      expect(detail.components.info?.[0]?.values).toMatchObject({
        label: 'Info label',
        hidden: MASK_SENTINEL,
      });
      expect(detail.components.links?.map((link) => link.values.label)).toEqual([
        'First',
        'Second',
      ]);
      expect(detail[MASKED_FIELDS_KEY]).toEqual([
        'summary',
        'body',
        'cover',
        'secretNote',
        'info.hidden',
        'links.url',
        'links.token',
      ]);
      expectNoRaw(res.body, ...LOCKED_RAW, String(RAW_MEDIA_ID));
    });

    it('REST detail masks the same fields', async () => {
      const res = await rest(token, '', `${PAGES}/${PUBLISHED_ID}`);
      expect(res.status).toBe(200);
      expect((res.body as RestRecord)[MASKED_FIELDS_KEY]).toEqual([
        'summary',
        'body',
        'cover',
        'secretNote',
        'info.hidden',
        'links.url',
        'links.token',
      ]);
      expectNoRaw(res.body, ...LOCKED_RAW, String(RAW_MEDIA_ID));
    });

    it('GraphQL shows and masks the same fields', async () => {
      const res = await gql(token, GQL_LIST);
      expect(res.status).toBe(200);
      expect(gqlBody(res).errors).toBeUndefined();
      const [record] = gqlRecords(res);
      expect(record).toMatchObject({
        title: 'Published page',
        rank: 7,
        summary: MASK_SENTINEL,
        body: MASK_SENTINEL,
        cover: null,
        secretNote: MASK_SENTINEL,
      });
      expect(record?.info).toEqual({ label: 'Info label', hidden: MASK_SENTINEL });
      expect(record?.links?.map((link) => link.label)).toEqual(['First', 'Second']);
      expect(record?.[MASKED_FIELDS_KEY]).toEqual([
        'summary',
        'body',
        'cover',
        'secretNote',
        'info.hidden',
        'links.url',
        'links.token',
      ]);
      expectNoRaw(res.body, ...LOCKED_RAW, String(RAW_MEDIA_ID));
    });

    it.each([
      ['filter on a locked text field', '?filter[summary]=RAW-summary-text'],
      ['filter contains on a locked richtext field', '?filter[body][contains]=RAW'],
      ['filter on the sensitive field', `?filter[secretNote]=${RAW.secretNote}`],
      ['sort on a locked text field', '?sort=summary'],
      ['descending sort on the sensitive field', '?sort=-secretNote'],
      ['a locked field after a readable one', '?filter[title]=Published%20page&sort=title,summary'],
    ])('REST: %s is 400 FIELD_NOT_READABLE', async (_name, query) => {
      const res = await rest(token, query);
      expect(res.status).toBe(400);
      expect(errorCodeOf(res)).toBe(FIELD_NOT_READABLE);
      expectNoRaw(res.body, ...LOCKED_RAW);
    });

    it('REST: filter and sort on listed fields still work', async () => {
      expect((await rest(token, '?filter[rank]=7&sort=title')).status).toBe(200);
      expect(((await rest(token, '?filter[rank]=8')).body as RestPage).meta.total).toBe(0);
    });

    it.each([
      ['filter', { filter: { summary: { eq: RAW.summary } } }],
      ['sort', { sort: [{ field: 'summary' }] }],
      ['sort on the sensitive field', { sort: [{ field: 'secretNote' }] }],
    ])('GraphQL: %s on a locked field is FIELD_NOT_READABLE with data null', async (_n, vars) => {
      const res = await gql(token, GQL_LIST, vars);
      expect(res.status).toBe(200);
      expect(gqlBody(res).data).toEqual({ reviewPageList: null });
      expect(gqlBody(res).errors?.[0]?.extensions.code).toBe(FIELD_NOT_READABLE);
      expectNoRaw(res.body, ...LOCKED_RAW);
    });
  });

  describe('a wildcard row', () => {
    let token: string;

    beforeAll(async () => {
      await setReviewerRows([{ subject: '*' }]);
      token = await reviewerToken();
    });

    it('never covers a sensitive field, at the root or inside a component', async () => {
      const res = await rest(token, '');
      expect(res.status).toBe(200);
      const [record] = (res.body as RestPage).data;
      expect(record?.values).toMatchObject({
        title: 'Published page',
        summary: RAW.summary,
        rank: 7,
        secretNote: MASK_SENTINEL,
      });
      expect(record).not.toHaveProperty('components');
      expect(record?.[MASKED_FIELDS_KEY]).toEqual(['secretNote']);
      expectNoRaw(res.body, RAW.secretNote, RAW.token);

      const detail = (await rest(token, '', `${PAGES}/${PUBLISHED_ID}`)).body as RestRecord;
      expect(detail.components.links?.map((link) => link.values)).toEqual([
        { label: 'First', url: RAW.url, token: MASK_SENTINEL },
        { label: 'Second', url: RAW.url, token: MASK_SENTINEL },
      ]);
      expect(detail[MASKED_FIELDS_KEY]).toEqual(['secretNote', 'links.token']);
      expectNoRaw(detail, RAW.secretNote, RAW.token);
    });

    it('does the same in GraphQL', async () => {
      const res = await gql(token, GQL_LIST);
      const [record] = gqlRecords(res);
      expect(record?.secretNote).toBe(MASK_SENTINEL);
      expect(record?.links?.map((link) => link.token)).toEqual([MASK_SENTINEL, MASK_SENTINEL]);
      expect(record?.[MASKED_FIELDS_KEY]).toEqual(['secretNote', 'links.token']);
      expectNoRaw(res.body, RAW.secretNote, RAW.token);
    });

    it('refuses filter and sort on the sensitive field over REST and GraphQL', async () => {
      for (const query of [`?filter[secretNote]=${RAW.secretNote}`, '?sort=secretNote']) {
        const res = await rest(token, query);
        expect(res.status).toBe(400);
        expect(errorCodeOf(res)).toBe(FIELD_NOT_READABLE);
      }
      const viaGraphql = await gql(token, GQL_LIST, { sort: [{ field: 'secretNote' }] });
      expect(gqlBody(viaGraphql).errors?.[0]?.extensions.code).toBe(FIELD_NOT_READABLE);
      expect((await rest(token, '?sort=summary')).status).toBe(200);
    });
  });

  describe('a row naming a component that holds a sensitive child (SPEC D2)', () => {
    const linksOf = async (token: string) =>
      ((await rest(token, '', `${PAGES}/${PUBLISHED_ID}`)).body as RestRecord).components.links;

    it('unmasks the sensitive child when the row names the component', async () => {
      await setReviewerRows([{ subject: SLUG, readableFields: ['title', 'links'] }]);
      const token = await reviewerToken();
      const detail = (await rest(token, '', `${PAGES}/${PUBLISHED_ID}`)).body as RestRecord;
      expect(detail.components.links?.map((link) => link.values)).toEqual([
        { label: 'First', url: RAW.url, token: RAW.token },
        { label: 'Second', url: RAW.url, token: RAW.token },
      ]);
      expect(detail[MASKED_FIELDS_KEY]).not.toContain('links.token');
      expect(detail.values.secretNote).toBe(MASK_SENTINEL);
    });

    it('keeps the sensitive child masked when the row names only its siblings', async () => {
      await setReviewerRows([
        { subject: SLUG, readableFields: ['title', 'links.label', 'links.url'] },
      ]);
      const token = await reviewerToken();
      const links = await linksOf(token);
      expect(links?.map((link) => link.values)).toEqual([
        { label: 'First', url: RAW.url, token: MASK_SENTINEL },
        { label: 'Second', url: RAW.url, token: MASK_SENTINEL },
      ]);
      expectNoRaw(links, RAW.token);
    });
  });

  describe('no row for the type', () => {
    it('answers 404 on REST, an error on GraphQL and leaks nothing', async () => {
      await setReviewerRows([]);
      const token = await reviewerToken();
      const res = await rest(token, '');
      expect(res.status).toBe(404);
      const viaGraphql = await gql(token, GQL_LIST);
      expect(gqlBody(viaGraphql).errors).toBeDefined();
      expectNoRaw([res.body, viaGraphql.body], 'Published page', ...LOCKED_RAW);
    });
  });

  describe('owner-only types and drafts', () => {
    let token: string;

    beforeAll(async () => {
      await setReviewerRows([{ subject: '*' }]);
      token = await reviewerToken();
    });

    it('owner-only types stay closed under the wildcard row', async () => {
      const ownerOnly = `${COLLECTION_DOCUMENTS}/cv-profile`;
      for (const url of [ownerOnly, `${ownerOnly}/${OWNER_ONLY_ID}`]) {
        const res = await http().get(url).set(bearer(token));
        expect(res.status).toBe(404);
        expectNoRaw(res.body, RAW.ownerOnly);
      }
      const viaGraphql = await gql(token, '{ cvProfileList { data { title } } }');
      expect(gqlBody(viaGraphql).errors).toBeDefined();
      expectNoRaw(viaGraphql.body, RAW.ownerOnly);
    });

    it('never answers a draft: status=draft is 400 and the draft-only page is not listed', async () => {
      for (const url of [`${PAGES}?status=draft`, `${PAGES}/${DRAFT_ONLY_ID}?status=draft`]) {
        const res = await http().get(url).set(bearer(token));
        expect(res.status).toBe(400);
        expectNoRaw(res.body, RAW.draftTitle);
      }
      const list = await rest(token, '');
      expect((list.body as RestPage).data.map((record) => record.documentId)).toEqual([
        PUBLISHED_ID,
      ]);
      expect((await rest(token, '', `${PAGES}/${DRAFT_ONLY_ID}`)).status).toBe(404);
      const viaGraphql = await gql(token, GQL_LIST, { status: 'DRAFT' });
      expect(gqlBody(viaGraphql).errors).toBeDefined();
      expect(gqlBody(viaGraphql).data?.reviewPageList ?? null).toBeNull();
      expectNoRaw(viaGraphql.body, RAW.draftTitle);
    });
  });

  describe('component and search paths (query guard on the reviewer policy)', () => {
    function errorCodeOfGuard(call: () => void): string | undefined {
      try {
        call();
      } catch (error) {
        if (error instanceof DomainError) return error.errorCode;
        throw error;
      }
      return undefined;
    }
    const catalog = (): SubjectCatalog => new SubjectCatalog(registry);

    function guardOf(readableFields: string[] | null) {
      const policy = systemRole('reviewer', [
        readableFields === null ? grant('*', 'read') : grant(SLUG, 'read', { readableFields }),
      ]);
      const actor = reviewerActor(1, 1, policy);
      const access = new PolicyEvaluator(catalog()).fieldsFor(actor, SLUG);
      return {
        assert: (use: Parameters<QueryGuard['assert']>[0]) =>
          new QueryGuard(registry.resolve(SLUG)).assert(
            use,
            recordReadAccess(actor, access.readable),
          ),
      };
    }

    it.each([
      ['a locked component child', { filter: ['info.hidden'] }],
      ['a locked repeatable component child', { sort: ['links.url'] }],
      ['a search on a locked field', { search: ['summary'] }],
      ['a search on a locked component child', { search: ['links.url'] }],
      ['the sensitive repeatable child', { filter: ['links.token'] }],
    ])('refuses %s', (_name, use) => {
      const guard = guardOf(['title', 'info.label', 'links.label']);
      expect(errorCodeOfGuard(() => guard.assert(use))).toBe(FIELD_NOT_READABLE);
    });

    it('allows the listed component children and a search on a listed field', () => {
      const guard = guardOf(['title', 'info.label', 'links.label']);
      expect(() =>
        guard.assert({ filter: ['info.label'], sort: ['links.label'], search: ['title'] }),
      ).not.toThrow();
    });

    it('refuses the sensitive paths under a wildcard-only grant', () => {
      const guard = guardOf(null);
      for (const path of ['secretNote', 'links.token']) {
        expect(errorCodeOfGuard(() => guard.assert({ search: [path] }))).toBe(FIELD_NOT_READABLE);
      }
    });
  });
});
