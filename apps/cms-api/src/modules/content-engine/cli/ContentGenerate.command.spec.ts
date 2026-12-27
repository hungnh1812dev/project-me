import { copyFile, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { frozenSchemaFile } from '../../../../test/fixtures/ContentRegistry.fixture';
import { schemaFilePath } from '../adapters/MigrationFiles.adapter';
import { ContentEngineError } from '../domain/ContentDocument.entity';
import {
  checkContentMigrations,
  DestructiveChangeError,
  generateContentMigration,
  type GenerateOptions,
} from './ContentGenerate.command';

const PAGE_CV_A = 'page-cv-a';

describe('content:generate --check', () => {
  let root: string;
  let options: GenerateOptions;

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'abyss-check-'));
    const schemasDir = join(root, 'schemas');
    await mkdir(schemasDir);
    await mkdir(join(schemasDir, PAGE_CV_A));
    await copyFile(frozenSchemaFile(PAGE_CV_A), schemaFilePath(schemasDir, PAGE_CV_A));
    options = {
      schemasDir,
      migrationsDir: join(root, 'migrations'),
      label: 'test',
      allowDestructive: false,
      dryRun: false,
    };
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('fails with a clear message when a migration is missing, and writes nothing', async () => {
    const failure = checkContentMigrations(options);
    await expect(failure).rejects.toBeInstanceOf(ContentEngineError);
    await expect(failure).rejects.toThrow(/without a migration/);
    await expect(readdir(options.migrationsDir)).rejects.toThrow(/ENOENT/);
  });

  it('passes once the migration is generated', async () => {
    await generateContentMigration(options);
    await expect(checkContentMigrations(options)).resolves.toEqual({
      status: 'no-changes',
    });
  });
});

describe('content:generate --data-step', () => {
  let root: string;
  let options: GenerateOptions;
  let dataStepFile: string;
  const POST_V1 = {
    slug: 'post',
    displayName: 'Post',
    kind: 'collection',
    draftAndPublish: false,
    fields: [
      { name: 'title', type: 'string' },
      { name: 'body', type: 'string' },
    ],
  };
  const POST_V2 = {
    ...POST_V1,
    fields: [
      { name: 'title', type: 'string' },
      { name: 'summary', type: 'string' },
    ],
  };

  async function writeDefinition(definition: object): Promise<void> {
    await mkdir(join(options.schemasDir, 'post'), { recursive: true });
    await writeFile(schemaFilePath(options.schemasDir, 'post'), JSON.stringify(definition));
  }

  async function writeDataStep(lines: string[]): Promise<void> {
    await writeFile(dataStepFile, lines.join('\n'));
  }

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'abyss-datastep-'));
    const schemasDir = join(root, 'schemas');
    await mkdir(schemasDir);
    dataStepFile = join(root, 'step.sql');
    options = {
      schemasDir,
      migrationsDir: join(root, 'migrations'),
      label: 'test',
      allowDestructive: false,
      dryRun: false,
    };
    await writeDefinition(POST_V1);
    await generateContentMigration(options);
    await writeDefinition(POST_V2);
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  async function migrationFiles(): Promise<string[]> {
    return (await readdir(options.migrationsDir)).filter((name) => name.endsWith('.sql'));
  }

  it('refuses without a data step and lists the change', async () => {
    const failure = generateContentMigration(options);
    await expect(failure).rejects.toBeInstanceOf(DestructiveChangeError);
    await expect(failure).rejects.toThrow(/--data-step/);
    expect(await migrationFiles()).toHaveLength(1);
  });

  it('refuses and lists only the undeclared changes', async () => {
    await writeDefinition({ ...POST_V2, fields: [{ name: 'summary', type: 'string' }] });
    await writeDataStep([
      '-- carries post.body',
      'UPDATE "content"."post" SET "summary" = "body";',
    ]);
    const failure = generateContentMigration({ ...options, dataStepFile });
    await expect(failure).rejects.toThrow(/post\.title/);
    await expect(failure).rejects.not.toThrow(/post\.body/);
    expect(await migrationFiles()).toHaveLength(1);
  });

  it('writes without --allow-destructive when the data step declares every change', async () => {
    await writeDataStep([
      '-- carries post.body',
      'UPDATE "content"."post" SET "summary" = "body";',
    ]);
    const result = await generateContentMigration({ ...options, dataStepFile });
    expect(result.status).toBe('written');
    const sql = await readFile(join(options.migrationsDir, '0002_test.sql'), 'utf8');
    expect(sql.indexOf('ADD COLUMN "summary"')).toBeLessThan(sql.indexOf('-- Data step (begin)'));
    expect(sql.indexOf('-- Data step (end)')).toBeLessThan(sql.indexOf('DROP COLUMN "body"'));
  });

  it('still writes with --allow-destructive alone', async () => {
    const result = await generateContentMigration({ ...options, allowDestructive: true });
    expect(result.status).toBe('written');
  });

  it('prints the full file with the data step on a dry run and on --check', async () => {
    await writeDataStep([
      '-- carries post.body',
      'UPDATE "content"."post" SET "summary" = "body";',
    ]);
    const dry = await generateContentMigration({ ...options, dataStepFile, dryRun: true });
    expect(dry).toMatchObject({ status: 'dry-run' });
    expect(dry.status === 'dry-run' && dry.sql).toContain('-- Data step (begin)');
    expect(await migrationFiles()).toHaveLength(1);
    await expect(checkContentMigrations({ ...options, dataStepFile })).rejects.toThrow(/Data step/);
  });

  it('refuses a declaration that matches no change and a data step on an unchanged plan', async () => {
    await writeDataStep(['-- carries post.nothing', 'SELECT 1;']);
    await expect(generateContentMigration({ ...options, dataStepFile })).rejects.toThrow(
      /matches no destructive change/,
    );
    await generateContentMigration({ ...options, allowDestructive: true });
    await expect(generateContentMigration({ ...options, dataStepFile })).rejects.toThrow(
      /no change/,
    );
  });
});

