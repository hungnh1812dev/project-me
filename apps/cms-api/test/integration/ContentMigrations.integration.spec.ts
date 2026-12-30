import { randomUUID } from 'node:crypto';
import {
  appendFile,
  copyFile,
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Client } from 'pg';

import {
  DEFAULT_CONTENT_PATHS,
  schemaFilePath,
} from '../../src/modules/content-engine/adapters/MigrationFiles.adapter';
import { runContentMigrations } from '../../src/modules/content-engine/adapters/MigrationRunner.adapter';
import { createMigrationDb } from '../../src/modules/content-engine/cli/ContentEngineCli.setup';
import {
  DestructiveChangeError,
  generateContentMigration,
  type GenerateOptions,
} from '../../src/modules/content-engine/cli/ContentGenerate.command';
import { frozenSchemaFile } from '../fixtures/ContentRegistry.fixture';
import { startPostgres, type TestPostgres } from '../fixtures/Postgres.fixture';

const PAGE_CV_A = 'page-cv-a';

interface Workspace {
  schemasDir: string;
  migrationsDir: string;
  databaseUrl: string;
}

describe('content:generate + content:migrate (Postgres 17 via Testcontainers)', () => {
  let postgres: TestPostgres;
  const cleanup: string[] = [];

  beforeAll(async () => {
    postgres = await startPostgres();
  });

  afterAll(async () => {
    await Promise.all(cleanup.map((dir) => rm(dir, { recursive: true, force: true })));
    await postgres?.stop();
  });

  async function query<T extends object>(
    databaseUrl: string,
    text: string,
    values: unknown[] = [],
  ): Promise<T[]> {
    const client = new Client({ connectionString: databaseUrl });
    await client.connect();
    try {
      return (await client.query<T>(text, values)).rows;
    } finally {
      await client.end();
    }
  }

  /** Fresh database + temp folders holding a copy of page-cv-a.json. */
  async function workspace(): Promise<Workspace> {
    const root = await mkdtemp(join(tmpdir(), 'abyss-content-'));
    cleanup.push(root);
    const schemasDir = join(root, 'schemas');
    await mkdir(schemasDir);
    await mkdir(join(schemasDir, PAGE_CV_A));
    await copyFile(frozenSchemaFile(PAGE_CV_A), schemaFilePath(schemasDir, PAGE_CV_A));

    const database = `t_${randomUUID().replace(/-/g, '')}`;
    await query(postgres.getConnectionUri(), `CREATE DATABASE "${database}"`);
    const url = new URL(postgres.getConnectionUri());
    url.pathname = `/${database}`;
    return {
      schemasDir,
      migrationsDir: join(root, 'migrations'),
      databaseUrl: url.toString(),
    };
  }

  function generate(ws: Workspace, overrides: Partial<GenerateOptions> = {}) {
    return generateContentMigration({
      schemasDir: ws.schemasDir,
      migrationsDir: ws.migrationsDir,
      label: 'test',
      allowDestructive: false,
      dryRun: false,
      ...overrides,
    });
  }

  async function migrate(ws: Workspace) {
    const db = createMigrationDb(ws.databaseUrl);
    try {
      return await runContentMigrations(db, ws.migrationsDir);
    } finally {
      await db.destroy();
    }
  }

  async function contentTables(ws: Workspace): Promise<string[]> {
    const rows = await query<{ table_name: string }>(
      ws.databaseUrl,
      `SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'content' AND table_name NOT LIKE '\\_%'
       ORDER BY table_name`,
    );
    return rows.map((row) => row.table_name);
  }

  async function columns(ws: Workspace, table: string) {
    return query<{ column_name: string; data_type: string }>(
      ws.databaseUrl,
      `SELECT column_name, data_type FROM information_schema.columns
       WHERE table_schema = 'content' AND table_name = $1`,
      [table],
    );
  }

  async function editPageCvA(
    ws: Workspace,
    edit: (definition: { fields: Record<string, unknown>[] }) => void,
  ): Promise<void> {
    const file = schemaFilePath(ws.schemasDir, PAGE_CV_A);
    const definition = JSON.parse(await readFile(file, 'utf8')) as {
      fields: Record<string, unknown>[];
    };
    edit(definition);
    await writeFile(file, JSON.stringify(definition));
  }

  it('page-cv-a produces exactly its 8 tables (criterion 16)', async () => {
    const ws = await workspace();
    expect(await generate(ws)).toMatchObject({
      status: 'written',
      fileName: '0001_test.sql',
    });
    expect(await migrate(ws)).toEqual({
      applied: ['0001_test.sql'],
      upserted: ['page-cv-a'],
      removed: [],
    });

    expect(await contentTables(ws)).toEqual([
      'page_cv_a',
      'page_cv_a__education',
      'page_cv_a__experience',
      'page_cv_a__experience__role',
      'page_cv_a__language',
      'page_cv_a__project',
      'page_cv_a__reference',
      'page_cv_a__skill',
    ]);

    const [row] = await query<{
      slug: string;
      kind: string;
      draft_and_publish: boolean;
      definition_hash: string;
    }>(
      ws.databaseUrl,
      'SELECT slug, kind, draft_and_publish, definition_hash FROM content._content_types',
    );
    const snapshot = JSON.parse(
      await readFile(join(ws.migrationsDir, 'snapshot.json'), 'utf8'),
    ) as { contentTypes: Record<string, { hash: string }> };
    expect(row).toEqual({
      slug: 'page-cv-a',
      kind: 'collection',
      draft_and_publish: true,
      definition_hash: snapshot.contentTypes['page-cv-a']?.hash,
    });
  });

  it('enforces the draft/published partial unique indexes and cascades components', async () => {
    const ws = await workspace();
    await generate(ws);
    await migrate(ws);
    const documentId = randomUUID();
    const insertRoot = `INSERT INTO content.page_cv_a (document_id, published_at) VALUES ($1, $2) RETURNING id`;

    const [draft] = await query<{ id: number }>(ws.databaseUrl, insertRoot, [documentId, null]);
    await query(ws.databaseUrl, insertRoot, [documentId, new Date()]);
    await expect(query(ws.databaseUrl, insertRoot, [documentId, null])).rejects.toThrow(
      /page_cv_a_draft_uq/,
    );
    await expect(query(ws.databaseUrl, insertRoot, [documentId, new Date()])).rejects.toThrow(
      /page_cv_a_published_uq/,
    );

    const [experience] = await query<{ id: number }>(
      ws.databaseUrl,
      `INSERT INTO content.page_cv_a__experience (component_uid, parent_id) VALUES ($1, $2) RETURNING id`,
      [randomUUID(), draft?.id],
    );
    await query(
      ws.databaseUrl,
      `INSERT INTO content.page_cv_a__experience__role (component_uid, parent_id) VALUES ($1, $2)`,
      [randomUUID(), experience?.id],
    );
    await query(ws.databaseUrl, 'DELETE FROM content.page_cv_a WHERE id = $1', [draft?.id]);
    const [left] = await query<{ count: string }>(
      ws.databaseUrl,
      'SELECT count(*) FROM content.page_cv_a__experience__role',
    );
    expect(left?.count).toBe('0');
  });

  it('is a no-op when generate and migrate run again', async () => {
    const ws = await workspace();
    await generate(ws);
    await migrate(ws);
    const tablesBefore = await contentTables(ws);

    expect(await generate(ws)).toEqual({ status: 'no-changes' });
    expect(await readdir(ws.migrationsDir)).toEqual(['0001_test.sql', 'snapshot.json']);
    expect(await migrate(ws)).toEqual({
      applied: [],
      upserted: [],
      removed: [],
    });
    expect(await contentTables(ws)).toEqual(tablesBefore);
  });

  it('adds a field additively without the flag', async () => {
    const ws = await workspace();
    await generate(ws);
    await migrate(ws);
    await editPageCvA(ws, (definition) => {
      definition.fields.push({ name: 'githubUrl', type: 'string' });
    });

    expect(await generate(ws)).toMatchObject({
      status: 'written',
      fileName: '0002_test.sql',
    });
    expect(await migrate(ws)).toMatchObject({
      applied: ['0002_test.sql'],
      upserted: ['page-cv-a'],
    });
    expect(await columns(ws, 'page_cv_a')).toContainEqual({
      column_name: 'github_url',
      data_type: 'text',
    });
  });

  it('stores a changed displayName from the snapshot alone, with no migration file (CM-17)', async () => {
    const ws = await workspace();
    await generate(ws);
    await migrate(ws);
    const tablesBefore = await contentTables(ws);
    const file = schemaFilePath(ws.schemasDir, PAGE_CV_A);
    const definition = JSON.parse(await readFile(file, 'utf8')) as Record<string, unknown>;
    await writeFile(file, JSON.stringify({ ...definition, displayName: 'Renamed Page CV' }));

    expect(await generate(ws)).toMatchObject({ status: 'written', fileName: null });
    expect(await generate(ws)).toEqual({ status: 'no-changes' });
    expect(await readdir(ws.migrationsDir)).toEqual(['0001_test.sql', 'snapshot.json']);
    expect(await migrate(ws)).toMatchObject({
      applied: [],
      upserted: ['page-cv-a'],
    });

    expect(await contentTables(ws)).toEqual(tablesBefore);
    const [row] = await query<{ definition: { displayName: string } }>(
      ws.databaseUrl,
      'SELECT definition FROM content._content_types',
    );
    expect(row?.definition.displayName).toBe('Renamed Page CV');
  });

  it('refuses a dropped field without --allow-destructive, applies it with', async () => {
    const ws = await workspace();
    await generate(ws);
    await migrate(ws);
    await editPageCvA(ws, (definition) => {
      definition.fields = definition.fields.filter((field) => field.name !== 'summary');
    });

    const refused = generate(ws);
    await expect(refused).rejects.toBeInstanceOf(DestructiveChangeError);
    await expect(refused).rejects.toThrow(/Drop column page_cv_a\.summary/);
    await expect(refused).rejects.toThrow(/--allow-destructive/);
    expect(await readdir(ws.migrationsDir)).toEqual(['0001_test.sql', 'snapshot.json']);

    const dryRun = await generate(ws, { dryRun: true });
    expect(dryRun).toMatchObject({ status: 'dry-run' });
    expect(await readdir(ws.migrationsDir)).toHaveLength(2);

    expect(await generate(ws, { allowDestructive: true })).toMatchObject({
      status: 'written',
    });
    await migrate(ws);
    const names = (await columns(ws, 'page_cv_a')).map((c) => c.column_name);
    expect(names).not.toContain('summary');
  });

  describe('data step', () => {
    async function renamePositionToJobTitle(ws: Workspace): Promise<void> {
      await generate(ws);
      await migrate(ws);
      await query(
        ws.databaseUrl,
        `INSERT INTO content.page_cv_a (document_id, position) VALUES ($1, 'Staff Engineer'), ($2, 'Lead')`,
        [randomUUID(), randomUUID()],
      );
      await editPageCvA(ws, (definition) => {
        const position = definition.fields.find((field) => field.name === 'position');
        if (position) position.name = 'jobTitle';
      });
    }

    async function appliedMigrations(ws: Workspace): Promise<string[]> {
      const rows = await query<{ name: string }>(
        ws.databaseUrl,
        'SELECT name FROM content._migrations ORDER BY name',
      );
      return rows.map((row) => row.name);
    }

    it('keeps the values of a renamed field without --allow-destructive', async () => {
      const ws = await workspace();
      await renamePositionToJobTitle(ws);
      const dataStepFile = join(ws.migrationsDir, '..', 'step.sql');
      await writeFile(
        dataStepFile,
        [
          '-- carries page_cv_a.position',
          'UPDATE content.page_cv_a SET job_title = position;',
        ].join('\n'),
      );

      await expect(generate(ws)).rejects.toBeInstanceOf(DestructiveChangeError);
      expect(await generate(ws, { dataStepFile })).toMatchObject({ status: 'written' });
      await migrate(ws);

      const rows = await query<{ job_title: string }>(
        ws.databaseUrl,
        'SELECT job_title FROM content.page_cv_a ORDER BY job_title',
      );
      expect(rows.map((row) => row.job_title)).toEqual(['Lead', 'Staff Engineer']);
      const names = (await columns(ws, 'page_cv_a')).map((c) => c.column_name);
      expect(names).not.toContain('position');
    });

    it('rolls back the whole run when the data step raises', async () => {
      const ws = await workspace();
      await renamePositionToJobTitle(ws);
      const dataStepFile = join(ws.migrationsDir, '..', 'step.sql');
      await writeFile(
        dataStepFile,
        [
          '-- carries page_cv_a.position',
          "DO $$ BEGIN RAISE EXCEPTION 'data step failed on purpose'; END $$;",
        ].join('\n'),
      );
      await generate(ws, { dataStepFile });

      await expect(migrate(ws)).rejects.toThrow(/data step failed on purpose/);

      const names = (await columns(ws, 'page_cv_a')).map((c) => c.column_name);
      expect(names).toContain('position');
      expect(names).not.toContain('job_title');
      expect(await appliedMigrations(ws)).toEqual(['0001_test.sql']);
    });
  });

  it('refuses a type change without the flag, casts existing data with it', async () => {
    const ws = await workspace();
    await generate(ws);
    await migrate(ws);
    await query(
      ws.databaseUrl,
      `INSERT INTO content.page_cv_a (document_id, is_main) VALUES ($1, true)`,
      [randomUUID()],
    );
    await editPageCvA(ws, (definition) => {
      const isMain = definition.fields.find((field) => field.name === 'isMain');
      if (isMain) isMain.type = 'string';
    });

    await expect(generate(ws)).rejects.toThrow(
      /Change type of page_cv_a\.is_main from boolean to text/,
    );
    await generate(ws, { allowDestructive: true });
    await migrate(ws);
    expect(await columns(ws, 'page_cv_a')).toContainEqual({
      column_name: 'is_main',
      data_type: 'text',
    });
    const [row] = await query<{ is_main: string }>(
      ws.databaseUrl,
      'SELECT is_main FROM content.page_cv_a',
    );
    expect(row?.is_main).toBe('true');
  });

  it('renames component tables with their rows, constraints and indexes', async () => {
    const ws = await workspace();
    await rm(join(ws.schemasDir, PAGE_CV_A), { recursive: true });
    const definition = (parent: string, child: string) => ({
      slug: 'rename-demo',
      displayName: 'Rename demo',
      kind: 'collection',
      draftAndPublish: false,
      fields: [
        { name: 'title', type: 'text' },
        {
          name: 'parts',
          type: 'component',
          component: parent,
          repeatable: true,
          fields: [
            { name: 'label', type: 'text' },
            {
              name: 'items',
              type: 'component',
              component: child,
              repeatable: true,
              fields: [{ name: 'value', type: 'text' }],
            },
          ],
        },
      ],
    });
    const write = async (parent: string, child: string) => {
      await mkdir(join(ws.schemasDir, 'rename-demo'), { recursive: true });
      await writeFile(
        schemaFilePath(ws.schemasDir, 'rename-demo'),
        JSON.stringify(definition(parent, child)),
      );
    };

    await write('parts', 'entries');
    await generate(ws);
    await migrate(ws);
    expect(await contentTables(ws)).toEqual([
      'rename_demo',
      'rename_demo__parts',
      'rename_demo__parts__entries',
    ]);

    const [root] = await query<{ id: number }>(
      ws.databaseUrl,
      `INSERT INTO content.rename_demo (document_id, title) VALUES (gen_random_uuid(), 'a') RETURNING id`,
    );
    const [group] = await query<{ id: number }>(
      ws.databaseUrl,
      `INSERT INTO content.rename_demo__parts (component_uid, parent_id, label)
       VALUES (gen_random_uuid(), $1, 'g') RETURNING id`,
      [root?.id],
    );
    await query(
      ws.databaseUrl,
      `INSERT INTO content.rename_demo__parts__entries (component_uid, parent_id, value)
       VALUES (gen_random_uuid(), $1, 'v')`,
      [group?.id],
    );

    await write('part', 'entry');
    const written = await generate(ws);
    expect(written).toMatchObject({ status: 'written' });
    await migrate(ws);

    expect(await contentTables(ws)).toEqual([
      'rename_demo',
      'rename_demo__part',
      'rename_demo__part__entry',
    ]);
    const labels = await query<{ label: string; value: string }>(
      ws.databaseUrl,
      `SELECT g.label, i.value FROM content.rename_demo__part g
       JOIN content.rename_demo__part__entry i ON i.parent_id = g.id`,
    );
    expect(labels).toEqual([{ label: 'g', value: 'v' }]);

    const names = await query<{ name: string }>(
      ws.databaseUrl,
      `SELECT conname AS name FROM pg_constraint
       WHERE connamespace = 'content'::regnamespace AND conrelid::regclass::text LIKE '%rename_demo__part%'
       UNION ALL SELECT indexname FROM pg_indexes
       WHERE schemaname = 'content' AND tablename LIKE 'rename_demo__part%'`,
    );
    expect(names.map((row) => row.name).filter((name) => name.includes('parts'))).toEqual([]);
    expect(names.map((row) => row.name)).toEqual(
      expect.arrayContaining([
        'rename_demo__part_pk',
        'rename_demo__part_parent_fk',
        'rename_demo__part__entry_parent_fk',
        'rename_demo__part__entry_parent_idx',
      ]),
    );

    await query(ws.databaseUrl, 'DELETE FROM content.rename_demo WHERE id = $1', [root?.id]);
    expect(
      await query(ws.databaseUrl, 'SELECT 1 FROM content.rename_demo__part__entry'),
    ).toHaveLength(0);
  });

  it('serialises concurrent migrate runs with the advisory lock', async () => {
    const ws = await workspace();
    await generate(ws);

    const results = await Promise.all([migrate(ws), migrate(ws), migrate(ws)]);
    const applied = results.flatMap((result) => result.applied);
    expect(applied).toEqual(['0001_test.sql']);
    expect(await contentTables(ws)).toHaveLength(8);
    const rows = await query(ws.databaseUrl, 'SELECT name FROM content._migrations');
    expect(rows).toHaveLength(1);
  });

  it('refuses to run when an applied migration was edited', async () => {
    const ws = await workspace();
    await generate(ws);
    await migrate(ws);
    await appendFile(join(ws.migrationsDir, '0001_test.sql'), '-- edited\n');

    await expect(migrate(ws)).rejects.toThrow(/checksum mismatch/);
  });

  it('rolls back everything when a migration fails', async () => {
    const ws = await workspace();
    await generate(ws);
    await writeFile(
      join(ws.migrationsDir, '0002_broken.sql'),
      'SELECT * FROM content.does_not_exist;\n',
    );

    await expect(migrate(ws)).rejects.toThrow(/does_not_exist/);
    const [schema] = await query<{ count: string }>(
      ws.databaseUrl,
      `SELECT count(*) FROM information_schema.schemata WHERE schema_name = 'content'`,
    );
    expect(schema?.count).toBe('0');
  });

  it('0022 (page-cv-b) applies on a database at 0021 and keeps the page-cv-a and cv-common-text rows', async () => {
    const root = await mkdtemp(join(tmpdir(), 'abyss-content-'));
    cleanup.push(root);
    const migrationsDir = join(root, 'migrations');
    await mkdir(migrationsDir);
    const files = (await readdir(DEFAULT_CONTENT_PATHS.migrationsDir)).filter((file) =>
      file.endsWith('.sql'),
    );
    const upTo0021 = files.filter((file) => file < '0022');
    expect(files.some((file) => file.startsWith('0022_page_cv_b'))).toBe(true);
    for (const file of upTo0021) {
      await copyFile(join(DEFAULT_CONTENT_PATHS.migrationsDir, file), join(migrationsDir, file));
    }
    await copyFile(
      join(DEFAULT_CONTENT_PATHS.migrationsDir, 'snapshot.json'),
      join(migrationsDir, 'snapshot.json'),
    );

    const database = `t_${randomUUID().replace(/-/g, '')}`;
    await query(postgres.getConnectionUri(), `CREATE DATABASE "${database}"`);
    const url = new URL(postgres.getConnectionUri());
    url.pathname = `/${database}`;
    const ws: Workspace = {
      schemasDir: DEFAULT_CONTENT_PATHS.schemasDir,
      migrationsDir,
      databaseUrl: url.toString(),
    };

    await migrate(ws);
    await query(
      ws.databaseUrl,
      `INSERT INTO content.page_cv_a (document_id, name, position) VALUES ($1, 'Ada', 'Engineer')`,
      [randomUUID()],
    );
    await query(
      ws.databaseUrl,
      `INSERT INTO content.cv_common_text (document_id, summary, skills) VALUES ($1, 'Summary', 'Skills')`,
      [randomUUID()],
    );
    const readRows = async () => ({
      pageCvA: await query(
        ws.databaseUrl,
        'SELECT document_id, name, position FROM content.page_cv_a ORDER BY id',
      ),
      cvCommonText: await query(
        ws.databaseUrl,
        'SELECT document_id, summary, skills FROM content.cv_common_text ORDER BY id',
      ),
    });
    const before = await readRows();
    expect(before.pageCvA).toHaveLength(1);
    expect(before.cvCommonText).toHaveLength(1);

    await copyFile(
      join(DEFAULT_CONTENT_PATHS.migrationsDir, files.find((file) => file >= '0022') ?? ''),
      join(migrationsDir, files.find((file) => file >= '0022') ?? ''),
    );
    await copyFile(
      join(DEFAULT_CONTENT_PATHS.migrationsDir, 'snapshot.json'),
      join(migrationsDir, 'snapshot.json'),
    );
    const result = await migrate(ws);

    expect(result.applied).toEqual(['0022_page_cv_b.sql']);
    expect(await readRows()).toEqual(before);
    expect(await contentTables(ws)).toContain('page_cv_b__featured_project');
    expect((await columns(ws, 'cv_common_text')).map((c) => c.column_name)).toContain(
      'featured_project',
    );
  });

  it('0023 (CV-B labels and project link) applies on a database at 0022 and keeps the cv-common-text and page-cv-b rows', async () => {
    const root = await mkdtemp(join(tmpdir(), 'abyss-content-'));
    cleanup.push(root);
    const migrationsDir = join(root, 'migrations');
    await mkdir(migrationsDir);
    const files = (await readdir(DEFAULT_CONTENT_PATHS.migrationsDir)).filter((file) =>
      file.endsWith('.sql'),
    );
    const file0023 = files.find((file) => file.startsWith('0023_cv_b_labels_and_project_link'));
    expect(file0023).toBeDefined();
    for (const file of files.filter((name) => name < '0023')) {
      await copyFile(join(DEFAULT_CONTENT_PATHS.migrationsDir, file), join(migrationsDir, file));
    }
    await copyFile(
      join(DEFAULT_CONTENT_PATHS.migrationsDir, 'snapshot.json'),
      join(migrationsDir, 'snapshot.json'),
    );

    const database = `t_${randomUUID().replace(/-/g, '')}`;
    await query(postgres.getConnectionUri(), `CREATE DATABASE "${database}"`);
    const url = new URL(postgres.getConnectionUri());
    url.pathname = `/${database}`;
    const ws: Workspace = {
      schemasDir: DEFAULT_CONTENT_PATHS.schemasDir,
      migrationsDir,
      databaseUrl: url.toString(),
    };

    await migrate(ws);
    await query(
      ws.databaseUrl,
      `INSERT INTO content.cv_common_text (document_id, summary, featured_project) VALUES ($1, 'Summary', 'Featured')`,
      [randomUUID()],
    );
    await query(
      ws.databaseUrl,
      `INSERT INTO content.page_cv_b (document_id, name) VALUES ($1, 'Ada')`,
      [randomUUID()],
    );
    const readRows = async () => ({
      cvCommonText: await query(
        ws.databaseUrl,
        'SELECT document_id, summary, featured_project FROM content.cv_common_text ORDER BY id',
      ),
      pageCvB: await query(
        ws.databaseUrl,
        'SELECT document_id, name FROM content.page_cv_b ORDER BY id',
      ),
    });
    const before = await readRows();
    expect(before.cvCommonText).toHaveLength(1);
    expect(before.pageCvB).toHaveLength(1);

    await copyFile(
      join(DEFAULT_CONTENT_PATHS.migrationsDir, file0023 ?? ''),
      join(migrationsDir, file0023 ?? ''),
    );
    await copyFile(
      join(DEFAULT_CONTENT_PATHS.migrationsDir, 'snapshot.json'),
      join(migrationsDir, 'snapshot.json'),
    );
    const result = await migrate(ws);

    expect(result.applied).toEqual([file0023]);
    expect(await readRows()).toEqual(before);
    expect((await columns(ws, 'cv_common_text')).map((c) => c.column_name)).toEqual(
      expect.arrayContaining(['photo', 'dark_header', 'black_and_white', 'spotlight', 'project']),
    );
    expect(
      (await columns(ws, 'page_cv_b__experience__role__project')).map((c) => c.column_name),
    ).toContain('live_link');
  });

  it('0027-0031 (page-cv-b position and grouped skills) apply on a database at 0026 and lose the old headline, avatar flag and experience only', async () => {
    const root = await mkdtemp(join(tmpdir(), 'abyss-content-'));
    cleanup.push(root);
    const migrationsDir = join(root, 'migrations');
    await mkdir(migrationsDir);
    const files = (await readdir(DEFAULT_CONTENT_PATHS.migrationsDir)).filter((file) =>
      file.endsWith('.sql'),
    );
    const update = files.filter((name) => name >= '0027' && name < '0032');
    expect(update).toHaveLength(5);
    for (const file of files.filter((name) => name < '0027')) {
      await copyFile(join(DEFAULT_CONTENT_PATHS.migrationsDir, file), join(migrationsDir, file));
    }
    await copyFile(
      join(DEFAULT_CONTENT_PATHS.migrationsDir, 'snapshot.json'),
      join(migrationsDir, 'snapshot.json'),
    );

    const database = `t_${randomUUID().replace(/-/g, '')}`;
    await query(postgres.getConnectionUri(), `CREATE DATABASE "${database}"`);
    const url = new URL(postgres.getConnectionUri());
    url.pathname = `/${database}`;
    const ws: Workspace = {
      schemasDir: DEFAULT_CONTENT_PATHS.schemasDir,
      migrationsDir,
      databaseUrl: url.toString(),
    };

    await migrate(ws);
    const parentId = (
      await query<{ id: number }>(
        ws.databaseUrl,
        `INSERT INTO content.page_cv_b (document_id, name, headline, show_avatar)
       VALUES ($1, 'Ada', 'Engineer', true) RETURNING id`,
        [randomUUID()],
      )
    )[0]?.id;
    for (const [index, skill] of ['TypeScript', 'SQL'].entries()) {
      await query(
        ws.databaseUrl,
        `INSERT INTO content.page_cv_b__skill (component_uid, parent_id, order_index, name, skill_group, experience)
         VALUES ($1, $2, $3, $4, 'Core Skills', '4')`,
        [randomUUID(), parentId, index, skill],
      );
    }

    for (const file of update) {
      await copyFile(join(DEFAULT_CONTENT_PATHS.migrationsDir, file), join(migrationsDir, file));
    }
    await copyFile(
      join(DEFAULT_CONTENT_PATHS.migrationsDir, 'snapshot.json'),
      join(migrationsDir, 'snapshot.json'),
    );
    const result = await migrate(ws);
    expect(result.applied).toEqual(update);

    const pageColumns = (await columns(ws, 'page_cv_b')).map((c) => c.column_name);
    expect(pageColumns).toContain('position');
    expect(pageColumns).not.toContain('headline');
    expect(pageColumns).not.toContain('show_avatar');
    expect(
      await query(ws.databaseUrl, 'SELECT position FROM content.page_cv_b WHERE id = $1', [
        parentId,
      ]),
    ).toEqual([{ position: null }]);

    const tables = await contentTables(ws);
    expect(tables).toContain('page_cv_b__skill_group');
    expect(tables).toContain('page_cv_b__skill_group__skill');
    expect(tables).not.toContain('page_cv_b__skill');
    expect(
      await query(
        ws.databaseUrl,
        'SELECT name, parent_id FROM content.page_cv_b__skill_group ORDER BY order_index',
      ),
    ).toEqual([
      { name: 'TypeScript', parent_id: parentId },
      { name: 'SQL', parent_id: parentId },
    ]);
    const groupColumns = (await columns(ws, 'page_cv_b__skill_group')).map((c) => c.column_name);
    expect(groupColumns).not.toContain('skill_group');
    expect(groupColumns).not.toContain('experience');

    const constraints = await query<{ conname: string; confdeltype: string }>(
      ws.databaseUrl,
      `SELECT c.conname, c.confdeltype FROM pg_constraint c
       JOIN pg_namespace n ON n.oid = c.connamespace
       WHERE n.nspname = 'content' AND c.conrelid::regclass::text LIKE '%page_cv_b__skill_group%'`,
    );
    expect(constraints.map((c) => c.conname)).toEqual(
      expect.arrayContaining([
        'page_cv_b__skill_group_pk',
        'page_cv_b__skill_group_parent_fk',
        'page_cv_b__skill_group__skill_pk',
        'page_cv_b__skill_group__skill_parent_fk',
      ]),
    );
    expect(
      constraints.find((c) => c.conname === 'page_cv_b__skill_group__skill_parent_fk')?.confdeltype,
    ).toBe('c');
    const indexes = await query<{ indexname: string }>(
      ws.databaseUrl,
      `SELECT indexname FROM pg_indexes WHERE schemaname = 'content' AND tablename LIKE 'page_cv_b__skill_group%'`,
    );
    expect(indexes.map((i) => i.indexname)).toContain('page_cv_b__skill_group_parent_idx');

    const groupId = (
      await query<{ id: number }>(
        ws.databaseUrl,
        'SELECT id FROM content.page_cv_b__skill_group ORDER BY order_index LIMIT 1',
      )
    )[0]?.id;
    await query(
      ws.databaseUrl,
      `INSERT INTO content.page_cv_b__skill_group__skill (component_uid, parent_id, name, experience)
       VALUES ($1, $2, 'React', 4)`,
      [randomUUID(), groupId],
    );
    await query(ws.databaseUrl, 'DELETE FROM content.page_cv_b WHERE id = $1', [parentId]);
    expect(await query(ws.databaseUrl, 'SELECT id FROM content.page_cv_b__skill_group')).toEqual(
      [],
    );
    expect(
      await query(ws.databaseUrl, 'SELECT id FROM content.page_cv_b__skill_group__skill'),
    ).toEqual([]);
  });

  it('0032 (module-consent) applies on a database at 0031 and adds only its own table', async () => {
    const root = await mkdtemp(join(tmpdir(), 'abyss-content-'));
    cleanup.push(root);
    const migrationsDir = join(root, 'migrations');
    await mkdir(migrationsDir);
    const files = (await readdir(DEFAULT_CONTENT_PATHS.migrationsDir)).filter((file) =>
      file.endsWith('.sql'),
    );
    const file0032 = files.find((name) => name.startsWith('0032'));
    expect(file0032).toBeDefined();
    for (const file of files.filter((name) => name < '0032')) {
      await copyFile(join(DEFAULT_CONTENT_PATHS.migrationsDir, file), join(migrationsDir, file));
    }
    await copyFile(
      join(DEFAULT_CONTENT_PATHS.migrationsDir, 'snapshot.json'),
      join(migrationsDir, 'snapshot.json'),
    );

    const database = `t_${randomUUID().replace(/-/g, '')}`;
    await query(postgres.getConnectionUri(), `CREATE DATABASE "${database}"`);
    const url = new URL(postgres.getConnectionUri());
    url.pathname = `/${database}`;
    const ws: Workspace = {
      schemasDir: DEFAULT_CONTENT_PATHS.schemasDir,
      migrationsDir,
      databaseUrl: url.toString(),
    };

    await migrate(ws);
    await query(
      ws.databaseUrl,
      `INSERT INTO content.page_cv_b (document_id, name) VALUES ($1, 'Ada')`,
      [randomUUID()],
    );
    const tablesBefore = await contentTables(ws);
    const rowsBefore = await query(
      ws.databaseUrl,
      'SELECT document_id, name FROM content.page_cv_b ORDER BY id',
    );

    await copyFile(
      join(DEFAULT_CONTENT_PATHS.migrationsDir, file0032 ?? ''),
      join(migrationsDir, file0032 ?? ''),
    );
    expect((await migrate(ws)).applied).toEqual([file0032]);

    expect((await contentTables(ws)).filter((t) => !tablesBefore.includes(t))).toEqual([
      'module_consent',
    ]);
    expect(
      await query(ws.databaseUrl, 'SELECT document_id, name FROM content.page_cv_b ORDER BY id'),
    ).toEqual(rowsBefore);
    expect((await columns(ws, 'module_consent')).map((c) => c.column_name)).toEqual(
      expect.arrayContaining(['message', 'accept', 'reject', 'settings']),
    );
    expect(await query(ws.databaseUrl, 'SELECT id FROM content.module_consent')).toEqual([]);
  });

  it('0033 (module-footer) applies on a database at 0032 and adds only its own tables', async () => {
    const root = await mkdtemp(join(tmpdir(), 'abyss-content-'));
    cleanup.push(root);
    const migrationsDir = join(root, 'migrations');
    await mkdir(migrationsDir);
    const files = (await readdir(DEFAULT_CONTENT_PATHS.migrationsDir)).filter((file) =>
      file.endsWith('.sql'),
    );
    const file0033 = files.find((name) => name.startsWith('0033'));
    expect(file0033).toBeDefined();
    for (const file of files.filter((name) => name < '0033')) {
      await copyFile(join(DEFAULT_CONTENT_PATHS.migrationsDir, file), join(migrationsDir, file));
    }
    await copyFile(
      join(DEFAULT_CONTENT_PATHS.migrationsDir, 'snapshot.json'),
      join(migrationsDir, 'snapshot.json'),
    );

    const database = `t_${randomUUID().replace(/-/g, '')}`;
    await query(postgres.getConnectionUri(), `CREATE DATABASE "${database}"`);
    const url = new URL(postgres.getConnectionUri());
    url.pathname = `/${database}`;
    const ws: Workspace = {
      schemasDir: DEFAULT_CONTENT_PATHS.schemasDir,
      migrationsDir,
      databaseUrl: url.toString(),
    };

    await migrate(ws);
    await query(
      ws.databaseUrl,
      `INSERT INTO content.page_cv_b (document_id, name) VALUES ($1, 'Ada')`,
      [randomUUID()],
    );
    const tablesBefore = await contentTables(ws);
    const rowsBefore = await query(
      ws.databaseUrl,
      'SELECT document_id, name FROM content.page_cv_b ORDER BY id',
    );

    await copyFile(
      join(DEFAULT_CONTENT_PATHS.migrationsDir, file0033 ?? ''),
      join(migrationsDir, file0033 ?? ''),
    );
    expect((await migrate(ws)).applied).toEqual([file0033]);

    expect((await contentTables(ws)).filter((t) => !tablesBefore.includes(t))).toEqual([
      'module_footer',
      'module_footer__link',
    ]);
    expect(
      await query(ws.databaseUrl, 'SELECT document_id, name FROM content.page_cv_b ORDER BY id'),
    ).toEqual(rowsBefore);
    expect((await columns(ws, 'module_footer')).map((c) => c.column_name)).toEqual(
      expect.arrayContaining(['description', 'links_title', 'copyright']),
    );
    expect(await query(ws.databaseUrl, 'SELECT id FROM content.module_footer')).toEqual([]);
  });

  it('0034 (content type rename) carries the rows of the renamed types and keeps their tables insertable', async () => {
    const root = await mkdtemp(join(tmpdir(), 'abyss-content-'));
    cleanup.push(root);
    const migrationsDir = join(root, 'migrations');
    await mkdir(migrationsDir);
    const files = (await readdir(DEFAULT_CONTENT_PATHS.migrationsDir)).filter((file) =>
      file.endsWith('.sql'),
    );
    const file0034 = files.find((name) => name.startsWith('0034'));
    expect(file0034).toBeDefined();
    for (const file of files.filter((name) => name < '0034')) {
      await copyFile(join(DEFAULT_CONTENT_PATHS.migrationsDir, file), join(migrationsDir, file));
    }

    const database = `t_${randomUUID().replace(/-/g, '')}`;
    await query(postgres.getConnectionUri(), `CREATE DATABASE "${database}"`);
    const url = new URL(postgres.getConnectionUri());
    url.pathname = `/${database}`;
    const ws: Workspace = {
      schemasDir: DEFAULT_CONTENT_PATHS.schemasDir,
      migrationsDir,
      databaseUrl: url.toString(),
    };
    await migrate(ws);

    const publishedAt = '2026-01-02T03:04:05.000Z';
    const documents = {
      profile: randomUUID(),
      status: randomUUID(),
      notFound: randomUUID(),
      footer: randomUUID(),
    };
    const seed = async (table: string, document: string, column: string, value: string) => {
      await query(
        ws.databaseUrl,
        `INSERT INTO content.${table} (document_id, ${column}, locale, created_by, version)
         VALUES ($1, $2, 'en', 7, 1)`,
        [document, `${value} draft`],
      );
      await query(
        ws.databaseUrl,
        `INSERT INTO content.${table} (document_id, ${column}, locale, created_by, version, published_at)
         VALUES ($1, $2, 'en', 7, 3, $3)`,
        [document, `${value} published`, publishedAt],
      );
    };
    await seed('profile', documents.profile, 'name', 'Ada');
    await seed('module_status', documents.status, 'title', 'Status');
    await seed('module_not_found', documents.notFound, 'title', 'Lost');
    await seed('module_footer', documents.footer, 'copyright', 'Footer');
    const footerRows = await query<{ id: number; published_at: Date | null }>(
      ws.databaseUrl,
      'SELECT id, published_at FROM content.module_footer ORDER BY id',
    );
    const links = [
      [0, 1, 'Second', '/b'],
      [0, 0, 'First', '/a'],
      [1, 1, 'Pub second', '/d'],
      [1, 0, 'Pub first', '/c'],
    ] as const;
    for (const [rowIndex, order, label, linkUrl] of links) {
      await query(
        ws.databaseUrl,
        `INSERT INTO content.module_footer__link (component_uid, parent_id, order_index, label, url)
         VALUES ($1, $2, $3, $4, $5)`,
        [randomUUID(), footerRows[rowIndex]?.id, order, label, linkUrl],
      );
    }
    const readSystemColumns = (table: string) =>
      query(
        ws.databaseUrl,
        `SELECT id, document_id, version, published_at, locale, created_at, updated_at, created_by, updated_by
         FROM content.${table} ORDER BY id`,
      );
    const before = {
      cv_profile: await readSystemColumns('profile'),
      page_status: await readSystemColumns('module_status'),
      page_not_found: await readSystemColumns('module_not_found'),
      footer: await readSystemColumns('module_footer'),
    };
    const linksBefore = await query(
      ws.databaseUrl,
      `SELECT id, component_uid, parent_id, order_index, label, url
       FROM content.module_footer__link ORDER BY id`,
    );

    await copyFile(
      join(DEFAULT_CONTENT_PATHS.migrationsDir, file0034 ?? ''),
      join(migrationsDir, file0034 ?? ''),
    );
    expect((await migrate(ws)).applied).toEqual([file0034]);

    for (const [table, rows] of Object.entries(before)) {
      expect(await readSystemColumns(table)).toEqual(rows);
      expect(rows).toHaveLength(2);
    }
    expect(await query(ws.databaseUrl, 'SELECT name FROM content.cv_profile ORDER BY id')).toEqual([
      { name: 'Ada draft' },
      { name: 'Ada published' },
    ]);
    expect(
      await query(ws.databaseUrl, 'SELECT title FROM content.page_status ORDER BY id'),
    ).toEqual([{ title: 'Status draft' }, { title: 'Status published' }]);
    expect(
      await query(ws.databaseUrl, 'SELECT title FROM content.page_not_found ORDER BY id'),
    ).toEqual([{ title: 'Lost draft' }, { title: 'Lost published' }]);
    expect(await query(ws.databaseUrl, 'SELECT copyright FROM content.footer ORDER BY id')).toEqual(
      [{ copyright: 'Footer draft' }, { copyright: 'Footer published' }],
    );
    expect(
      await query(
        ws.databaseUrl,
        `SELECT id, component_uid, parent_id, order_index, label, url
         FROM content.footer__link ORDER BY id`,
      ),
    ).toEqual(linksBefore);
    expect(
      (
        await query<{ label: string }>(
          ws.databaseUrl,
          `SELECT l.label FROM content.footer__link l
           JOIN content.footer f ON f.id = l.parent_id
           WHERE f.published_at IS NULL ORDER BY l.order_index`,
        )
      ).map((row) => row.label),
    ).toEqual(['First', 'Second']);

    expect(await contentTables(ws)).not.toEqual(expect.arrayContaining(['module_footer__link']));
    expect(await contentTables(ws)).toEqual(
      expect.arrayContaining([
        'cv_profile',
        'footer',
        'footer__link',
        'page_not_found',
        'page_status',
      ]),
    );

    for (const table of ['cv_profile', 'page_status', 'page_not_found', 'footer']) {
      const [inserted] = await query<{ id: number }>(
        ws.databaseUrl,
        `INSERT INTO content.${table} (document_id) VALUES ($1) RETURNING id`,
        [randomUUID()],
      );
      expect(inserted?.id).toBeGreaterThan(2);
    }
    const [footerParent] = await query<{ id: number }>(
      ws.databaseUrl,
      'SELECT id FROM content.footer ORDER BY id DESC LIMIT 1',
    );
    const [insertedLink] = await query<{ id: number }>(
      ws.databaseUrl,
      `INSERT INTO content.footer__link (component_uid, parent_id) VALUES ($1, $2) RETURNING id`,
      [randomUUID(), footerParent?.id],
    );
    expect(insertedLink?.id).toBeGreaterThan(4);
  });
  it('page_cv_a_delete drops the page-cv-a tables and rows and keeps page-cv-b and cv-profile documents', async () => {
    const root = await mkdtemp(join(tmpdir(), 'abyss-content-'));
    cleanup.push(root);
    const migrationsDir = join(root, 'migrations');
    await mkdir(migrationsDir);
    const files = (await readdir(DEFAULT_CONTENT_PATHS.migrationsDir)).filter((file) =>
      file.endsWith('.sql'),
    );
    const deleteFile = files.find((file) => file.endsWith('_page_cv_a_delete.sql'));
    expect(deleteFile).toBeDefined();
    for (const file of files.filter((name) => name < (deleteFile ?? ''))) {
      await copyFile(join(DEFAULT_CONTENT_PATHS.migrationsDir, file), join(migrationsDir, file));
    }
    await copyFile(
      join(DEFAULT_CONTENT_PATHS.migrationsDir, 'snapshot.json'),
      join(migrationsDir, 'snapshot.json'),
    );

    const database = `t_${randomUUID().replace(/-/g, '')}`;
    await query(postgres.getConnectionUri(), `CREATE DATABASE "${database}"`);
    const url = new URL(postgres.getConnectionUri());
    url.pathname = `/${database}`;
    const ws: Workspace = {
      schemasDir: DEFAULT_CONTENT_PATHS.schemasDir,
      migrationsDir,
      databaseUrl: url.toString(),
    };

    await migrate(ws);
    expect(await contentTables(ws)).toContain('page_cv_a__experience__role');
    const publishedAt = new Date();
    for (const publishedAtOfRow of [null, publishedAt]) {
      const [row] = await query<{ id: number }>(
        ws.databaseUrl,
        `INSERT INTO content.page_cv_a (document_id, name, position, published_at)
         VALUES ($1, 'Ada', 'Engineer', $2) RETURNING id`,
        [randomUUID(), publishedAtOfRow],
      );
      await query(
        ws.databaseUrl,
        `INSERT INTO content.page_cv_a__experience (component_uid, parent_id, company)
         VALUES ($1, $2, 'Acme')`,
        [randomUUID(), row?.id],
      );
    }
    await query(
      ws.databaseUrl,
      `INSERT INTO content.page_cv_b (document_id, name) VALUES ($1, 'Grace')`,
      [randomUUID()],
    );
    await query(ws.databaseUrl, `INSERT INTO content.cv_profile (document_id) VALUES ($1)`, [
      randomUUID(),
    ]);
    const readRows = async () => ({
      pageCvB: await query(
        ws.databaseUrl,
        'SELECT document_id, name FROM content.page_cv_b ORDER BY id',
      ),
      cvProfile: await query(
        ws.databaseUrl,
        'SELECT document_id FROM content.cv_profile ORDER BY id',
      ),
    });
    const before = await readRows();
    expect(before.pageCvB).toHaveLength(1);

    await copyFile(
      join(DEFAULT_CONTENT_PATHS.migrationsDir, deleteFile ?? ''),
      join(migrationsDir, deleteFile ?? ''),
    );
    await copyFile(
      join(DEFAULT_CONTENT_PATHS.migrationsDir, 'snapshot.json'),
      join(migrationsDir, 'snapshot.json'),
    );
    const result = await migrate(ws);

    expect(result.applied).toEqual([deleteFile]);
    expect((await contentTables(ws)).filter((table) => table.startsWith('page_cv_a'))).toEqual([]);
    expect(
      await query(ws.databaseUrl, `SELECT slug FROM content._content_types WHERE slug = $1`, [
        PAGE_CV_A,
      ]),
    ).toEqual([]);
    expect(await readRows()).toEqual(before);
  });
});
