import type { NestExpressApplication } from '@nestjs/platform-express';
import { Client } from 'pg';
import request from 'supertest';

import {
  openPrisma,
  type PrismaHandle,
} from '../../src/infrastructure/database/PrismaClient.adapter';
import { BACKUP_STORAGE, type BackupStorage } from '../../src/modules/backups';
import { ContentRegistry } from '../../src/modules/content-engine/application/ContentRegistry.service';
import { ContentTypeRegistry } from '../../src/modules/content-engine/domain/ContentTypeRegistry.entity';
import {
  emptySnapshot,
  planMigration,
} from '../../src/modules/content-engine/domain/SqlGenerator.rules';
import { TURNSTILE_VERIFIER, type TurnstileVerifier } from '../../src/modules/human-check';
import { hashPassword } from '../../src/modules/identity/application/account/Password.service';
import { REVIEWER_SEAT_RELEASE_DELAY_MS } from '../../src/modules/reviewer/domain/Reviewer.constants';
import { seedRolePermissions, seedSystemRoles } from '../fixtures/Access.fixture';
import { createCoreTemplate } from '../fixtures/CoreDb.fixture';
import { COLLECTION_DOCUMENTS, SINGLE_DOCUMENTS } from '../fixtures/DocumentRoutes.fixture';
import {
  dbEnvOf,
  devEnv,
  TEST_ADMIN_ORIGIN,
  TEST_BACKUP_BUCKET,
  TEST_BACKUP_ENDPOINT,
  TEST_BACKUP_ENV,
  TEST_JWT_KID,
  TEST_SECRET_32_BYTES,
  TEST_WEB_ORIGIN,
} from '../fixtures/Env.fixture';
import { seedMediaFile } from '../fixtures/Media.fixture';
import { startPostgres, type TestPostgres } from '../fixtures/Postgres.fixture';
import {
  authenticatedRoutes,
  OPENED_REVIEWER_ROUTES,
  routeUrl,
  type WalkedRoute,
} from '../fixtures/ReviewerRoutes.fixture';
import { createTestApp } from '../fixtures/TestApp.fixture';

const PASSWORD = 'correct horse battery staple';
const API = '/api/v1';
const GALLERY_SLUG = 'gallery';
const DOCUMENTS_PREFIX = 'documents/';
const GRAPHQL_TEMPLATE = 'graphql';
const MEDIA_TEMPLATE = 'media';
const GRAPHQL_QUERY = `{ galleryList { data { documentId version body cover { id url } }
  meta { total } } }`;
const GRAPHQL_MEDIA_QUERY = `{ galleryList { data { documentId cover { id fileName mimeType url
  thumbnailUrl provider alt size width height sha256 createdAt updatedAt } } } }`;