describe('content:generate with a kept column in the snapshot', () => {
  let root: string;
  let options: GenerateOptions;
  const POST = {
    slug: 'post',
    displayName: 'Post',
    kind: 'collection',
    draftAndPublish: false,
    fields: [{ name: 'title', type: 'string' }],
  };
  const POST_WITH_LEGACY = {
    ...POST,
    fields: [...POST.fields, { name: 'legacy', type: 'string' }],
  };

  async function writeDefinition(definition: object): Promise<void> {
    await mkdir(join(options.schemasDir, 'post'), { recursive: true });
    await writeFile(schemaFilePath(options.schemasDir, 'post'), JSON.stringify(definition));
  }

  async function keepLegacyColumn(): Promise<void> {
    const file = join(options.migrationsDir, 'snapshot.json');
    const snapshot = JSON.parse(await readFile(file, 'utf8')) as object;
    await writeFile(file, JSON.stringify({ ...snapshot, kept: [{ target: 'post.legacy' }] }));
  }

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'abyss-kept-'));
    const schemasDir = join(root, 'schemas');
    await mkdir(schemasDir);
    options = {
      schemasDir,
      migrationsDir: join(root, 'migrations'),
      label: 'test',
      allowDestructive: false,
      dryRun: false,
    };
    await writeDefinition(POST);
    await generateContentMigration(options);
    await keepLegacyColumn();
    await writeDefinition(POST_WITH_LEGACY);
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  it('refuses a drop-kept change without --allow-destructive or a declaration', async () => {
    const failure = generateContentMigration(options);
    await expect(failure).rejects.toBeInstanceOf(DestructiveChangeError);
    await expect(failure).rejects.toThrow(/Drop kept column post\.legacy/);
    expect(await readdir(options.migrationsDir)).toHaveLength(2);
  });

  it('writes it with --allow-destructive: the kept drop first, no kept entry left', async () => {
    const result = await generateContentMigration({ ...options, allowDestructive: true });
    const sql = result.status === 'written' ? result.sql : '';
    expect(sql.indexOf('DROP COLUMN "legacy"')).toBeGreaterThan(-1);
    expect(sql.indexOf('DROP COLUMN "legacy"')).toBeLessThan(sql.indexOf('ADD COLUMN "legacy"'));
    const snapshot = JSON.parse(
      await readFile(join(options.migrationsDir, 'snapshot.json'), 'utf8'),
    ) as object;
    expect(snapshot).not.toHaveProperty('kept');
  });

  it('writes it when a data step discards the target, and never writes a kept entry', async () => {
    const dataStepFile = join(root, 'step.sql');
    await writeFile(dataStepFile, '-- discards post.legacy: owner 1, 2026-12-01\nSELECT 1;');
    const result = await generateContentMigration({ ...options, dataStepFile });
    expect(result).toMatchObject({ status: 'written' });
    const snapshot = JSON.parse(
      await readFile(join(options.migrationsDir, 'snapshot.json'), 'utf8'),
    ) as object;
    expect(snapshot).not.toHaveProperty('kept');
  });
});
