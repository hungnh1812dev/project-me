import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rename,
  rm,
  symlink,
  writeFile,
} from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import {
  ContentFolderError,
  ContentFolderExistsError,
  ContentFolderStrayFileError,
  type ContentFolderChange,
} from '../application/ContentEngine.port';
import { checkContentMigrations } from '../cli/ContentGenerate.command';
import type { ContentTypeDefinition } from '../domain/DefinitionSchema.rules';
import { planContentMigration } from '../domain/SqlGenerator.rules';
import { FsContentFolder } from './ContentFolder.adapter';
import { schemaFilePath } from './MigrationFiles.adapter';

function definitionOf(slug: string, fieldNames: string[] = ['title']): ContentTypeDefinition {
  return {
    slug,
    displayName: slug,
    kind: 'collection',
    draftAndPublish: false,
    fields: fieldNames.map((name) => ({ name, type: 'string' as const })),
  };
}

describe('FsContentFolder', () => {
  let root: string;
  let contentDir: string;
  let folder: FsContentFolder;

  async function changeFor(
    definition: ContentTypeDefinition,
    mode: 'create' | 'update',
    derivedFiles: ContentFolderChange['derivedFiles'] = [],
  ): Promise<ContentFolderChange> {
    const state = await folder.read();
    if (state.status !== 'loaded') throw new Error('folder not loaded');
    const others = state.definitions.filter(({ slug }) => slug !== definition.slug);
    const planned = planContentMigration({
      previous: state.snapshot,
      definitions: [...others, definition],
      lastSequence: state.lastSequence,
      label: definition.slug.replaceAll('-', '_'),
    });
    return {
      mode,
      slug: definition.slug,
      schemaText: `${JSON.stringify(definition, null, 2)}\n`,
      migration:
        planned.status === 'planned'
          ? { fileName: planned.fileName, sql: `-- ${definition.slug}\n` }
          : null,
      snapshot: planned.status === 'planned' ? planned.plan.nextSnapshot : null,
      derivedFiles,
    };
  }

  /** Every file under `contentDir` with its text, to compare before and after. */
  async function listing(dir = contentDir): Promise<Record<string, string>> {
    const result: Record<string, string> = {};
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        result[`${entry.name}/`] = '';
        for (const [name, text] of Object.entries(await listing(path))) {
          result[`${entry.name}/${name}`] = text;
        }
      } else {
        result[entry.name] = await readFile(path, 'utf8');
      }
    }
    return result;
  }

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), 'abyss-folder-'));
    contentDir = join(root, 'content');
    await mkdir(join(contentDir, 'schemas', 'post'), { recursive: true });
    await mkdir(join(contentDir, 'migrations'));
    await writeFile(
      schemaFilePath(join(contentDir, 'schemas'), 'post'),
      JSON.stringify(definitionOf('post')),
    );
    folder = new FsContentFolder(contentDir);
    // The seed type goes through the same write path, so migrations and snapshot exist.
    await folder.write({
      ...(await changeFor(definitionOf('post'), 'update')),
      schemaText: JSON.stringify(definitionOf('post')),
    });
  });

  afterEach(() => rm(root, { recursive: true, force: true }));

  const options = () => ({
    schemasDir: join(contentDir, 'schemas'),
    migrationsDir: join(contentDir, 'migrations'),
    label: 'x',
    allowDestructive: false,
    dryRun: false,
  });

  it('creates a type: four paths relative to apps/cms-api, and the generator agrees', async () => {
    const files = await folder.write(
      await changeFor(definitionOf('page-cv-b'), 'create', [
        { fileName: 'schema.graphql', text: 'type Query\n' },
      ]),
    );
    expect(files).toEqual([
      'content/schemas/page-cv-b/schema.json',
      'content/migrations/0002_page_cv_b.sql',
      'content/migrations/snapshot.json',
      'content/schema.graphql',
    ]);
    expect(await readFile(join(contentDir, 'schema.graphql'), 'utf8')).toBe('type Query\n');
    await expect(checkContentMigrations(options())).resolves.toMatchObject({
      status: 'no-changes',
    });
  });

  it('updates a type in place with the next migration', async () => {
    const files = await folder.write(
      await changeFor(definitionOf('post', ['title', 'note']), 'update'),
    );
    expect(files).toContain('content/migrations/0002_post.sql');
    await expect(checkContentMigrations(options())).resolves.toMatchObject({
      status: 'no-changes',
    });
  });

  it('reads the folder with the last migration sequence, uncommitted files included', async () => {
    await writeFile(join(contentDir, 'migrations', '0009_hand.sql'), '-- hand\n');
    const state = await folder.read();
    expect(state).toMatchObject({ status: 'loaded', lastSequence: 9 });
  });

  it('reads an invalid schema file as unloadable, without a path', async () => {
    await writeFile(schemaFilePath(join(contentDir, 'schemas'), 'post'), '{not json');
    expect(await folder.read()).toEqual({ status: 'unloadable' });
  });

  it('puts every file back and removes the created folder when a write fails late', async () => {
    const before = await listing();
    const change = await changeFor(definitionOf('page-cv-b'), 'create', [
      { fileName: 'schema.graphql', text: 'ok\n' },
      { fileName: 'missing-dir/out.graphql', text: 'fails\n' },
    ]);
    await expect(folder.write(change)).rejects.toBeInstanceOf(ContentFolderError);
    expect(await listing()).toEqual(before);
  });

  it('restores the replaced schema file and snapshot on a failed update', async () => {
    const before = await listing();
    const change = await changeFor(definitionOf('post', ['title', 'note']), 'update', [
      { fileName: 'missing-dir/out.graphql', text: 'fails\n' },
    ]);
    await expect(folder.write(change)).rejects.toBeInstanceOf(ContentFolderError);
    expect(await listing()).toEqual(before);
  });

  it('fails the error without file-system detail', async () => {
    const change = await changeFor(definitionOf('page-cv-b'), 'create', [
      { fileName: 'missing-dir/out.graphql', text: 'x' },
    ]);
    const failure = await folder.write(change).catch((error: unknown) => error);
    expect(String((failure as Error).message)).not.toContain(root);
    expect((failure as Error).message).not.toMatch(/ENOENT/);
  });

  describe('delete', () => {
    const removal = (over: Partial<ContentFolderChange> = {}): ContentFolderChange => ({
      mode: 'delete',
      slug: 'post',
      schemaText: null,
      migration: null,
      snapshot: null,
      derivedFiles: [],
      ...over,
    });

    it('removes the schema file and its folder', async () => {
      expect(await folder.write(removal())).toEqual(['content/schemas/post/schema.json']);
      expect(await readdir(join(contentDir, 'schemas'))).toEqual([]);
    });

    it('brings the type back when a later write fails', async () => {
      const before = await listing();
      const change = removal({ derivedFiles: [{ fileName: 'missing-dir/x', text: '' }] });
      await expect(folder.write(change)).rejects.toBeInstanceOf(ContentFolderError);
      expect(await listing()).toEqual(before);
    });

    it('refuses a type folder that holds another file and changes nothing', async () => {
      await writeFile(join(contentDir, 'schemas', 'post', 'notes.md'), 'mine');
      const before = await listing();
      await expect(folder.write(removal())).rejects.toBeInstanceOf(ContentFolderStrayFileError);
      expect(await listing()).toEqual(before);
    });

    it('refuses a symbolic link in place of the type folder', async () => {
      const outside = join(root, 'outside');
      await mkdir(outside);
      await writeFile(join(outside, 'schema.json'), '{}');
      await symlink(outside, join(contentDir, 'schemas', 'linked'));
      await expect(folder.write(removal({ slug: 'linked' }))).rejects.toBeInstanceOf(
        ContentFolderError,
      );
      expect(await readdir(outside)).toEqual(['schema.json']);
    });
  });

  it('refuses a second create of the same folder', async () => {
    const change = await changeFor(definitionOf('page-cv-b'), 'create');
    await folder.write(change);
    await expect(
      folder.write(await changeFor(definitionOf('page-cv-b'), 'create')),
    ).rejects.toBeInstanceOf(ContentFolderExistsError);
  });

  it('keeps the first writer when two creates race', async () => {
    const change = await changeFor(definitionOf('page-cv-b'), 'create');
    const results = await Promise.allSettled([folder.write(change), folder.write(change)]);
    expect(results.filter(({ status }) => status === 'fulfilled')).toHaveLength(1);
    await expect(checkContentMigrations(options())).resolves.toMatchObject({
      status: 'no-changes',
    });
  });

  it('refuses a slug that resolves outside schemas/, also when called directly', async () => {
    const before = await listing(root);
    for (const slug of ['../x', 'a/b', '..', 'a\\b', '/etc/x', 'a\0b', '.', '']) {
      const change = { ...(await changeFor(definitionOf('ok'), 'create')), slug };
      await expect(folder.write(change)).rejects.toBeInstanceOf(ContentFolderError);
    }
    expect(await listing(root)).toEqual(before);
  });

  it('refuses a derived file or migration name that leaves the content folder', async () => {
    const before = await listing(root);
    const create = await changeFor(definitionOf('page-cv-b'), 'create');
    await expect(
      folder.write({ ...create, derivedFiles: [{ fileName: '../escape.txt', text: 'x' }] }),
    ).rejects.toBeInstanceOf(ContentFolderError);
    await expect(
      folder.write({
        ...create,
        migration: create.migration && { ...create.migration, fileName: '../0002_x.sql' },
      }),
    ).rejects.toBeInstanceOf(ContentFolderError);
    expect(await listing(root)).toEqual(before);
  });

  describe('symbolic links', () => {
    let outside: string;

    beforeEach(async () => {
      outside = join(root, 'outside');
      await mkdir(outside);
    });

    it('refuses a symlinked type folder', async () => {
      const change = await changeFor(definitionOf('post', ['title', 'note']), 'update');
      await rename(join(contentDir, 'schemas', 'post'), join(root, 'moved'));
      await symlink(outside, join(contentDir, 'schemas', 'post'));
      await expect(folder.write(change)).rejects.toBeInstanceOf(ContentFolderError);
      expect(await readdir(outside)).toEqual([]);
    });

    it('refuses a symlinked derived file', async () => {
      await writeFile(join(outside, 'target.txt'), 'keep');
      await symlink(join(outside, 'target.txt'), join(contentDir, 'schema.graphql'));
      const change = await changeFor(definitionOf('page-cv-b'), 'create', [
        { fileName: 'schema.graphql', text: 'x\n' },
      ]);
      await expect(folder.write(change)).rejects.toBeInstanceOf(ContentFolderError);
      expect(await readdir(outside)).toEqual(['target.txt']);
      expect(await readFile(join(outside, 'target.txt'), 'utf8')).toBe('keep');
    });

    it('refuses a symlinked migrations folder', async () => {
      const change = await changeFor(definitionOf('page-cv-b'), 'create');
      await rename(join(contentDir, 'migrations'), join(root, 'moved'));
      await symlink(outside, join(contentDir, 'migrations'));
      await expect(folder.write(change)).rejects.toBeInstanceOf(ContentFolderError);
      expect(await readdir(outside)).toEqual([]);
    });
  });
  describe('schema file reads', () => {
    const schemas = () => join(contentDir, 'schemas');
    let outside: string;

    beforeEach(async () => {
      outside = join(root, 'outside');
      await mkdir(outside);
      await writeFile(join(outside, 'schema.json'), '{"displayName":"Outside"}');
    });

    it('lists the real type folders in slug order and keeps the file text byte for byte', async () => {
      await mkdir(join(schemas(), 'alpha'));
      const text = '{ "slug":  "alpha" }\n\n';
      await writeFile(join(schemas(), 'alpha', 'schema.json'), text);

      expect(await folder.listTypeFolders()).toEqual(['alpha', 'post']);
      expect(await folder.readSchemaFile('alpha')).toBe(text);
    });

    it('skips and reads as null every entry that is not a real type folder', async () => {
      await writeFile(join(schemas(), 'stray.json'), '{}');
      await writeFile(join(schemas(), '.DS_Store'), 'x');
      await mkdir(join(schemas(), 'empty'));
      await mkdir(join(schemas(), 'Bad_Name'));
      await writeFile(join(schemas(), 'Bad_Name', 'schema.json'), '{}');
      await symlink(outside, join(schemas(), 'linked'));
      await mkdir(join(schemas(), 'linkfile'));
      await symlink(join(outside, 'schema.json'), join(schemas(), 'linkfile', 'schema.json'));

      expect(await folder.listTypeFolders()).toEqual(['post']);
      for (const slug of ['empty', 'linked', 'linkfile', 'missing', 'stray']) {
        expect(await folder.readSchemaFile(slug)).toBeNull();
      }
    });

    it('gives an empty list when schemas/ is missing', async () => {
      await rm(schemas(), { recursive: true, force: true });
      expect(await folder.listTypeFolders()).toEqual([]);
    });

    it.each(['..', 'a/b', '', 'Upper'])('throws for the slug %j', async (slug) => {
      await expect(folder.readSchemaFile(slug)).rejects.toBeInstanceOf(ContentFolderError);
    });

    it('throws an error without a path when the read fails', async () => {
      await rm(schemas(), { recursive: true, force: true });
      await writeFile(schemas(), 'not a folder');

      const failure = await folder.readSchemaFile('post').catch((error: unknown) => error);
      expect(failure).toBeInstanceOf(ContentFolderError);
      expect((failure as Error).message).not.toContain(root);
      await expect(folder.listTypeFolders()).rejects.toBeInstanceOf(ContentFolderError);
    });
  });
});