const PLACEHOLDER_URL = '/api/v1/media-placeholders/image.svg';
const THUMBNAIL_URL = 'https://thumbs.fake-media.invalid/seeded_thumb.png';
const DATA_ATTRIBUTE = /\sdata-[a-z-]+(?==)/g;
const BACKUP_FILE_NAME = 'abyss-20261027T020000Z.dump.age';
const BACKUP_KEY = `postgres/daily/${BACKUP_FILE_NAME}`;
const STORED_MEDIA_FILE_NAME = 'seeded_0a1b2c3d.png';
const STACK_OWNER_LOGIN_EMAIL = 'rvc12-owner@example.test';
const OTHER_EMAIL = 'rvc12-other@example.test';
const PLANTED_ALT = `contact ${OTHER_EMAIL}`;
const EMAIL_PATTERN = /[^\s"'<>@]+@[^\s"'<>@]+\.[a-z]{2,}/i;
/** Words that name a secret or an address when a key is split into words (`passwordHash` -> `password`, `hash`). */
const FORBIDDEN_KEY_WORDS = new Set(['hash', 'token', 'secret', 'key', 'ip']);
const ID_KEY_PATTERN = /^(id|uuid|[a-z]\w*Id)$/;
/** Where an id key is allowed: content documents carry `documentId`, media items and their references `id`. */
const ALLOWED_ID_KEYS_BY_TEMPLATE_PREFIX: readonly [string, ReadonlySet<string>][] = [
  [DOCUMENTS_PREFIX, new Set(['id', 'documentId'])],
  [GRAPHQL_TEMPLATE, new Set(['id', 'documentId'])],
  [MEDIA_TEMPLATE, new Set(['id'])],
];

const GALLERY_DEFINITION = {
  slug: GALLERY_SLUG,
  displayName: 'Gallery',
  kind: 'collection',
  draftAndPublish: true,
  fields: [
    { name: 'cover', type: 'media' },
    { name: 'body', type: 'richtext' },
  ],
} as const;

const SINGLE_SLUG = 'gallery-single';
const SINGLE_DEFINITION = {
  slug: SINGLE_SLUG,
  displayName: 'Gallery single',
  kind: 'single',
  draftAndPublish: true,
  fields: [{ name: 'body', type: 'richtext' }],
} as const;

const fakeStorage: BackupStorage = {
  list: (prefix) =>
    Promise.resolve([{ key: BACKUP_KEY, sizeBytes: 2048 }].filter((o) => o.key.startsWith(prefix))),
  find: () => Promise.resolve(null),
  createDownloadUrl: () => Promise.resolve(`${TEST_BACKUP_ENDPOINT}/signed`),
};

const verifier = {
  isConfigured: true,
  verify: () => Promise.resolve('passed' as const),
} satisfies TurnstileVerifier;

function keyWords(key: string): string[] {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((word) => word !== '');
}

/** Every `path: reason` where a key or a string value is internal data (RV-10). */
function internalDataIn(
  value: unknown,
  allowedIdKeys: ReadonlySet<string>,
  forbiddenStrings: readonly string[],
  path = '$',
): string[] {
  if (typeof value === 'string') {
    const hit = forbiddenStrings.find((forbidden) => value.includes(forbidden));
    if (hit !== undefined) return [`${path}: contains ${hit}`];
    return EMAIL_PATTERN.test(value) ? [`${path}: e-mail address`] : [];
  }
  if (Array.isArray(value)) {
    return value.flatMap((item, index) =>
      internalDataIn(item, allowedIdKeys, forbiddenStrings, `${path}[${index}]`),
    );
  }
  if (value === null || typeof value !== 'object') return [];
  return Object.entries(value).flatMap(([key, child]) => {
    const found: string[] = [];
    if (ID_KEY_PATTERN.test(key) && !allowedIdKeys.has(key)) found.push(`${path}.${key}: id key`);
    if (keyWords(key).some((word) => FORBIDDEN_KEY_WORDS.has(word))) {
      found.push(`${path}.${key}: secret-like key`);
    }
    return [...found, ...internalDataIn(child, allowedIdKeys, forbiddenStrings, `${path}.${key}`)];
  });
}

/** Whether a route answered at least one row (a list with data, a graphql list with data, or a non-empty object). */
function hasRows(body: unknown): boolean {
  if (body === null || typeof body !== 'object') return false;
  const record = body as Record<string, unknown>;
  const gallery = (record['data'] as { galleryList?: { data?: unknown[] } } | undefined)
    ?.galleryList;
  if (gallery !== undefined) return (gallery.data?.length ?? 0) > 0;
  if (Array.isArray(record['data'])) return record['data'].length > 0;
  return Object.keys(record).length > 0;
}

describe('reviewer responses carry no internal data (RV-10, RV-12; Postgres 17 via Testcontainers)', () => {
  let postgres: TestPostgres;
  let app: NestExpressApplication;
  let db: PrismaHandle;
  let owner: string;
  let documentId: string;
  let ipCounter = 0;
  let forbiddenStrings: string[] = [];
  let mediaUrl = '';

  const http = () => request(app.getHttpServer());
  const from = () => {
    ipCounter += 1;
    return { 'X-Forwarded-For': `10.88.0.${ipCounter}` };
  };
  const as = (token: string) => ({ Authorization: `Bearer ${token}`, ...from() });

  async function reviewerToken(): Promise<string> {
    await db.prisma.reviewerSession.updateMany({
      data: { endedAt: new Date(Date.now() - REVIEWER_SEAT_RELEASE_DELAY_MS - 1_000) },
    });
    const res = await http()
      .post(`${API}/reviewer/sessions`)
      .set(from())
      .send({ visitorRole: 'recruiter', note: '<p>rvc12</p>', turnstileToken: 'token' });
    expect(res.status).toBe(201);
    return (res.body as { accessToken: string }).accessToken;
  }

  const urlOf = (route: WalkedRoute) =>
    routeUrl(route, (param) => {
      if (param !== 'slug') return documentId;
      return route.template.startsWith('documents/single') ? SINGLE_SLUG : GALLERY_SLUG;
    });

  const allowedIdKeysOf = (route: WalkedRoute): ReadonlySet<string> =>
    ALLOWED_ID_KEYS_BY_TEMPLATE_PREFIX.find(([prefix]) => route.template.startsWith(prefix))?.[1] ??
    new Set();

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
          create: ['*', 'media', 'roles', 'accounts', 'backups', 'activity_stats'].map(
            (subject) => ({
              subject,
              action: 'read' as const,
            }),
          ),
        },
      },
    });
    const registry = ContentTypeRegistry.fromDefinitions([GALLERY_DEFINITION, SINGLE_DEFINITION]);
    const client = new Client({ connectionString: databaseUrl });
    await client.connect();
    await client.query(
      planMigration(
        emptySnapshot(),
        [GALLERY_SLUG, SINGLE_SLUG].map((slug) => registry.resolve(slug).definition),
      ).statements.join('\n'),
    );
    await client.end();
    app = await createTestApp(
      devEnv({
        ...dbEnvOf(databaseUrl),
        ...TEST_BACKUP_ENV,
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
        { token: BACKUP_STORAGE, value: fakeStorage },
      ],
    );
    for (const [email, slug] of [
      [STACK_OWNER_LOGIN_EMAIL, 'owner'],
      [OTHER_EMAIL, 'editor'],
    ] as const) {
      await db.prisma.account.create({
        data: {
          email,
          displayName: slug === 'owner' ? 'Owner' : 'Other',
          passwordHash: await hashPassword(PASSWORD),
          status: 'active',
          role: { connect: { slug } },
        },
      });
    }
    const login = await http()
      .post(`${API}/auth/login`)
      .set(from())
      .send({ email: STACK_OWNER_LOGIN_EMAIL, password: PASSWORD });
    owner = (login.body as { accessToken: string }).accessToken;
    const enabled = await http()
      .put(`${API}/reviewer/settings`)
      .set(as(owner))
      .send({ enabled: true });
    if (enabled.status !== 200) throw new Error(`reviewer toggle failed: ${enabled.status}`);

    const mediaId = await seedMediaFile(db.prisma);
    const media = await db.prisma.fileLibrary.update({
      where: { documentId: mediaId },
      data: { fileName: STORED_MEDIA_FILE_NAME, thumbnailUrl: THUMBNAIL_URL },
    });
    await db.prisma.account.updateMany({
      where: { email: { in: [STACK_OWNER_LOGIN_EMAIL, OTHER_EMAIL] } },
      data: { avatarMediaId: media.id },
    });
    const created = await http()
      .post(`${COLLECTION_DOCUMENTS}/${GALLERY_SLUG}`)
      .set(as(owner))
      .send({
        values: {
          cover: mediaId,
          body: `<p>x</p><img src="${media.url}" data-media-id="${mediaId}" />`,
        },
      });
    if (created.status !== 201) throw new Error(`document create failed: ${created.status}`);
    const document = created.body as { documentId: string; version: number };
    documentId = document.documentId;
    const published = await http()
      .post(`${COLLECTION_DOCUMENTS}/${GALLERY_SLUG}/${documentId}/publish`)
      .set(as(owner))
      .send({ expectedVersion: document.version });
    if (published.status !== 200) throw new Error(`document publish failed: ${published.status}`);
    const single = await http()
      .post(`${SINGLE_DOCUMENTS}/${SINGLE_SLUG}`)
      .set(as(owner))
      .send({ values: { body: '<p>single</p>' } });
    if (single.status !== 201) throw new Error(`single create failed: ${single.status}`);
    const singleDocument = single.body as { documentId: string; version: number };
    const singlePublished = await http()
      .post(`${SINGLE_DOCUMENTS}/${SINGLE_SLUG}/publish`)
      .set(as(owner))
      .send({ expectedVersion: singleDocument.version });
    if (singlePublished.status !== 200) throw new Error('single publish failed');
    mediaUrl = media.url;
    forbiddenStrings = [
      new URL(media.url).host,
      THUMBNAIL_URL,
      new URL(THUMBNAIL_URL).host,
      media.fileName,
      media.storageKey,
      TEST_BACKUP_ENDPOINT,
      new URL(TEST_BACKUP_ENDPOINT).host,
      TEST_BACKUP_BUCKET,
      BACKUP_FILE_NAME,
      BACKUP_KEY,
    ];
  });

  afterAll(async () => {
    await app?.close();
    await db?.close();
    await postgres?.stop();
  });

  async function walkOpenedRoutes(token: string) {
    const opened = authenticatedRoutes(app).filter((route) => route.isOpened);
    const leaks: string[] = [];
    const bodies: string[] = [];
    for (const route of opened) {
      const isGraphql = route.template === GRAPHQL_TEMPLATE;
      const call = http()[route.method as 'get' | 'post'](urlOf(route)).set(as(token));
      const res = await (isGraphql ? call.send({ query: GRAPHQL_QUERY }) : call);
      if (res.status !== 200) leaks.push(`${route.label}: status ${res.status}`);
      else if (!hasRows(res.body)) leaks.push(`${route.label}: no row`);
      bodies.push(`${route.label} ${JSON.stringify(res.body)}`);
      for (const found of internalDataIn(res.body, allowedIdKeysOf(route), forbiddenStrings)) {
        leaks.push(`${route.label} ${found}`);
      }
    }
    return { opened, leaks, bodies };
  }

  it('finds exactly the listed opened routes by discovery', () => {
    const opened = authenticatedRoutes(app)
      .filter((route) => route.isOpened)
      .map((route) => route.label)
      .sort();
    expect(opened).toEqual([...OPENED_REVIEWER_ROUTES].sort());
  });

  it('answers every @ReviewerReadable() route with a row and no id, e-mail, secret-like key or storage name', async () => {
    const { leaks, bodies } = await walkOpenedRoutes(await reviewerToken());
    expect(leaks).toEqual([]);
    // The walk must have seen the seeded rows, or it proves nothing.
    const seen = bodies.join('\n');
    expect(seen).toContain('/media-placeholders/');
    expect(seen).toContain('Other');
    expect(seen).toContain('"kind"');
  });

  it('fails the walk on an e-mail planted in a stored row that an opened route answers', async () => {
    const original = await db.prisma.fileLibrary.findFirstOrThrow({
      where: { fileName: STORED_MEDIA_FILE_NAME },
    });
    await db.prisma.fileLibrary.update({ where: { id: original.id }, data: { alt: PLANTED_ALT } });
    try {
      const { leaks } = await walkOpenedRoutes(await reviewerToken());
      expect(leaks.some((leak) => leak.includes('/documents/') && leak.includes('e-mail'))).toBe(
        true,
      );
    } finally {
      await db.prisma.fileLibrary.update({
        where: { id: original.id },
        data: { alt: original.alt },
      });
    }
  });

  it('counts a route that answers no row as a failure', () => {
    expect(hasRows({ data: [] })).toBe(false);
    expect(hasRows({ data: { galleryList: { data: [] } } })).toBe(false);
    expect(hasRows({})).toBe(false);
    expect(hasRows({ data: [{ name: 'x' }] })).toBe(true);
    expect(hasRows({ displayName: 'x' })).toBe(true);
  });

  it('gives a reviewer the placeholder in every GraphQL media field and others the stored URLs', async () => {
    const token = await reviewerToken();
    const asReviewer = await http()
      .post(`${API}/graphql`)
      .set(as(token))
      .send({ query: GRAPHQL_MEDIA_QUERY });
    expect(asReviewer.status).toBe(200);
    const reviewerJson = JSON.stringify(asReviewer.body);
    const { cover } = (
      asReviewer.body as { data: { galleryList: { data: { cover: Record<string, unknown> }[] } } }
    ).data.galleryList.data[0]!;
    expect(cover).toMatchObject({ url: PLACEHOLDER_URL, thumbnailUrl: PLACEHOLDER_URL });
    expect(cover['provider'] ?? null).toBeNull();
    expect(cover['sha256'] ?? null).toBeNull();
    for (const forbidden of forbiddenStrings) expect(reviewerJson).not.toContain(forbidden);

    const asOwner = await http()
      .post(`${API}/graphql`)
      .set(as(owner))
      .send({ query: GRAPHQL_MEDIA_QUERY });
    const ownerCover = (
      asOwner.body as { data: { galleryList: { data: { cover: Record<string, unknown> }[] } } }
    ).data.galleryList.data[0]!.cover;
    expect(ownerCover['url']).toBe(mediaUrl);
    expect(ownerCover['thumbnailUrl']).toBe(THUMBNAIL_URL);
  });

  it('shows a reviewer no avatar, from /auth/me or /accounts, while the owner gets the stored URLs', async () => {
    const token = await reviewerToken();
    const me = await http().get(`${API}/auth/me`).set(as(token));
    const accounts = await http().get(`${API}/accounts`).set(as(token));
    expect(me.body).not.toHaveProperty('avatar');
    const rows = (accounts.body as { data: Record<string, unknown>[] }).data;
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) expect(row).not.toHaveProperty('avatar');
    for (const body of [me.body, accounts.body]) {
      const json = JSON.stringify(body);
      for (const forbidden of forbiddenStrings) expect(json).not.toContain(forbidden);
    }
    const ownerMe = await http().get(`${API}/auth/me`).set(as(owner));
    expect((ownerMe.body as { avatar: { thumbnailUrl: string } }).avatar.thumbnailUrl).toBe(
      THUMBNAIL_URL,
    );
  });

  it('leaves no storage URL in richtext data attributes, error bodies or a Location header for a reviewer', async () => {
    const token = await reviewerToken();
    const doc = await http()
      .get(`${COLLECTION_DOCUMENTS}/${GALLERY_SLUG}/${documentId}`)
      .set(as(token));
    const body = String((doc.body as { values: { body: string } }).values.body);
    expect([...new Set(body.match(DATA_ATTRIBUTE) ?? [])].map((name) => name.trim())).toEqual([
      'data-media-id',
    ]);
    const probes: (() => request.Test)[] = [
      () =>
        http().get(`${COLLECTION_DOCUMENTS}/${GALLERY_SLUG}/00000000-0000-4000-8000-000000000000`),
      () => http().get(`${COLLECTION_DOCUMENTS}/missing-type`),
      () => http().get(`${API}/media-placeholders/unknown.svg`),
      () => http().get(`${API}/media-files/other.png`),
      () => http().get(`${API}/media/${documentId}`),
      () => http().post(`${API}/media`).send({}),
      () =>
        http()
          .post(`${API}/graphql`)
          .send({ query: '{ galleryList { data { cover { nope } } } }' }),
    ];
    for (const probe of probes) {
      const res = await probe().set(as(token));
      const responseBody: unknown = res.body;
      const headers: unknown = res.headers;
      const wire = JSON.stringify({ body: responseBody, headers });
      for (const forbidden of forbiddenStrings) expect(wire).not.toContain(forbidden);
      expect(String(res.headers['location'] ?? '')).not.toMatch(
        /https?:\/\/|media-files|cloudinary|amazonaws/i,
      );
    }
  });

  it('would catch a leak: the scan flags an id key, an e-mail, a secret-like key and a storage name', () => {
    const found = internalDataIn(
      { accountId: 1, mail: OTHER_EMAIL, passwordHash: 'x', note: BACKUP_FILE_NAME },
      new Set(['id']),
      [BACKUP_FILE_NAME],
    );
    expect(found).toHaveLength(4);
  });
});
