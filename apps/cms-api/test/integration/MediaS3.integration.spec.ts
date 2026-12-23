import type { NestExpressApplication } from '@nestjs/platform-express';
import { HeadObjectCommand, ListObjectsV2Command } from '@aws-sdk/client-s3';
import request from 'supertest';

import {
  openPrisma,
  type PrismaHandle,
} from '../../src/infrastructure/database/PrismaClient.adapter';
import { hashPassword } from '../../src/modules/identity/application/account/Password.service';
import { contentDispositionOf } from '../../src/modules/media/adapters/S3.adapter';
import { MEDIA_PURGE_GRACE_MS } from '../../src/modules/media/domain/Media.constants';
import { MediaPurgeJob } from '../../src/modules/media/jobs/MediaPurge.job';
import { seedRolePermissions, seedSystemRoles } from '../fixtures/Access.fixture';
import { createCoreTemplate } from '../fixtures/CoreDb.fixture';
import {
  dbEnvOf,
  devEnv,
  TEST_ADMIN_ORIGIN,
  TEST_JWT_KID,
  TEST_SECRET_32_BYTES,
  TEST_WEB_ORIGIN,
} from '../fixtures/Env.fixture';
import { buildMediaFixtures, seedMediaFile } from '../fixtures/Media.fixture';
import { multipart } from '../fixtures/Multipart.fixture';
import { startPostgres, type TestPostgres } from '../fixtures/Postgres.fixture';
import {
  S3_STAND_IN_ACCESS_KEY_ID,
  S3_STAND_IN_REGION,
  S3_STAND_IN_SECRET_ACCESS_KEY,
  startS3StandIn,
  type S3StandIn,
} from '../fixtures/S3StandIn.fixture';
import { createTestApp } from '../fixtures/TestApp.fixture';

const PASSWORD = 'correct horse battery staple';
const MEDIA = '/api/v1/media';
const LOGIN = '/api/v1/auth/login';
const BUCKET = 'abyss-media-test';
const PREFIX = 'site/media';
const PUBLIC_URL = 'https://media.example.test/files';
const CACHE_CONTROL = 'public, max-age=31536000, immutable';
const ADMIN_IP = '10.9.0.1';
const LOGIN_IP = '10.9.0.2';
const OLD_ENOUGH_MS = MEDIA_PURGE_GRACE_MS + 60_000;

