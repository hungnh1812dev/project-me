import { cp, mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';

import { Clock } from '../../src/common/time/Clock.service';
import {
  openPrisma,
  type PrismaHandle,
} from '../../src/infrastructure/database/PrismaClient.adapter';
import { FsContentFolder } from '../../src/modules/content-engine/adapters/ContentFolder.adapter';
import {
  CONTENT_FOLDER,
  type ContentFolder,
  type ContentFolderChange,
} from '../../src/modules/content-engine/application/ContentEngine.port';
import { ContentRegistry } from '../../src/modules/content-engine/application/ContentRegistry.service';
import { checkContentMigrations } from '../../src/modules/content-engine/cli/ContentGenerate.command';
import { ContentTypeRegistry } from '../../src/modules/content-engine/domain/ContentTypeRegistry.entity';
import { printSchemaFile } from '../../src/modules/graphql/cli/PrintSchema.command';
import { hashPassword } from '../../src/modules/identity/application/account/Password.service';
import {
  ARTICLE_DEFINITION,
  NOTE_DEFINITION,
  seedRolePermissions,
  seedSystemRoles,
} from '../fixtures/Access.fixture';
import { FROZEN_CONTENT_PATHS, frozenSchemaFile } from '../fixtures/ContentRegistry.fixture';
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
import { createTestApp, type ProviderOverride } from '../fixtures/TestApp.fixture';

const PASSWORD = 'correct horse battery staple';
const SCHEMA_SAVE = '/api/v1/content-types/schema-save';
const SCHEMA_DELETE = `${SCHEMA_SAVE}/delete`;
const LOGIN = '/api/v1/auth/login';
const REAL_CONTENT_DIR = resolve(__dirname, '../../content');
const OCTET_RANGE = 250;
const SAVES_PER_MINUTE = 10;
const FILE_READS_PER_MINUTE = 60;
const SCHEMA_FILES = `${SCHEMA_SAVE}/files`;
const BAD_DERIVED_FILE = 'missing-dir/out.graphql';

let ipCounter = 0;
function nextIp(): string {
  ipCounter += 1;
  return `10.5.${Math.floor(ipCounter / OCTET_RANGE)}.${(ipCounter % OCTET_RANGE) + 1}`;
}

const newDefinition = (slug: string, extra: Record<string, unknown> = {}) => ({
  slug,
  displayName: slug,
  kind: 'collection',
  draftAndPublish: false,
  fields: [{ name: 'title', type: 'string' }],
  ...extra,
});

/** Lets a spec make the next write fail late, after the real adapter planned it. */
class FailableFolder implements ContentFolder {
  shouldFailNextWrite = false;
  shouldFailNextRead = false;
  constructor(private readonly inner: FsContentFolder) {}
  read() {
    return this.inner.read();
  }
  listTypeFolders() {
    this.failReadOnce();
    return this.inner.listTypeFolders();
  }
  readSchemaFile(slug: string) {
    this.failReadOnce();
    return this.inner.readSchemaFile(slug);
  }
  private failReadOnce(): void {
    if (!this.shouldFailNextRead) return;
    this.shouldFailNextRead = false;
    throw new Error(`${this.inner.constructor.name} failed at ${REAL_CONTENT_DIR}`);
  }
  write(change: ContentFolderChange) {
    if (!this.shouldFailNextWrite) return this.inner.write(change);
    this.shouldFailNextWrite = false;
    return this.inner.write({
      ...change,
      derivedFiles: [...change.derivedFiles, { fileName: BAD_DERIVED_FILE, text: 'x' }],
    });
  }
}

async function listing(dir: string): Promise<Record<string, string>> {
  const result: Record<string, string> = {};
  for (const entry of await readdir(dir, { withFileTypes: true, recursive: true })) {
    if (!entry.isFile()) continue;
    const path = join(entry.parentPath, entry.name);
    result[path.slice(dir.length)] = await readFile(path, 'utf8');
  }
  return result;
}

describe('schema-save routes (SSV-7, SB-15, SB-16, SB-18; Postgres 17 via Testcontainers)', () => {
  let postgres: TestPostgres;
  let db: PrismaHandle;
  let appOn: NestExpressApplication;
  let appOff: NestExpressApplication;
  let tempRoot: string;
  let contentDir: string;
  let folder: FailableFolder;
  let accountCount = 0;
  const tokens: Record<string, string> = {};
  let ownerToken = '';
  let databaseUrl = '';
  let overrides: ProviderOverride[] = [];
  /** The throttle counts per app and per owner, so each group of saves gets its own app. */
  let saveApp: NestExpressApplication;

  const env = (url: string, isSaveOn: boolean) =>
    devEnv({
      ...dbEnvOf(url),
      JWT_ACCESS_SECRET: TEST_SECRET_32_BYTES,
      JWT_ACCESS_KID: TEST_JWT_KID,
      OTP_PEPPER: TEST_SECRET_32_BYTES,
      ADMIN_ORIGIN: TEST_ADMIN_ORIGIN,
      WEB_ORIGIN: TEST_WEB_ORIGIN,
      TRUST_PROXY_HOPS: '1',
      SCHEMA_SAVE_ENABLED: isSaveOn ? 'true' : 'false',
    });

  async function resetContentDir(): Promise<void> {
    await rm(contentDir, { recursive: true, force: true });
    await cp(FROZEN_CONTENT_PATHS.schemasDir, join(contentDir, 'schemas'), { recursive: true });
    await cp(FROZEN_CONTENT_PATHS.migrationsDir, join(contentDir, 'migrations'), {
      recursive: true,
    });
    await printSchemaFile({
      schemasDir: join(contentDir, 'schemas'),
      sdlFile: join(contentDir, 'schema.graphql'),
      shouldCheckOnly: false,
    });
  }

  beforeAll(async () => {
    postgres = await startPostgres();
    const template = await createCoreTemplate(postgres.getConnectionUri());
    databaseUrl = await template.fresh();
    db = openPrisma(databaseUrl);
    await seedSystemRoles(db.prisma);
    await seedRolePermissions(db.prisma);
    tempRoot = await mkdtemp(join(tmpdir(), 'abyss-schema-save-'));
    contentDir = join(tempRoot, 'content');
    await resetContentDir();
    folder = new FailableFolder(new FsContentFolder(contentDir));
    const registry = ContentTypeRegistry.fromDefinitions([ARTICLE_DEFINITION, NOTE_DEFINITION]);
    overrides = [
      { token: ContentRegistry, value: { registry: () => Promise.resolve(registry) } },
      { token: CONTENT_FOLDER, value: folder },
    ];
    appOn = await createTestApp(env(databaseUrl, true), overrides);
    saveApp = appOn;
    appOff = await createTestApp(env(databaseUrl, false), overrides);
    for (const role of ['owner', 'admin', 'editor', 'guest']) tokens[role] = await signedIn(role);
    ownerToken = tokens.owner ?? '';
  });

  afterAll(async () => {
    await appOn?.close();
    await appOff?.close();
    await db?.close();
    await postgres?.stop();
    if (tempRoot) await rm(tempRoot, { recursive: true, force: true });
  });

  beforeEach(resetContentDir);

  async function useFreshSaveApp(): Promise<void> {
    saveApp = await createTestApp(env(databaseUrl, true), overrides);
  }

  const headers = (token?: string) => ({
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    'X-Forwarded-For': nextIp(),
  });
  const getStatus = (app: NestExpressApplication, token?: string) =>
    request(app.getHttpServer()).get(SCHEMA_SAVE).set(headers(token));
  const save = (app: NestExpressApplication, token: string | undefined, body: unknown) =>
    request(app.getHttpServer())
      .post(SCHEMA_SAVE)
      .set(headers(token))
      .send(body as object);
  const getFiles = (app: NestExpressApplication, token?: string, slug?: string) =>
    request(app.getHttpServer())
      .get(slug === undefined ? SCHEMA_FILES : `${SCHEMA_FILES}/${slug}`)
      .set(headers(token));
  const ownerSave = (body: unknown) => {
    return save(saveApp, ownerToken, body);
  };

  async function signedIn(roleSlug: string): Promise<string> {
    accountCount += 1;
    const email = `ssv7-user${accountCount}@example.test`;
    await db.prisma.account.create({
      data: {
        email,
        displayName: `User ${accountCount}`,
        passwordHash: await hashPassword(PASSWORD),
        status: 'active',
        role: { connect: { slug: roleSlug } },
      },
    });
    const res = await request(appOn.getHttpServer())
      .post(LOGIN)
      .set('X-Forwarded-For', nextIp())
      .send({ email, password: PASSWORD });
    expect(res.status).toBe(200);
    return (res.body as { accessToken: string }).accessToken;
  }

  describe('access', () => {
    it('answers 401 to an anonymous caller on both routes', async () => {
      expect((await getStatus(appOn)).status).toBe(401);
      expect((await save(appOn, undefined, {})).status).toBe(401);
    });

    it.each(['admin', 'editor', 'guest'])(
      'answers 403 to %s on both routes, switch on or off, writing nothing',
      async (role) => {
        const before = await listing(contentDir);
        for (const app of [appOn, appOff]) {
          expect((await getStatus(app, tokens[role])).status).toBe(403);
          const res = await save(app, tokens[role], {
            definition: newDefinition('page'),
            mode: 'create',
          });
          expect(res.status).toBe(403);
        }
        expect(await listing(contentDir)).toEqual(before);
      },
    );

    it('answers 401 and 403 on both file routes, switch on or off', async () => {
      for (const app of [appOn, appOff]) {
        for (const slug of [undefined, 'article']) {
          expect((await getFiles(app, undefined, slug)).status).toBe(401);
          for (const role of ['admin', 'editor', 'guest']) {
            expect((await getFiles(app, tokens[role], slug)).status).toBe(403);
          }
        }
      }
    });
  });

  describe('switch off', () => {
    it('reports enabled false and refuses the save with 404 SCHEMA_SAVE_OFF', async () => {
      const status = await getStatus(appOff, ownerToken);
      expect(status.status).toBe(200);
      expect(status.headers['cache-control']).toContain('no-store');
      expect(status.body).toEqual({ enabled: false });
      const before = await listing(contentDir);
      const res = await save(appOff, ownerToken, { definition: newDefinition('page') });
      expect(res.status).toBe(404);
      expect(res.body).toMatchObject({ errorCode: 'SCHEMA_SAVE_OFF' });
      expect(res.headers['cache-control']).toContain('no-store');
      expect(await listing(contentDir)).toEqual(before);
    });
  });

  describe('schema files, switch off', () => {
    it('answers 404 SCHEMA_SAVE_OFF on both file routes', async () => {
      for (const slug of [undefined, 'article']) {
        const res = await getFiles(appOff, ownerToken, slug);
        expect(res.status).toBe(404);
        expect(res.body).toMatchObject({ errorCode: 'SCHEMA_SAVE_OFF' });
        expect(res.headers['cache-control']).toContain('no-store');
      }
    });
  });

  describe('schema files, switch on', () => {
    const typeSlugs = async () => {
      const entries = await readdir(join(contentDir, 'schemas'), { withFileTypes: true });
      return entries
        .filter((entry) => entry.isDirectory())
        .map((entry) => entry.name)
        .sort();
    };

    it('lists the folder in slug order with display names, an unparsable file with null', async () => {
      await mkdir(join(contentDir, 'schemas', 'zz-broken'));
      await writeFile(join(contentDir, 'schemas', 'zz-broken', 'schema.json'), '{ nope');
      const before = await listing(contentDir);
      const res = await getFiles(appOn, ownerToken);
      expect(res.status).toBe(200);
      expect(res.headers['cache-control']).toContain('no-store');
      const schemas = (res.body as { schemas: { slug: string; displayName: string | null }[] })
        .schemas;
      expect(schemas.map(({ slug }) => slug)).toEqual(await typeSlugs());
      for (const { slug, displayName } of schemas) {
        const text = await readFile(join(contentDir, 'schemas', slug, 'schema.json'), 'utf8');
        const parsed: unknown = slug === 'zz-broken' ? null : JSON.parse(text);
        const expected = (parsed as { displayName?: unknown } | null)?.displayName;
        expect(displayName).toBe(typeof expected === 'string' ? expected : null);
      }
      expect(schemas.at(-1)).toEqual({ slug: 'zz-broken', displayName: null });
      expect(JSON.stringify(res.body)).not.toContain(tempRoot);
      expect(await listing(contentDir)).toEqual(before);
    });

    it('answers a file byte for byte, and a save still works after reads', async () => {
      const [slug] = await typeSlugs();
      const text = await readFile(join(contentDir, 'schemas', slug ?? '', 'schema.json'), 'utf8');
      const res = await getFiles(appOn, ownerToken, slug);
      expect(res.status).toBe(200);
      expect(res.headers['cache-control']).toContain('no-store');
      expect(res.body).toEqual({ slug, json: text });
      const created = await save(appOn, ownerToken, {
        definition: newDefinition('after-read'),
        mode: 'create',
      });
      expect(created.status).toBe(200);
    });

    it('answers 404 SCHEMA_FILE_NOT_FOUND for an unknown slug', async () => {
      const res = await getFiles(appOn, ownerToken, 'missing-type');
      expect(res.status).toBe(404);
      expect(res.body).toMatchObject({ errorCode: 'SCHEMA_FILE_NOT_FOUND' });
    });

    it('answers 400 for a slug longer than the file-system name limit', async () => {
      const res = await getFiles(appOn, ownerToken, 'a'.repeat(300));
      expect(res.status).toBe(400);
    });

    it.each(['Bad_Name', '..%2F..', '..%2F..%2Fpackage', '%2e%2e', 'a%2Fb'])(
      'never reads a file outside the folder for the slug %s',
      async (slug) => {
        const res = await getFiles(appOn, ownerToken, slug);
        expect([400, 404]).toContain(res.status);
        expect(JSON.stringify(res.body)).not.toContain(tempRoot);
      },
    );

    it('neither lists nor reads a symbolic-link type folder pointing outside', async () => {
      const outside = join(tempRoot, 'outside');
      await mkdir(outside, { recursive: true });
      await writeFile(join(outside, 'schema.json'), '{"displayName":"Secret"}');
      await symlink(outside, join(contentDir, 'schemas', 'linked'));
      const list = await getFiles(appOn, ownerToken);
      expect(JSON.stringify(list.body)).not.toContain('linked');
      const res = await getFiles(appOn, ownerToken, 'linked');
      expect(res.status).toBe(404);
      expect(JSON.stringify(res.body)).not.toContain('Secret');
    });

    it('answers 500 SCHEMA_READ_FAILED with no path for an adapter error', async () => {
      for (const slug of [undefined, 'article']) {
        folder.shouldFailNextRead = true;
        const res = await getFiles(appOn, ownerToken, slug);
        expect(res.status).toBe(500);
        expect(res.body).toMatchObject({ errorCode: 'SCHEMA_READ_FAILED' });
        expect(JSON.stringify(res.body)).not.toContain(REAL_CONTENT_DIR);
      }
    });
  });

  describe('switch on', () => {
    it('reports enabled true, no-store, and is not caught by the slug route', async () => {
      const res = await getStatus(appOn, ownerToken);
      expect(res.status).toBe(200);
      expect(res.headers['cache-control']).toContain('no-store');
      expect(res.body).toEqual({ enabled: true });
    });

    it('creates a type: four paths, a migration, and both generators pass on the folder', async () => {
      const res = await ownerSave({ definition: newDefinition('page'), mode: 'create' });
      expect(res.status).toBe(200);
      expect(res.headers['cache-control']).toContain('no-store');
      const body = res.body as { files: string[]; migration: string };
      expect(body.files).toHaveLength(4);
      expect(body.files).toEqual(
        expect.arrayContaining([
          'content/schemas/page/schema.json',
          'content/schema.graphql',
          expect.stringMatching(/^content\/migrations\/\d{4}_page\.sql$/) as unknown as string,
          'content/migrations/snapshot.json',
        ]),
      );
      expect(body.migration).toMatch(/^\d{4}_page\.sql$/);
      await expect(
        checkContentMigrations({
          schemasDir: join(contentDir, 'schemas'),
          migrationsDir: join(contentDir, 'migrations'),
          label: 'check',
          allowDestructive: false,
          dryRun: true,
        }),
      ).resolves.toMatchObject({ status: 'no-changes' });
      await expect(
        printSchemaFile({
          schemasDir: join(contentDir, 'schemas'),
          sdlFile: join(contentDir, 'schema.graphql'),
          shouldCheckOnly: true,
        }),
      ).resolves.toEqual({ status: 'up-to-date' });
    });

    it('answers 409 SCHEMA_FILE_EXISTS for the same create again', async () => {
      await ownerSave({ definition: newDefinition('page'), mode: 'create' });
      const after = await listing(contentDir);
      const res = await ownerSave({ definition: newDefinition('page'), mode: 'create' });
      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({ errorCode: 'SCHEMA_FILE_EXISTS' });
      expect(await listing(contentDir)).toEqual(after);
    });

    it('answers 404 SCHEMA_FILE_NOT_FOUND for an update of an unknown slug', async () => {
      const res = await ownerSave({ definition: newDefinition('nothing'), mode: 'update' });
      expect(res.status).toBe(404);
      expect(res.body).toMatchObject({ errorCode: 'SCHEMA_FILE_NOT_FOUND' });
    });

    it('answers 409 SCHEMA_SAVE_DESTRUCTIVE with changes and changes no file', async () => {
      const header = JSON.parse(
        await readFile(join(contentDir, 'schemas', 'header', 'schema.json'), 'utf8'),
      ) as { fields: unknown[] };
      const before = await listing(contentDir);
      const res = await ownerSave({
        definition: { ...header, fields: header.fields.slice(1) },
        mode: 'update',
      });
      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({ errorCode: 'SCHEMA_SAVE_DESTRUCTIVE' });
      const { changes } = (res.body as { details: { changes: Record<string, unknown>[] } }).details;
      expect(changes.length).toBeGreaterThan(0);
      expect(
        changes.every(
          (change) =>
            typeof change.target === 'string' &&
            typeof change.description === 'string' &&
            typeof change.kind === 'string',
        ),
      ).toBe(true);
      expect(await listing(contentDir)).toEqual(before);
    });

    it('answers 409 SCHEMA_FOLDER_PENDING when the folder holds a hand-added change', async () => {
      await writeFile(
        join(contentDir, 'schemas', 'common-text', 'schema.json'),
        JSON.stringify(newDefinition('common-text', { displayName: 'Hand edited' })),
      );
      const handEdited = JSON.parse(await readFile(frozenSchemaFile('cv-profile'), 'utf8')) as {
        fields: { name: string; type: string }[];
      };
      await writeFile(
        join(contentDir, 'schemas', 'cv-profile', 'schema.json'),
        JSON.stringify({
          ...handEdited,
          fields: [...handEdited.fields, { name: 'handAdded', type: 'string' }],
        }),
      );
      const res = await ownerSave({ definition: newDefinition('page'), mode: 'create' });
      expect(res.status).toBe(409);
      expect(res.body).toMatchObject({ errorCode: 'SCHEMA_FOLDER_PENDING' });
    });

    it('answers 422 SCHEMA_INVALID with only the candidate errors for a candidate that breaks a rule while the folder holds other types', async () => {
      const res = await ownerSave({
        definition: newDefinition('page', {
          fields: [
            { name: 'teamSize', type: 'integer' },
            { name: 'team_size', type: 'integer' },
          ],
        }),
        mode: 'create',
      });
      expect(res.status).toBe(422);
      expect(res.body).toMatchObject({ errorCode: 'SCHEMA_INVALID' });
      const { errors } = (res.body as { details: { errors: { path: unknown[] }[] } }).details;
      expect(errors.length).toBeGreaterThan(0);
      expect(errors.every(({ path }) => path[0] === 'fields')).toBe(true);
      expect(JSON.stringify(res.body)).not.toContain('"header"');
    });
  });

  async function expectGeneratorsPass(): Promise<void> {
    await expect(
      checkContentMigrations({
        schemasDir: join(contentDir, 'schemas'),
        migrationsDir: join(contentDir, 'migrations'),
        label: 'check',
        allowDestructive: false,
        dryRun: true,
      }),
    ).resolves.toMatchObject({ status: 'no-changes' });
    await expect(
      printSchemaFile({
        schemasDir: join(contentDir, 'schemas'),
        sdlFile: join(contentDir, 'schema.graphql'),
        shouldCheckOnly: true,
      }),
    ).resolves.toEqual({ status: 'up-to-date' });
  }

  describe('destructive confirmation (SBD-3, SB-18, SB-22)', () => {
    beforeEach(useFreshSaveApp);
    afterEach(() => saveApp.close());

    const scratch = (fields: { name: string; type: string; options?: string[] }[]) =>
      newDefinition('scratch', { fields });
    const TITLE = { name: 'title', type: 'string' };
    const NOTE = { name: 'note', type: 'string' };
    const migrationsOf = async () =>
      Object.entries(await listing(join(contentDir, 'migrations'))).filter(([name]) =>
        name.endsWith('.sql'),
      );
    const lastMigration = async () => (await migrationsOf()).sort().at(-1)?.[1] ?? '';

    async function createScratch(): Promise<void> {
      const res = await ownerSave({ definition: scratch([TITLE, NOTE]), mode: 'create' });
      expect(res.status).toBe(200);
    }
    const dropNote = (destructive?: unknown) =>
      ownerSave({
        definition: scratch([TITLE]),
        mode: 'update',
        ...(destructive === undefined ? {} : { destructive }),
      });

    const BODY_400 = [
      ['an unknown key', { action: 'apply', targets: ['scratch.note'], extra: 1 }],
      ['an unknown action', { action: 'drop', targets: ['scratch.note'] }],
      ['empty targets', { action: 'apply', targets: [] }],
      ['a repeated target', { action: 'apply', targets: ['scratch.note', 'scratch.note'] }],
      ['a target failing the pattern', { action: 'apply', targets: ['Scratch.note;'] }],
      ['no action', { targets: ['scratch.note'] }],
    ] as const;

    it.each(BODY_400)('answers 400 and writes nothing for %s', async (_label, destructive) => {
      const before = await listing(contentDir);
      const res = await dropNote(destructive);
      expect(res.status).toBe(400);
      expect(await listing(contentDir)).toEqual(before);
    });

    it('answers 401 to anonymous, 403 to a non-owner and 404 while off, whatever the body', async () => {
      const body = {
        definition: scratch([TITLE]),
        mode: 'update',
        destructive: { action: 'apply', targets: ['scratch.note'] },
      };
      expect((await save(saveApp, undefined, body)).status).toBe(401);
      for (const role of ['admin', 'editor', 'guest']) {
        expect((await save(saveApp, tokens[role], { destructive: 1 })).status).toBe(403);
      }
      const off = await save(appOff, ownerToken, { destructive: 1 });
      expect(off.status).toBe(404);
      expect(off.body).toMatchObject({ errorCode: 'SCHEMA_SAVE_OFF' });
    });

    it('answers 409 with kind and schemaOnlyAllowed, and a stale or partial confirmation the same', async () => {
      await createScratch();
      const before = await listing(contentDir);
      const asked = await dropNote();
      expect(asked.status).toBe(409);
      expect(asked.body).toMatchObject({
        errorCode: 'SCHEMA_SAVE_DESTRUCTIVE',
        message: "The save deletes data and needs the owner's confirmation.",
        details: {
          changes: [{ target: 'scratch.note', kind: 'drop-column' }],
          schemaOnlyAllowed: true,
        },
      });
      for (const targets of [['scratch.other'], ['scratch.note', 'scratch.other'], []]) {
        const stale = targets.length === 0 ? undefined : { action: 'apply', targets };
        const res = await dropNote(stale);
        expect(res.status).toBe(409);
        expect(res.body).toMatchObject({ errorCode: 'SCHEMA_SAVE_DESTRUCTIVE' });
      }
      expect(await listing(contentDir)).toEqual(before);
    });

    it('writes the discard line and the DROP for apply, and both generators pass', async () => {
      await createScratch();
      Reflect.set(saveApp.get(Clock), 'now', () => Date.UTC(2026, 11, 1, 23, 30));
      const res = await dropNote({ action: 'apply', targets: ['scratch.note'] });
      expect(res.status).toBe(200);
      const sql = await lastMigration();
      expect(sql).toMatch(/-- Discards scratch\.note: owner \d+, 2026-12-01, schema save/);
      expect(sql).toMatch(/DROP COLUMN/i);
      await expectGeneratorsPass();
    });

    it('takes the UTC date of the server clock just after midnight', async () => {
      await createScratch();
      Reflect.set(saveApp.get(Clock), 'now', () => Date.UTC(2026, 11, 2, 0, 30));
      expect((await dropNote({ action: 'apply', targets: ['scratch.note'] })).status).toBe(200);
      expect(await lastMigration()).toContain(', 2026-12-02, schema save');
    });

    it('writes the kept snapshot and no migration for schema-only, and both generators pass', async () => {
      await createScratch();
      const before = await migrationsOf();
      const res = await dropNote({ action: 'schema-only', targets: ['scratch.note'] });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({ migration: null });
      expect(await migrationsOf()).toEqual(before);
      const snapshot = await readFile(join(contentDir, 'migrations', 'snapshot.json'), 'utf8');
      expect(snapshot).toContain('"kept"');
      await expectGeneratorsPass();
    });

    it('writes a value check for a removed enumeration option, with no confirmation (CM-19)', async () => {
      const withOptions = (...options: string[]) =>
        scratch([TITLE, { name: 'size', type: 'enumeration', options }]);
      const created = await ownerSave({ definition: withOptions('s', 'm'), mode: 'create' });
      expect(created.status).toBe(200);
      const res = await ownerSave({ definition: withOptions('s'), mode: 'update' });
      expect(res.status).toBe(200);
      expect(res.body).toMatchObject({
        migration: expect.stringMatching(/_scratch_update\.sql$/) as string,
      });
      expect(await lastMigration()).toContain('-- Value check scratch.size: ["s"]');
      await expectGeneratorsPass();
    });

    it('ignores a confirmation when the plan deletes nothing, and leaks no path or definition', async () => {
      const res = await ownerSave({
        definition: scratch([TITLE]),
        mode: 'create',
        destructive: { action: 'apply', targets: ['scratch.note'] },
      });
      expect(res.status).toBe(200);
      expect(await lastMigration()).not.toMatch(/Discards|Kept/);
      const refused = await ownerSave({ definition: scratch([TITLE, NOTE]), mode: 'create' });
      expect(JSON.stringify(refused.body)).not.toContain(tempRoot);
    });
  });

  describe('delete a type (SB-24)', () => {
    beforeEach(useFreshSaveApp);
    afterEach(() => saveApp.close());

    const remove = (body: unknown, token: string | undefined = ownerToken, app = saveApp) =>
      request(app.getHttpServer())
        .post(SCHEMA_DELETE)
        .set(headers(token))
        .send(body as object);
    const createScratch = async () => {
      const res = await ownerSave({ definition: newDefinition('scratch'), mode: 'create' });
      expect(res.status).toBe(200);
    };
    const schemaNames = () => readdir(join(contentDir, 'schemas'));

    it('is owner only and off with the switch, before the body is read', async () => {
      const anonymous = await request(saveApp.getHttpServer()).post(SCHEMA_DELETE).send({});
      expect(anonymous.status).toBe(401);
      for (const role of ['admin', 'editor', 'guest']) {
        expect((await remove({}, tokens[role])).status).toBe(403);
      }
      const off = await remove({}, ownerToken, appOff);
      expect(off.status).toBe(404);
      expect(off.body).toMatchObject({ errorCode: 'SCHEMA_SAVE_OFF' });
    });

    it.each([
      ['no slug', {}],
      ['a path as slug', { slug: '../migrations' }],
      ['an unknown key', { slug: 'scratch', mode: 'delete' }],
      ['empty targets', { slug: 'scratch', destructive: { action: 'apply', targets: [] } }],
    ])('answers 400 and writes nothing for %s', async (_label, body) => {
      const before = await listing(contentDir);
      expect((await remove(body)).status).toBe(400);
      expect(await listing(contentDir)).toEqual(before);
    });

    it('asks with the tables first, then drops them and leaves both generators passing', async () => {
      await createScratch();
      const before = await listing(contentDir);
      const asked = await remove({ slug: 'scratch' });
      expect(asked.status).toBe(409);
      expect(asked.body).toMatchObject({
        errorCode: 'SCHEMA_SAVE_DESTRUCTIVE',
        details: { changes: [{ target: 'scratch', kind: 'drop-table' }], schemaOnlyAllowed: true },
      });
      const stale = { action: 'apply', targets: ['scratch', 'other'] };
      expect((await remove({ slug: 'scratch', destructive: stale })).status).toBe(409);
      expect(await listing(contentDir)).toEqual(before);

      const destructive = { action: 'apply', targets: ['scratch'] };
      const done = await remove({ slug: 'scratch', destructive });
      expect(done.status).toBe(200);
      const { migration } = done.body as { migration: string };
      expect(migration).toMatch(/_scratch_delete\.sql$/);
      const sql = await readFile(join(contentDir, 'migrations', migration), 'utf8');
      expect(sql).toContain('DROP TABLE "content"."scratch"');
      expect(await schemaNames()).not.toContain('scratch');
      await expectGeneratorsPass();
      expect((await remove({ slug: 'scratch' })).status).toBe(404);
    });

    it('keeps the tables on schema-only: no migration file, and a new create may drop them', async () => {
      await createScratch();
      const names = await readdir(join(contentDir, 'migrations'));
      const destructive = { action: 'schema-only', targets: ['scratch'] };
      const done = await remove({ slug: 'scratch', destructive });
      expect(done.body).toMatchObject({ migration: null });
      expect(await readdir(join(contentDir, 'migrations'))).toEqual(names);
      await expectGeneratorsPass();

      const again = await ownerSave({ definition: newDefinition('scratch'), mode: 'create' });
      expect(again.status).toBe(409);
      expect(again.body).toMatchObject({ details: { changes: [{ kind: 'drop-kept' }] } });
    });

    it('answers 500 with no path and brings the type back when a write fails', async () => {
      await createScratch();
      const before = await listing(contentDir);
      folder.shouldFailNextWrite = true;
      const destructive = { action: 'apply', targets: ['scratch'] };
      const res = await remove({ slug: 'scratch', destructive });
      expect(res.status).toBe(500);
      expect(JSON.stringify(res.body)).not.toContain(tempRoot);
      expect(await listing(contentDir)).toEqual(before);
    });
  });

  describe('switch on, second group', () => {
    beforeAll(useFreshSaveApp);
    afterAll(() => saveApp.close());

    it('answers 422 for the reserved slug schema-save', async () => {
      const res = await ownerSave({ definition: newDefinition('schema-save'), mode: 'create' });
      expect(res.status).toBe(422);
      expect(res.body).toMatchObject({ errorCode: 'SCHEMA_INVALID' });
    });

    it('answers 400 for a malformed body and for an unknown key', async () => {
      expect((await ownerSave({ mode: 'create' })).status).toBe(400);
      expect(
        (await ownerSave({ definition: newDefinition('page'), mode: 'create', extra: 1 })).status,
      ).toBe(400);
    });

    it('answers 500 SCHEMA_SAVE_FAILED with no path and leaves every file as before', async () => {
      const before = await listing(contentDir);
      folder.shouldFailNextWrite = true;
      const res = await ownerSave({ definition: newDefinition('page'), mode: 'create' });
      expect(res.status).toBe(500);
      expect(res.body).toMatchObject({ errorCode: 'SCHEMA_SAVE_FAILED' });
      expect(JSON.stringify(res.body)).not.toContain(tempRoot);
      expect(await listing(contentDir)).toEqual(before);
    });

    it('answers one of two simultaneous saves with 409 SCHEMA_SAVE_BUSY', async () => {
      const results = await Promise.all([
        ownerSave({ definition: newDefinition('page-a'), mode: 'create' }),
        ownerSave({ definition: newDefinition('page-b'), mode: 'create' }),
      ]);
      const statuses = results.map(({ status }) => status).sort();
      expect(statuses).toEqual([200, 409]);
      const busy = results.find(({ status }) => status === 409);
      expect(busy?.body).toMatchObject({ errorCode: 'SCHEMA_SAVE_BUSY' });
    });
  });

  describe('switch on, throttle', () => {
    beforeAll(useFreshSaveApp);
    afterAll(() => saveApp.close());

    it('answers 429 once the owner passes ten saves in a minute, with no path in any body', async () => {
      const bodies: unknown[] = [];
      let last = 0;
      for (let call = 0; call <= SAVES_PER_MINUTE; call += 1) {
        const res = await ownerSave({ definition: newDefinition('page'), mode: 'update' });
        bodies.push(res.body);
        last = res.status;
      }
      expect(last).toBe(429);
      expect(JSON.stringify(bodies)).not.toContain(tempRoot);
    });
  });

  describe('schema files, throttle', () => {
    beforeAll(useFreshSaveApp);
    afterAll(() => saveApp.close());

    it('answers 429 on the 61st read across both routes while a save is not throttled by them', async () => {
      let last = 0;
      for (let call = 0; call <= FILE_READS_PER_MINUTE; call += 1) {
        const res = await getFiles(saveApp, ownerToken, call % 2 ? 'article' : undefined);
        last = res.status;
      }
      expect(last).toBe(429);
      const created = await ownerSave({
        definition: newDefinition('after-throttle'),
        mode: 'create',
      });
      expect(created.status).toBe(200);
    });
  });
});
