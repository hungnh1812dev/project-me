import { createHash } from 'node:crypto';

import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';

import { PermissionAction } from '../../src/generated/prisma/client';
import {
  openPrisma,
  type PrismaHandle,
} from '../../src/infrastructure/database/PrismaClient.adapter';
import { reviewerActor } from '../../src/modules/access/domain/ActorContext.entity';
import { ContentRegistry } from '../../src/modules/content-engine/application/ContentRegistry.service';
import { ContentTypeRegistry } from '../../src/modules/content-engine/domain/ContentTypeRegistry.entity';
import { hashPassword } from '../../src/modules/identity/application/account/Password.service';
import { FakeMediaStorage } from '../../src/modules/media/adapters/Fake.adapter';
import { MEDIA_STORAGE } from '../../src/modules/media/application/Media.port';
import { MediaLibraryService } from '../../src/modules/media/application/MediaLibrary.service';
import { MEDIA_MAX_BYTES } from '../../src/modules/media/domain/MediaUpload.rules';
import {
  ARTICLE_DEFINITION,
  grant,
  seedRolePermissions,
  seedSystemRoles,
  systemRole,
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
import {
  buildMediaFixtures,
  EXIF_MARKER,
  HTML_DOCUMENT,
  MINIMAL_AUDIO,
  MINIMAL_MP4,
  MINIMAL_PDF,
  SVG_DOCUMENT,
  type MediaFixtures,
} from '../fixtures/Media.fixture';
import { multipart } from '../fixtures/Multipart.fixture';
import { startPostgres, type TestPostgres } from '../fixtures/Postgres.fixture';
import { createTestApp } from '../fixtures/TestApp.fixture';

const PASSWORD = 'correct horse battery staple';
const MEDIA = '/api/v1/media';
const LOGIN = '/api/v1/auth/login';
const ROLES = '/api/v1/roles';
const OCTET_RANGE = 250;
const UUID_V7_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

let ipCounter = 0;
function nextIp(): string {
  ipCounter += 1;
  return `10.7.${Math.floor(ipCounter / OCTET_RANGE)}.${(ipCounter % OCTET_RANGE) + 1}`;
}

interface MediaBody {
  id: string;
  fileName: string;
  mimeType: string;
  size: number;
  width: number | null;
  height: number | null;
  alt: string | null;
  url: string;
  thumbnailUrl: string | null;
  isReviewerPreset: boolean;
  sha256: string;
  createdAt: string;
  updatedAt: string;
}
interface Page {
  data: MediaBody[];
  meta: { page: number; pageSize: number; total: number };
}
interface ErrorBody {
  statusCode: number;
  errorCode: string;
}

describe('media upload and list (T27; Postgres 17 via Testcontainers)', () => {
  let postgres: TestPostgres;
  let app: NestExpressApplication;
  let db: PrismaHandle;
  let storage: FakeMediaStorage;
  let fixtures: MediaFixtures;
  let accountCount = 0;
  let owner: string;
  let editor: string;
  let guest: string;
  let readOnly: string;

  beforeAll(async () => {
    fixtures = await buildMediaFixtures();
    postgres = await startPostgres();
    const template = await createCoreTemplate(postgres.getConnectionUri());
    const databaseUrl = await template.fresh();
    db = openPrisma(databaseUrl);
    await seedSystemRoles(db.prisma);
    await seedRolePermissions(db.prisma);

    const registry = ContentTypeRegistry.fromDefinitions([ARTICLE_DEFINITION]);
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
    storage = app.get<FakeMediaStorage>(MEDIA_STORAGE);
    owner = await signedIn('owner');
    editor = await signedIn('editor');
    guest = await signedIn('guest');
    const role = await http()
      .post(ROLES)
      .set(bearer(owner))
      .send({ slug: 'media-reader', name: 'media-reader', rank: 20 });
    const roleId = (role.body as { id: string }).id;
    const put = await http()
      .put(`${ROLES}/${roleId}/permissions`)
      .set(bearer(owner))
      .send({ permissions: [{ subject: 'media', action: 'read' }] });
    if (put.status !== 200) throw new Error('could not set up the role');
    readOnly = await signedIn('media-reader');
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

  async function signedIn(roleSlug: string): Promise<string> {
    accountCount += 1;
    const email = `t27-user${accountCount}@example.test`;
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

  function upload(
    token: string | undefined,
    data: Buffer,
    fileName = 'photo.jpg',
    extra: { field: string; value: string }[] = [],
  ) {
    const { body, contentType } = multipart([
      ...extra,
      { field: 'file', fileName, data, contentType: 'image/jpeg' },
    ]);
    const req = http()
      .post(MEDIA)
      .set('X-Forwarded-For', nextIp())
      .set('Content-Type', contentType);
    return (token === undefined ? req : req.set('Authorization', `Bearer ${token}`)).send(body);
  }

  describe('POST /media', () => {
    it('stores a re-encoded JPEG without EXIF and records the row', async () => {
      const res = await upload(editor, fixtures.exifJpeg, 'holiday.jpg', [
        { field: 'alt', value: 'A red box' },
      ]);
      expect(res.status).toBe(201);
      const body = res.body as MediaBody;
      expect(Object.keys(body).sort()).toEqual([
        'alt',
        'createdAt',
        'fileName',
        'height',
        'id',
        'isReviewerPreset',
        'mimeType',
        'provider',
        'sha256',
        'size',
        'thumbnailUrl',
        'updatedAt',
        'url',
        'width',
      ]);
      expect(body.fileName).toBe(`holiday_${body.sha256.slice(0, 8)}.jpg`);
      expect(body).toMatchObject({
        mimeType: 'image/jpeg',
        alt: 'A red box',
        width: 8,
        height: 4,
        isReviewerPreset: false,
      });
      expect(body.thumbnailUrl).not.toBeNull();

      const row = await db.prisma.fileLibrary.findUniqueOrThrow({
        where: { documentId: body.id },
        include: { createdBy: { select: { email: true } } },
      });
      expect(row.storageKey).toMatch(UUID_V7_PATTERN);
      expect(row.provider).toBe('cloudinary');
      expect(row.createdBy?.email).toMatch(/^t27-user/);
      const stored = storage.get(row.storageKey);
      expect(stored?.bytes.includes(Buffer.from(EXIF_MARKER))).toBe(false);
      expect(row.sha256).toBe(
        createHash('sha256')
          .update(stored?.bytes ?? Buffer.alloc(0))
          .digest('hex'),
      );
      expect(row.size).toBe(stored?.bytes.length);
      expect(row.url).toContain(row.storageKey);
    });

    it('accepts pdf and mp4 as they are, without a thumbnail', async () => {
      const pdf = await upload(editor, MINIMAL_PDF, 'cv.pdf');
      expect(pdf.status).toBe(201);
      expect(pdf.body).toMatchObject({
        mimeType: 'application/pdf',
        thumbnailUrl: null,
        width: null,
      });
      const mp4 = await upload(editor, MINIMAL_MP4, 'clip.mp4');
      expect(mp4.status).toBe(201);
      expect(mp4.body).toMatchObject({ mimeType: 'video/mp4' });
    });

    it('re-encodes a polyglot JPEG so the appended HTML is gone', async () => {
      const res = await upload(editor, fixtures.polyglotJpeg);
      expect(res.status).toBe(201);
      const row = await db.prisma.fileLibrary.findUniqueOrThrow({
        where: { documentId: (res.body as MediaBody).id },
      });
      expect(storage.get(row.storageKey)?.bytes.includes(Buffer.from('<script>'))).toBe(false);
    });

    it.each([
      ['html renamed to .jpg', HTML_DOCUMENT, 'a.jpg'],
      ['svg', SVG_DOCUMENT, 'a.svg'],
      ['svg renamed to .png', SVG_DOCUMENT, 'a.png'],
      [
        'a jpeg that does not decode',
        Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 0x41)]),
        'a.jpg',
      ],
    ])('is 415 for %s and stores nothing', async (_name, data, fileName) => {
      const before = storage.keys().length;
      const rows = await db.prisma.fileLibrary.count();
      const res = await upload(editor, data, fileName);
      expect(res.status).toBe(415);
      expect((res.body as ErrorBody).errorCode).toBe('MEDIA_UNSUPPORTED_TYPE');
      expect(storage.keys()).toHaveLength(before);
      expect(await db.prisma.fileLibrary.count()).toBe(rows);
    });

    it('is 413 for a pdf over its limit', async () => {
      const big = Buffer.concat([MINIMAL_PDF, Buffer.alloc(MEDIA_MAX_BYTES.pdf, 0x20)]);
      const res = await upload(editor, big, 'big.pdf');
      expect(res.status).toBe(413);
      expect((res.body as ErrorBody).errorCode).toBe('MEDIA_FILE_TOO_LARGE');
    });

    it('is 400 without a file and 415 for a non-multipart body', async () => {
      const noFile = multipart([{ field: 'alt', value: 'x' }]);
      const missing = await http()
        .post(MEDIA)
        .set(bearer(editor))
        .set('Content-Type', noFile.contentType)
        .send(noFile.body);
      expect(missing.status).toBe(400);
      expect((missing.body as ErrorBody).errorCode).toBe('MEDIA_INVALID_UPLOAD');
      const json = await http().post(MEDIA).set(bearer(editor)).send({});
      expect(json.status).toBe(415);
    });

    it('is 401 without a token and 403 without media create', async () => {
      expect((await upload(undefined, fixtures.png)).status).toBe(401);
      expect((await upload(guest, fixtures.png)).status).toBe(403);
      expect((await upload(readOnly, fixtures.png)).status).toBe(403);
    });
  });

  describe('GET /media', () => {
    const originalNameOf = (storedName: string): string =>
      storedName.replace(/_[0-9a-f]{8}(?=\.[^.]+$)/, '');
    const originalNamesOf = (page: { data: readonly { fileName: string }[] }): string[] =>
      page.data.map((file) => originalNameOf(file.fileName));

    async function clear(): Promise<void> {
      await db.prisma.fileLibrary.deleteMany();
    }

    it('lists newest first with page meta and hides soft-deleted rows', async () => {
      await clear();
      for (const name of ['a.png', 'b.png', 'c.png']) {
        expect((await upload(editor, fixtures.png, name)).status).toBe(201);
      }
      const rows = await db.prisma.fileLibrary.findMany({
        orderBy: { id: 'asc' },
      });
      await db.prisma.fileLibrary.update({
        where: { id: rows[0]?.id as number },
        data: { deletedAt: new Date() },
      });

      const res = await http().get(MEDIA).set(bearer(editor));
      expect(res.status).toBe(200);
      const page = res.body as Page;
      expect(originalNamesOf(page)).toEqual(['c.png', 'b.png']);
      expect(page.meta).toEqual({ page: 1, pageSize: 20, total: 2 });
      expect(JSON.stringify(page)).not.toMatch(/storageKey|deletedAt/);
      expect(page.data[0]?.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(new Date(page.data[0]?.updatedAt as string).toISOString()).toBe(
        page.data[0]?.updatedAt,
      );
      expect(res.headers['cache-control']).toMatch(/no-store/);

      const second = await http().get(`${MEDIA}?page=2&pageSize=1`).set(bearer(owner));
      const secondPage = second.body as Page;
      expect(originalNamesOf(secondPage)).toEqual(['b.png']);
      expect(secondPage.meta).toEqual({ page: 2, pageSize: 1, total: 2 });
    });

    it('is 400 for a bad page query', async () => {
      for (const query of [
        'pageSize=101',
        'page=0',
        'sort=name',
        'pageSize=x',
        'search=',
        'search=%20%20',
        `search=${'a'.repeat(101)}`,
        'search=a&search=b',
        'mimeType=text/html',
        'mimeType=image/svg%2Bxml',
        'mimeType=font/*',
        'mimeType=image/',
        'kind=sound',
        'kind=',
        'kind=image&kind=pdf&kind=video&kind=audio&kind=image',
      ]) {
        const res = await http().get(`${MEDIA}?${query}`).set(bearer(editor));
        expect(res.status).toBe(400);
      }
    });

    describe('search and mimeType', () => {
      async function seed(names: string[]): Promise<void> {
        await clear();
        for (const name of names) {
          expect((await upload(editor, fixtures.png, name)).status).toBe(201);
        }
      }
      const namesOf = async (query: string, token = editor) => {
        const res = await http().get(`${MEDIA}?${query}`).set(bearer(token));
        expect(res.status).toBe(200);
        return res.body as Page;
      };

      it('matches the file name case-insensitively as a substring', async () => {
        await seed(['Holiday.png', 'work.png', 'HOLIDAY2.png']);
        const page = await namesOf('search=holiday');
        expect(originalNamesOf(page)).toEqual(['HOLIDAY2.png', 'Holiday.png']);
        expect(page.meta.total).toBe(2);
        expect((await namesOf('search=%20ORK%20')).meta.total).toBe(1);
      });

      it('matches %, _ and backslash literally', async () => {
        await seed(['a%b.png', 'a_b.png', 'axb.png', 'abx.png']);
        // Uploads add a hash suffix (which holds an underscore) and strip path
        // separators, so the names under test are set directly.
        const rows = await db.prisma.fileLibrary.findMany();
        for (const row of rows) {
          const plainName = originalNameOf(row.fileName);
          await db.prisma.fileLibrary.update({
            where: { id: row.id },
            data: { fileName: plainName === 'abx.png' ? 'a\\b.png' : plainName },
          });
        }
        expect((await namesOf('search=a%25b')).data.map((f) => f.fileName)).toEqual(['a%b.png']);
        expect((await namesOf('search=a_b')).data.map((f) => f.fileName)).toEqual(['a_b.png']);
        expect((await namesOf('search=%25')).meta.total).toBe(1);
        expect((await namesOf('search=_')).meta.total).toBe(1);
        expect((await namesOf('search=a%5Cb')).meta.total).toBe(1);
      });

      it('filters by exact type and family, and counts the filtered set', async () => {
        await seed(['one.png', 'two.png']);
        expect((await upload(editor, MINIMAL_PDF, 'doc.pdf')).status).toBe(201);
        expect((await upload(editor, MINIMAL_MP4, 'clip.mp4')).status).toBe(201);
        expect((await namesOf('mimeType=image/*')).meta.total).toBe(2);
        expect((await namesOf('mimeType=image/png')).meta.total).toBe(2);
        expect((await namesOf('mimeType=image/jpeg')).meta.total).toBe(0);
        expect((await namesOf('mimeType=video/*')).meta.total).toBe(1);
        expect((await namesOf('mimeType=video/mp4')).meta.total).toBe(1);
        const only = await namesOf('mimeType=application/pdf&search=DOC');
        expect(originalNamesOf(only)).toEqual(['doc.pdf']);
        const paged = await namesOf('mimeType=image/*&pageSize=1&page=2');
        expect(paged.meta).toEqual({ page: 2, pageSize: 1, total: 2 });
      });

      it('filters by kind, repeatable, and intersects with mimeType', async () => {
        await seed(['pic.png']);
        expect((await upload(editor, MINIMAL_PDF, 'doc.pdf')).status).toBe(201);
        expect((await upload(editor, MINIMAL_AUDIO['audio/wav'], 'song.wav')).status).toBe(201);
        expect((await namesOf('')).meta.total).toBe(3);
        expect((await namesOf('kind=image&kind=audio')).meta.total).toBe(2);
        expect(originalNamesOf(await namesOf('kind=pdf'))).toEqual(['doc.pdf']);
        const none = await namesOf('kind=image&mimeType=application/pdf');
        expect(none.data).toEqual([]);
        expect(none.meta.total).toBe(0);
      });

      it('lists a reviewer every matching row, preset or not, when searching (RV-12)', async () => {
        await seed(['plain.png', 'preset.png']);
        const preset = await db.prisma.fileLibrary.findFirstOrThrow({
          where: { fileName: { startsWith: 'preset_' } },
        });
        await db.prisma.fileLibrary.update({
          where: { id: preset.id },
          data: { isReviewerPreset: true },
        });
        const role = systemRole('reviewer', [grant('media', PermissionAction.read)]);
        const media = app.get(MediaLibraryService);
        const reviewer = reviewerActor(99, 1, role);
        const base = { page: 1, pageSize: 20 };
        const hit = await media.list(reviewer, { ...base, search: 'png' });
        expect(originalNamesOf(hit).sort()).toEqual(['plain.png', 'preset.png']);
        expect(hit.meta.total).toBe(2);
        const one = await media.list(reviewer, { ...base, search: 'plain' });
        expect(originalNamesOf(one)).toEqual(['plain.png']);
      });

      it('never lists a soft-deleted match', async () => {
        await seed(['gone.png']);
        await db.prisma.fileLibrary.updateMany({ data: { deletedAt: new Date() } });
        expect((await namesOf('search=gone')).meta.total).toBe(0);
      });
    });

    it('is 401 without a token and 403 without media read; a read-only role lists', async () => {
      expect((await http().get(MEDIA)).status).toBe(401);
      expect((await http().get(MEDIA).set(bearer(guest))).status).toBe(403);
      expect((await http().get(MEDIA).set(bearer(readOnly))).status).toBe(200);
    });

    it('gives a reviewer every row with placeholder URLs and no provider (RV-12)', async () => {
      await clear();
      const plain = await upload(editor, fixtures.png, 'plain.png');
      const preset = await upload(editor, fixtures.png, 'preset.png');
      await db.prisma.fileLibrary.update({
        where: { documentId: (preset.body as MediaBody).id },
        data: { isReviewerPreset: true },
      });
      expect(plain.status).toBe(201);

      const media = app.get(MediaLibraryService);
      const role = systemRole('reviewer', [grant('media', PermissionAction.read)]);
      const asReviewer = await media.list(reviewerActor(99, 1, role), {
        page: 1,
        pageSize: 20,
      });
      expect(originalNamesOf(asReviewer).sort()).toEqual(['plain.png', 'preset.png']);
      expect(asReviewer.meta.total).toBe(2);
      for (const file of asReviewer.data) {
        expect(file.url).toBe('/api/v1/media-placeholders/image.svg');
        expect(file.thumbnailUrl).toBe('/api/v1/media-placeholders/image.svg');
      }

      const asEditor = await http().get(MEDIA).set(bearer(editor));
      expect((asEditor.body as Page).meta.total).toBe(2);
    });
  });
});
