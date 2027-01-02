import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Client } from 'pg';

import { schemaFilePath } from '../../src/modules/content-engine/adapters/MigrationFiles.adapter';
import { runContentMigrations } from '../../src/modules/content-engine/adapters/MigrationRunner.adapter';
import { createMigrationDb } from '../../src/modules/content-engine/cli/ContentEngineCli.setup';
import {
  checkContentMigrations,
  generateContentMigration,
  type GenerateOptions,
} from '../../src/modules/content-engine/cli/ContentGenerate.command';
import type { FieldDefinition } from '../../src/modules/content-engine/domain/DefinitionSchema.rules';
import { startPostgres, type TestPostgres } from '../fixtures/Postgres.fixture';

const SECRET = 'secret-old-value';
const MAX_NAMED_DOCUMENTS = 10;
const UUID_PATTERN = /[0-9a-f]{8}-[0-9a-f-]{27}/g;

const size = (...options: string[]): FieldDefinition => ({
  name: 'size',
  type: 'enumeration',
  options,
});
const TITLE: FieldDefinition = { name: 'title', type: 'text' };
/** The field inside three component levels. */
const nested = (field: FieldDefinition): FieldDefinition[] =>
  ['deep', 'middle', 'upper'].reduce<FieldDefinition[]>(
    (fields, name) => [{ name, type: 'component', component: name, repeatable: true, fields }],
    [field],
  );

