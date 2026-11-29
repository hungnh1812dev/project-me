import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { ContentEngineError } from '../domain/ContentDocument.entity';
import { loadDefinitions, schemaFilePath } from './MigrationFiles.adapter';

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
