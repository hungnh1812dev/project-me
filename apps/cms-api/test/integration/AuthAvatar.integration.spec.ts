import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';

import {
  openPrisma,
  type PrismaHandle,
} from '../../src/infrastructure/database/PrismaClient.adapter';
import { ContentRegistry } from '../../src/modules/content-engine/application/ContentRegistry.service';
import { ContentTypeRegistry } from '../../src/modules/content-engine/domain/ContentTypeRegistry.entity';
import { hashPassword } from '../../src/modules/identity/application/Password.service';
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
import { buildMediaFixtures } from '../fixtures/Media.fixture';
import { multipart } from '../fixtures/Multipart.fixture';
import { startPostgres, type TestPostgres } from '../fixtures/Postgres.fixture';
import { createTestApp } from '../fixtures/TestApp.fixture';

const PASSWORD = 'correct horse battery staple';
const MEDIA = '/api/v1/media';
const ME = '/api/v1/auth/me';
const LOGIN = '/api/v1/auth/login';
const OCTET_RANGE = 250;

let ipCounter = 0;
function nextIp(): string {
  ipCounter += 1;
  return `10.9.${Math.floor(ipCounter / OCTET_RANGE)}.${(ipCounter % OCTET_RANGE) + 1}`;
}

describe('GET /auth/me avatar (IAM-7; Postgres 17 via Testcontainers)', () => {
  let postgres: TestPostgres;
  let app: NestExpressApplication;
  let db: PrismaHandle;
  let jpeg: Buffer;
  let png: Buffer;
  let accountCount = 0;
  let admin: string;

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
    const registry = ContentTypeRegistry.fromDefinitions([]);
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
    admin = (await signedIn('admin')).token;
  });

  afterAll(async () => {
    await app?.close();
    await db?.close();
    await postgres?.stop();
  });

  const http = () => request(app.getHttpServer());
  const bearer = (token: string) => ({
    Authorization: `Bearer ${token}`,
    'X-Forwarded-For': nextIp(),
  });

  async function signedIn(roleSlug: string): Promise<{ token: string; accountId: number }> {
    accountCount += 1;
    const email = `iam7-user${accountCount}@example.test`;
    const account = await db.prisma.account.create({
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
    return { token: (res.body as { accessToken: string }).accessToken, accountId: account.id };
  }

  async function uploaded(): Promise<{ id: string; internalId: number }> {
    const { body, contentType } = multipart([
      { field: 'file', fileName: 'a.jpg', data: jpeg, contentType: 'image/jpeg' },
    ]);
    const res = await http()
      .post(MEDIA)
      .set(bearer(admin))
      .set('Content-Type', contentType)
      .send(body);
    expect(res.status).toBe(201);
    const id = (res.body as { id: string }).id;
    const row = await db.prisma.fileLibrary.findUniqueOrThrow({ where: { documentId: id } });
    return { id, internalId: row.id };
  }

  const avatarOf = async (token: string) =>
    ((await http().get(ME).set(bearer(token)).expect(200)).body as { avatar: unknown }).avatar;

  it('the migration leaves the avatar column null on existing accounts and answers avatar null', async () => {
    const user = await signedIn('editor');
    const row = await db.prisma.account.findUniqueOrThrow({ where: { id: user.accountId } });
    expect(row.avatarMediaId).toBeNull();
    expect(await avatarOf(user.token)).toBeNull();
  });

  it('answers the url and thumbnail of a live image avatar', async () => {
    const user = await signedIn('editor');
    const file = await uploaded();
    await db.prisma.account.update({
      where: { id: user.accountId },
      data: { avatarMediaId: file.internalId },
    });
    const row = await db.prisma.fileLibrary.findUniqueOrThrow({ where: { id: file.internalId } });
    expect(await avatarOf(user.token)).toEqual({ url: row.url, thumbnailUrl: row.thumbnailUrl });
  });

  it('409 MEDIA_IN_USE when deleting the avatar file; deleting works once the avatar is cleared', async () => {
    const user = await signedIn('editor');
    const file = await uploaded();
    await db.prisma.account.update({
      where: { id: user.accountId },
      data: { avatarMediaId: file.internalId },
    });
    const res = await http().delete(`${MEDIA}/${file.id}`).set(bearer(admin));
    expect(res.status).toBe(409);
    expect((res.body as { errorCode: string }).errorCode).toBe('MEDIA_IN_USE');
    await db.prisma.account.update({
      where: { id: user.accountId },
      data: { avatarMediaId: null },
    });
    await http().delete(`${MEDIA}/${file.id}`).set(bearer(admin)).expect(204);
  });

  it('replacing the file in place keeps the avatar with the new urls', async () => {
    const user = await signedIn('editor');
    const file = await uploaded();
    await db.prisma.account.update({
      where: { id: user.accountId },
      data: { avatarMediaId: file.internalId },
    });
    const before = (await avatarOf(user.token)) as { url: string };
    const { body, contentType } = multipart([
      { field: 'file', fileName: 'fresh.png', data: png, contentType: 'image/png' },
    ]);
    await http()
      .put(`${MEDIA}/${file.id}/file`)
      .set(bearer(admin))
      .set('Content-Type', contentType)
      .send(body)
      .expect(200);
    const after = (await avatarOf(user.token)) as { url: string };
    expect(after).not.toBeNull();
    expect(after.url).not.toBe(before.url);
  });
});