describe('value checks of enumeration columns (CM-19; Postgres 17 via Testcontainers)', () => {
  let postgres: TestPostgres;
  const cleanup: string[] = [];

  beforeAll(async () => {
    postgres = await startPostgres();
  });

  afterAll(async () => {
    await Promise.all(cleanup.map((dir) => rm(dir, { recursive: true, force: true })));
    await postgres?.stop();
  });

  async function queryAt<T extends object>(url: string, text: string, values: unknown[] = []) {
    const client = new Client({ connectionString: url });
    await client.connect();
    try {
      return (await client.query<T>(text, values)).rows;
    } finally {
      await client.end();
    }
  }

  /** A database migrated to one `post` type with these fields. */
  async function migratedWith(fields: FieldDefinition[]) {
    const root = await mkdtemp(join(tmpdir(), 'abyss-enum-'));
    cleanup.push(root);
    const schemasDir = join(root, 'schemas');
    const migrationsDir = join(root, 'migrations');
    await mkdir(join(schemasDir, 'post'), { recursive: true });
    const database = `t_${randomUUID().replace(/-/g, '')}`;
    await queryAt(postgres.getConnectionUri(), `CREATE DATABASE "${database}"`);
    const url = new URL(postgres.getConnectionUri());
    url.pathname = `/${database}`;

    const options: GenerateOptions = {
      schemasDir,
      migrationsDir,
      label: 'test',
      allowDestructive: false,
      dryRun: false,
    };
    const world = {
      query: <T extends object>(text: string, values?: unknown[]) =>
        queryAt<T>(url.toString(), text, values),
      async change(next: FieldDefinition[], overrides: Partial<GenerateOptions> = {}) {
        const definition = {
          slug: 'post',
          displayName: 'Post',
          kind: 'collection',
          draftAndPublish: true,
          fields: next,
        };
        await writeFile(schemaFilePath(schemasDir, 'post'), JSON.stringify(definition));
        return generateContentMigration({ ...options, ...overrides });
      },
      check: () => checkContentMigrations(options),
      async dataStep(sql: string) {
        const dataStepFile = join(root, 'step.sql');
        await writeFile(dataStepFile, sql);
        return { dataStepFile };
      },
      async migrate() {
        const db = createMigrationDb(url.toString());
        try {
          return await runContentMigrations(db, migrationsDir);
        } finally {
          await db.destroy();
        }
      },
      async failure(): Promise<string> {
        const error: unknown = await world.migrate().then(
          () => undefined,
          (cause: unknown) => cause,
        );
        expect(error).toBeInstanceOf(Error);
        expect(JSON.stringify({ ...(error as Error) })).not.toContain(SECRET);
        return (error as Error).message;
      },
      async insert(value: string | number | null, isPublished = false): Promise<string> {
        const documentId = randomUUID();
        await world.query(
          'INSERT INTO content.post (document_id, published_at, size) VALUES ($1, $2, $3)',
          [documentId, isPublished ? new Date() : null, value],
        );
        return documentId;
      },
      state: () =>
        world.query(
          'SELECT name, NULL AS definition_hash FROM content._migrations UNION ALL SELECT slug, definition_hash FROM content._content_types ORDER BY 1',
        ),
    };
    await world.change(fields);
    await world.migrate();
    return world;
  }

  it('stops on a removed value, names the document and no value, and changes nothing', async () => {
    const world = await migratedWith([size('s', SECRET)]);
    await world.insert('s');
    const documentId = await world.insert(SECRET);
    const before = await world.state();
    const written = await world.change([size('s'), TITLE]);
    expect(written).toMatchObject({ status: 'written', fileName: '0002_test.sql' });

    const message = await world.failure();
    expect(message).toContain(`post.size: 1 row(s) in 1 document(s): ${documentId}`);
    expect(message).not.toContain(SECRET);
    expect(await world.state()).toEqual(before);
    const columns = await world.query(
      "SELECT 1 FROM information_schema.columns WHERE table_schema = 'content' AND table_name = 'post' AND column_name = 'title'",
    );
    expect(columns).toEqual([]);

    await world.query("UPDATE content.post SET size = 's' WHERE document_id = $1", [documentId]);
    await expect(world.migrate()).resolves.toMatchObject({ applied: ['0002_test.sql'] });
    await expect(world.check()).resolves.toEqual({ status: 'no-changes' });
  });

  it('passes on no rows, NULL and an empty text', async () => {
    const empty = await migratedWith([size('s', 'm')]);
    await empty.change([size('s')]);
    await expect(empty.migrate()).resolves.toMatchObject({ applied: ['0002_test.sql'] });

    const blank = await migratedWith([{ name: 'size', type: 'text' }]);
    await blank.insert(null);
    await blank.insert('');
    await blank.change([size('s')]);
    await expect(blank.migrate()).resolves.toMatchObject({ applied: ['0002_test.sql'] });
  });

  it('finds a value only the published row holds', async () => {
    const world = await migratedWith([size('s', 'm')]);
    const documentId = await world.insert('m', true);
    await world.query("INSERT INTO content.post (document_id, size) VALUES ($1, 's')", [
      documentId,
    ]);
    await world.change([size('s')]);
    await expect(world.failure()).resolves.toContain(`1 row(s) in 1 document(s): ${documentId}`);
  });

  it('finds a value three components deep and names the root document', async () => {
    const world = await migratedWith(nested(size('s', 'm')));
    const documentId = randomUUID();
    await world.query('INSERT INTO content.post (document_id) VALUES ($1)', [documentId]);
    const path = ['post', 'post__upper', 'post__upper__middle', 'post__upper__middle__deep'];
    for (const [index, table] of path.slice(1).entries()) {
      await world.query(
        `INSERT INTO content.${table} (component_uid, parent_id) SELECT gen_random_uuid(), id FROM content.${path[index]}`,
      );
    }
    await world.query("UPDATE content.post__upper__middle__deep SET size = 'm'");
    await world.change(nested(size('s')));
    await expect(world.failure()).resolves.toContain(
      `post__upper__middle__deep.size: 1 row(s) in 1 document(s): ${documentId}`,
    );
  });

  it('names at most ten documents and reports every column at once', async () => {
    const other = (...options: string[]): FieldDefinition => ({
      ...size(...options),
      name: 'tone',
    });
    const world = await migratedWith([size('s', 'm'), other('a', 'b')]);
    for (let index = 0; index <= MAX_NAMED_DOCUMENTS; index += 1) await world.insert('m');
    await world.query("UPDATE content.post SET tone = 'b' WHERE id = 1");
    await world.change([size('s'), other('a')]);
    const message = await world.failure();
    const [sizes = '', tones = ''] = message.split('; ');
    expect(sizes).toContain('post.size: 11 row(s) in 11 document(s)');
    expect(sizes.match(UUID_PATTERN)).toHaveLength(MAX_NAMED_DOCUMENTS);
    expect(sizes).toMatch(/, \.\.\.$/);
    expect(tones).toContain('post.tone: 1 row(s)');
  });

  it('runs after a data step: mapped values pass, a new column filled wrongly stops', async () => {
    const mapped = await migratedWith([size('s', 'm')]);
    await mapped.insert('m');
    await mapped.change(
      [size('s')],
      await mapped.dataStep("UPDATE content.post SET size = 's' WHERE size = 'm';"),
    );
    await expect(mapped.migrate()).resolves.toMatchObject({ applied: ['0002_test.sql'] });

    const filled = await migratedWith([TITLE]);
    await filled.query('INSERT INTO content.post (document_id) VALUES (gen_random_uuid())');
    await filled.change(
      [TITLE, size('s')],
      await filled.dataStep("UPDATE content.post SET size = 'wrong';"),
    );
    await expect(filled.failure()).resolves.toContain('post.size: 1 row(s)');
  });

  it.each([
    ['text', 'one', 'two'],
    ['integer', 1, 2],
  ] as const)('checks a %s field that becomes an enumeration', async (type, kept, wrong) => {
    const world = await migratedWith([{ name: 'size', type }]);
    await world.insert(kept);
    await world.insert(wrong);
    await world.change([size(String(kept))], { allowDestructive: true });
    await expect(world.failure()).resolves.toContain('post.size: 1 row(s)');
    await world.query('UPDATE content.post SET size = $1', [kept]);
    await expect(world.migrate()).resolves.toMatchObject({ applied: ['0002_test.sql'] });
  });

  it('compares options with quotes, dollar signs, line breaks and other scripts exactly', async () => {
    const odd = [
      "it's",
      "'; DROP TABLE content.post; --",
      '$value_check$; DROP TABLE content.post;',
      '$$',
      'back\\slash',
      '100%',
      'two\nlines',
      'đỏ 😀',
    ];
    const world = await migratedWith([size(...odd, 'gone')]);
    for (const option of odd) await world.insert(option);
    await world.change([size(...odd)]);
    await expect(world.migrate()).resolves.toMatchObject({ applied: ['0002_test.sql'] });
    await expect(world.query('SELECT 1 FROM content.post')).resolves.toHaveLength(odd.length);

    await world.change([size(...odd.slice(1))]);
    await expect(world.failure()).resolves.toContain('post.size: 1 row(s)');
  });
});
