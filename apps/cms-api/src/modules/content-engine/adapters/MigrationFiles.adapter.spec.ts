import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { ContentEngineError } from '../domain/ContentDocument.entity';
import type { ContentTypeDefinition } from '../domain/DefinitionSchema.rules';
import { buildSnapshot } from '../domain/SqlGenerator.rules';
import {
  loadDefinitions,
  readSnapshot,
  schemaFilePath,
  writeMigration,
} from './MigrationFiles.adapter';

function definitionOf(slug: string): string {
  return JSON.stringify({
    slug,
    displayName: slug,
    kind: 'collection',
    draftAndPublish: false,
    fields: [{ name: 'title', type: 'string' }],
  });
}

describe('loadDefinitions', () => {
  let schemasDir: string;

  async function writeSchema(folder: string, text: string): Promise<void> {
    await mkdir(join(schemasDir, folder), { recursive: true });
    await writeFile(schemaFilePath(schemasDir, folder), text);
  }

  beforeEach(async () => {
    schemasDir = await mkdtemp(join(tmpdir(), 'abyss-schemas-'));
  });

  afterEach(() => rm(schemasDir, { recursive: true, force: true }));

  it('reads <folder>/schema.json sorted by folder name', async () => {
    await writeSchema('beta', definitionOf('beta'));
    await writeSchema('alpha', definitionOf('alpha'));
    const definitions = await loadDefinitions(schemasDir);
    expect(definitions.map((definition) => definition.slug)).toEqual(['alpha', 'beta']);
  });

  it('skips dot entries and ignores other files of a type folder', async () => {
    await writeSchema('alpha', definitionOf('alpha'));
    await writeFile(join(schemasDir, 'alpha', 'notes.json'), 'not json');
    await writeSchema('.hidden', 'not json');
    await writeFile(join(schemasDir, '.gitkeep.json'), 'not json');
    expect((await loadDefinitions(schemasDir)).map((definition) => definition.slug)).toEqual([
      'alpha',
    ]);
  });

  it('fails on a .json file directly in the schema folder', async () => {
    await writeFile(join(schemasDir, 'alpha.json'), definitionOf('alpha'));
    await expect(loadDefinitions(schemasDir)).rejects.toThrow(/alpha\.json/);
    await expect(loadDefinitions(schemasDir)).rejects.toBeInstanceOf(ContentEngineError);
  });

  it('fails on a sub-folder without schema.json', async () => {
    await mkdir(join(schemasDir, 'alpha'));
    await expect(loadDefinitions(schemasDir)).rejects.toThrow('alpha/schema.json: file is missing');
  });

  it('fails on a schema file that is not valid JSON', async () => {
    await writeSchema('alpha', '{');
    await expect(loadDefinitions(schemasDir)).rejects.toThrow('alpha/schema.json: not valid JSON');
  });

  it('fails when the slug differs from the folder name', async () => {
    await writeSchema('alpha', definitionOf('beta'));
    await expect(loadDefinitions(schemasDir)).rejects.toThrow(
      'alpha/schema.json: slug "beta" must live in beta/schema.json',
    );
  });

  it('names <slug>/schema.json in validator errors', async () => {
    await writeSchema('alpha', JSON.stringify({ slug: 'alpha' }));
    await expect(loadDefinitions(schemasDir)).rejects.toThrow(/alpha\/schema\.json/);
  });
});

describe('snapshot kept entries', () => {
  const POST = JSON.parse(definitionOf('post')) as ContentTypeDefinition;
  let migrationsDir: string;

  async function writeSnapshot(extra: object): Promise<void> {
    const snapshot = { ...buildSnapshot([POST]), ...extra };
    await writeFile(join(migrationsDir, 'snapshot.json'), JSON.stringify(snapshot));
  }

  beforeEach(async () => {
    migrationsDir = await mkdtemp(join(tmpdir(), 'abyss-migrations-'));
  });

  afterEach(() => rm(migrationsDir, { recursive: true, force: true }));

  it('reads none when the key is absent', async () => {
    await writeSnapshot({});
    expect(await readSnapshot(migrationsDir)).not.toHaveProperty('kept');
  });

  it('reads column and table entries, sorted by target', async () => {
    await writeSnapshot({
      kept: [{ target: 'post__tags', parent: 'post' }, { target: 'post.legacy' }],
    });
    expect((await readSnapshot(migrationsDir)).kept).toEqual([
      { target: 'post.legacy' },
      { target: 'post__tags', parent: 'post' },
    ]);
  });

  it.each([
    ['a repeated target', [{ target: 'post.a' }, { target: 'post.a' }]],
    ['a column of a kept table', [{ target: 'post__tags' }, { target: 'post__tags.label' }]],
    ['a parent on a column', [{ target: 'post.a', parent: 'post' }]],
    ['a table that is its own parent', [{ target: 'post__tags', parent: 'post__tags' }]],
    ['a quoted name', [{ target: 'post."a"' }]],
    ['a schema prefix', [{ target: 'content.post.a' }]],
    ['an extra key', [{ target: 'post.a', note: 'x' }]],
    ['a dotted parent', [{ target: 'post__tags', parent: 'content.post' }]],
  ])('refuses %s', async (_label, kept) => {
    await writeSnapshot({ kept });
    await expect(readSnapshot(migrationsDir)).rejects.toThrow('snapshot.json: invalid format');
  });

  it('writes kept sorted by target, and no key when nothing is kept', async () => {
    const base = buildSnapshot([POST]);
    await writeMigration(
      migrationsDir,
      { name: '0001_a.sql', sql: '-- a' },
      {
        ...base,
        kept: [{ target: 'post.b' }, { target: 'post.a' }],
      },
    );
    const written = JSON.parse(await readFile(join(migrationsDir, 'snapshot.json'), 'utf8')) as {
      kept: unknown;
    };
    expect(written.kept).toEqual([{ target: 'post.a' }, { target: 'post.b' }]);

    await writeMigration(migrationsDir, null, { ...base, kept: [] });
    const empty = await readFile(join(migrationsDir, 'snapshot.json'), 'utf8');
    expect(await readdir(migrationsDir)).toEqual(['0001_a.sql', 'snapshot.json']);
    expect(empty).toBe(`${JSON.stringify(base, null, 2)}\n`);
  });
});