describe('media with MEDIA_PROVIDER=s3 (S3 stand-in and Postgres 17 via Testcontainers)', () => {
  let postgres: TestPostgres;
  let standIn: S3StandIn;
  let app: NestExpressApplication;
  let db: PrismaHandle;
  let jpeg: Buffer;
  let png: Buffer;
  let admin: string;
  let seededLocalId: string;

  beforeAll(async () => {
    const fixtures = await buildMediaFixtures();
    jpeg = fixtures.exifJpeg;
    png = fixtures.png;
    postgres = await startPostgres();
    const template = await createCoreTemplate(postgres.getConnectionUri());
    const databaseUrl = await template.fresh();
    db = openPrisma(databaseUrl);
    await seedSystemRoles(db.prisma);
    await seedRolePermissions(db.prisma);
    seededLocalId = await seedMediaFile(db.prisma);
    standIn = await startS3StandIn(BUCKET);
    app = await createTestApp(
      devEnv({
        ...dbEnvOf(databaseUrl),
        JWT_ACCESS_SECRET: TEST_SECRET_32_BYTES,
        JWT_ACCESS_KID: TEST_JWT_KID,
        OTP_PEPPER: TEST_SECRET_32_BYTES,
        ADMIN_ORIGIN: TEST_ADMIN_ORIGIN,
        WEB_ORIGIN: TEST_WEB_ORIGIN,
        TRUST_PROXY_HOPS: '1',
        MEDIA_PROVIDER: 's3',
        MEDIA_S3_BUCKET: BUCKET,
        MEDIA_S3_REGION: S3_STAND_IN_REGION,
        MEDIA_S3_ENDPOINT: standIn.endpoint,
        MEDIA_S3_ACCESS_KEY_ID: S3_STAND_IN_ACCESS_KEY_ID,
        MEDIA_S3_SECRET_ACCESS_KEY: S3_STAND_IN_SECRET_ACCESS_KEY,
        MEDIA_S3_PUBLIC_URL: PUBLIC_URL,
        MEDIA_S3_PREFIX: PREFIX,
      }),
    );
    admin = await signedIn();
  });

  afterAll(async () => {
    await app?.close();
    await db?.close();
    await standIn?.stop();
    await postgres?.stop();
  });

  const http = () => request(app.getHttpServer());
  const bearer = () => ({ Authorization: `Bearer ${admin}`, 'X-Forwarded-For': ADMIN_IP });
  const objectKeyOf = (storageKey: string) => `${PREFIX}/${storageKey}`;

  async function signedIn(): Promise<string> {
    const email = 's3-admin@example.test';
    await db.prisma.account.create({
      data: {
        email,
        displayName: 'S3 Admin',
        passwordHash: await hashPassword(PASSWORD),
        status: 'active',
        role: { connect: { slug: 'admin' } },
      },
    });
    const res = await http()
      .post(LOGIN)
      .set('X-Forwarded-For', LOGIN_IP)
      .send({ email, password: PASSWORD });
    expect(res.status).toBe(200);
    return (res.body as { accessToken: string }).accessToken;
  }

  async function uploaded(): Promise<string> {
    const { body, contentType } = multipart([
      { field: 'file', fileName: 'a.jpg', data: jpeg, contentType: 'image/jpeg' },
    ]);
    const res = await http().post(MEDIA).set(bearer()).set('Content-Type', contentType).send(body);
    expect(res.status).toBe(201);
    return (res.body as { id: string }).id;
  }

  const rowOf = (id: string) =>
    db.prisma.fileLibrary.findUniqueOrThrow({ where: { documentId: id } });

  async function hasObject(storageKey: string): Promise<boolean> {
    const listed = await standIn.client.send(
      new ListObjectsV2Command({ Bucket: BUCKET, Prefix: objectKeyOf(storageKey) }),
    );
    return (listed.KeyCount ?? 0) > 0;
  }

  async function ageDeleted(storageKey: string): Promise<void> {
    await db.prisma.fileLibrary.update({
      where: { storageKey },
      data: { deletedAt: new Date(Date.now() - OLD_ENOUGH_MS) },
    });
  }

  it('POST /media stores the object under the prefix with its headers and a public URL', async () => {
    const row = await rowOf(await uploaded());
    expect(row.provider).toBe('s3');
    expect(row.url).toBe(`${PUBLIC_URL}/${objectKeyOf(row.storageKey)}`);
    const head = await standIn.client.send(
      new HeadObjectCommand({ Bucket: BUCKET, Key: objectKeyOf(row.storageKey) }),
    );
    expect(head.ContentType).toBe('image/jpeg');
    expect(head.CacheControl).toBe(CACHE_CONTROL);
    expect(head.ContentDisposition).toBe(contentDispositionOf(row.fileName));
    expect(head.ContentDisposition).toContain(row.fileName);
  });

  it('PUT /media/:id/file stores a new object and keeps the old one', async () => {
    const id = await uploaded();
    const before = await rowOf(id);
    const { body, contentType } = multipart([
      { field: 'file', fileName: 'fresh.png', data: png, contentType: 'image/png' },
    ]);
    const res = await http()
      .put(`${MEDIA}/${id}/file`)
      .set(bearer())
      .set('Content-Type', contentType)
      .send(body);
    expect(res.status).toBe(200);
    const after = await rowOf(id);
    expect(after.storageKey).not.toBe(before.storageKey);
    expect(after.provider).toBe('s3');
    expect(after.url).toBe(`${PUBLIC_URL}/${objectKeyOf(after.storageKey)}`);
    expect(await hasObject(before.storageKey)).toBe(true);
    expect(await hasObject(after.storageKey)).toBe(true);
  });

  describe('purge job', () => {
    it('removes the replaced and the deleted file objects after the grace period and keeps the live one', async () => {
      const replaced = await uploaded();
      const replacedBefore = await rowOf(replaced);
      const { body, contentType } = multipart([
        { field: 'file', fileName: 'next.png', data: png, contentType: 'image/png' },
      ]);
      await http()
        .put(`${MEDIA}/${replaced}/file`)
        .set(bearer())
        .set('Content-Type', contentType)
        .send(body)
        .expect(200);
      const replacedAfter = await rowOf(replaced);
      const deleted = await rowOf(await uploaded());
      await http().delete(`${MEDIA}/${deleted.documentId}`).set(bearer()).expect(204);
      const recent = await rowOf(await uploaded());
      await ageDeleted(replacedBefore.storageKey);
      await ageDeleted(deleted.storageKey);

      await app.get(MediaPurgeJob).run();

      expect(await hasObject(replacedBefore.storageKey)).toBe(false);
      expect(await hasObject(deleted.storageKey)).toBe(false);
      expect(await hasObject(replacedAfter.storageKey)).toBe(true);
      expect(await hasObject(recent.storageKey)).toBe(true);
    });

    it('skips a row of provider cloudinary', async () => {
      const foreign = await db.prisma.fileLibrary.create({
        data: {
          fileName: 'old.jpg',
          mimeType: 'image/jpeg',
          size: 1,
          sha256: 'c'.repeat(64),
          url: 'https://res.cloudinary.example/old.jpg',
          storageKey: 'cloudinary-old',
          provider: 'cloudinary',
          deletedAt: new Date(Date.now() - OLD_ENOUGH_MS),
        },
      });
      await app.get(MediaPurgeJob).run();
      expect(await db.prisma.fileLibrary.findUnique({ where: { id: foreign.id } })).not.toBeNull();
    });
  });

  it('migration: media_provider holds s3 and a pre-existing row keeps its provider', async () => {
    const values = await db.prisma.$queryRaw<{ value: string }[]>`
      select unnest(enum_range(null::media_provider))::text as value`;
    expect(values.map(({ value }) => value)).toContain('s3');
    expect((await rowOf(seededLocalId)).provider).toBe('local');
  });
});
