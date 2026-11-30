import type { ContentTypeDefinition } from '../domain/DefinitionSchema.rules';
import { buildSnapshot } from '../domain/SqlGenerator.rules';
import {
  ContentFolderExistsError,
  type ContentFolder,
  type ContentFolderChange,
  type ContentFolderState,
  type DerivedContentFile,
} from './ContentEngine.port';
import { ContentTypeFilesService } from './ContentTypeFiles.service';

function definitionOf(slug: string, fieldNames: string[] = ['title']): ContentTypeDefinition {
  return {
    slug,
    displayName: slug,
    kind: 'collection',
    draftAndPublish: false,
    fields: fieldNames.map((name) => ({ name, type: 'string' as const })),
  };
}

const SDL_FILE: DerivedContentFile = {
  fileName: 'schema.graphql',
  render: (definitions) => definitions.map(({ slug }) => slug).join(','),
};

class FakeContentFolder implements ContentFolder {
  written: ContentFolderChange[] = [];
  writeError: Error | null = null;
  constructor(public state: ContentFolderState) {}

  read(): Promise<ContentFolderState> {
    return Promise.resolve(this.state);
  }

  schemaTexts = new Map<string, string>();

  listTypeFolders(): Promise<string[]> {
    return Promise.resolve([...this.schemaTexts.keys()].sort());
  }

  readSchemaFile(slug: string): Promise<string | null> {
    return Promise.resolve(this.schemaTexts.get(slug) ?? null);
  }

  write(change: ContentFolderChange): Promise<string[]> {
    if (this.writeError !== null) return Promise.reject(this.writeError);
    this.written.push(change);
    return Promise.resolve([`content/schemas/${change.slug}/schema.json`]);
  }
}

function folderWith(definitions: ContentTypeDefinition[], lastSequence = 1): FakeContentFolder {
  return new FakeContentFolder({
    status: 'loaded',
    definitions,
    snapshot: buildSnapshot(definitions),
    lastSequence,
  });
}

function save(folder: ContentFolder, definition: unknown, mode: 'create' | 'update') {
  return new ContentTypeFilesService(folder).saveDefinition({
    definition,
    mode,
    derivedFiles: [SDL_FILE],
  });
}

describe('ContentTypeFilesService.saveDefinition', () => {
  it('creates a type: schema file, next migration, snapshot and derived file', async () => {
    const folder = folderWith([definitionOf('alpha')], 3);
    const outcome = await save(folder, definitionOf('page-cv-b'), 'create');

    expect(outcome).toEqual({
      status: 'saved',
      files: ['content/schemas/page-cv-b/schema.json'],
      migration: '0004_page_cv_b.sql',
    });
    const [change] = folder.written;
    expect(change?.mode).toBe('create');
    expect(change?.schemaText).toBe(`${JSON.stringify(definitionOf('page-cv-b'), null, 2)}\n`);
    expect(change?.migration?.sql).toContain('page_cv_b');
    expect(Object.keys(change?.migration?.snapshot.contentTypes ?? {})).toEqual([
      'alpha',
      'page-cv-b',
    ]);
  });

  it('renders each derived file from the full new set of definitions', async () => {
    const folder = folderWith([definitionOf('zeta'), definitionOf('alpha')]);
    await save(folder, definitionOf('mid'), 'create');
    expect(folder.written[0]?.derivedFiles).toEqual([
      { fileName: 'schema.graphql', text: 'alpha,mid,zeta' },
    ]);
  });

  it('updates a type with the label <slug>_update, each dash written as underscore', async () => {
    const folder = folderWith([definitionOf('page-cv-b')], 7);
    const outcome = await save(folder, definitionOf('page-cv-b', ['title', 'summary']), 'update');
    expect(outcome).toMatchObject({ status: 'saved', migration: '0008_page_cv_b_update.sql' });
  });

  it('writes no migration and leaves the snapshot alone for an unchanged definition', async () => {
    const folder = folderWith([definitionOf('alpha')]);
    const outcome = await save(folder, definitionOf('alpha'), 'update');
    expect(outcome).toMatchObject({ status: 'saved', migration: null });
    expect(folder.written[0]?.migration).toBeNull();
  });

  it('leaves the old file of the same slug out of the validation in update mode only', async () => {
    const folder = folderWith([definitionOf('alpha')]);
    expect(await save(folder, definitionOf('alpha', ['title', 'note']), 'update')).toMatchObject({
      status: 'saved',
    });
  });

  it('refuses a create whose slug already has a folder', async () => {
    const folder = folderWith([definitionOf('alpha')]);
    expect(await save(folder, definitionOf('alpha'), 'create')).toEqual({ status: 'file-exists' });
    expect(folder.written).toHaveLength(0);
  });

  it('answers file-exists when the folder appears between the check and the write', async () => {
    const folder = folderWith([definitionOf('alpha')]);
    folder.writeError = new ContentFolderExistsError();
    expect(await save(folder, definitionOf('beta'), 'create')).toEqual({ status: 'file-exists' });
  });

  it('refuses an update of a type with no schema file', async () => {
    const folder = folderWith([definitionOf('alpha')]);
    expect(await save(folder, definitionOf('beta'), 'update')).toEqual({
      status: 'file-not-found',
    });
    expect(folder.written).toHaveLength(0);
  });

  it('refuses an invalid definition with the errors and writes nothing', async () => {
    const folder = folderWith([definitionOf('alpha')]);
    const outcome = await save(folder, { ...definitionOf('beta'), fields: 'x' }, 'create');
    expect(outcome.status).toBe('invalid');
    expect(folder.written).toHaveLength(0);
  });

  it('refuses the reserved slug schema-save as invalid', async () => {
    const folder = folderWith([]);
    const outcome = await save(folder, definitionOf('schema-save'), 'create');
    expect(outcome).toMatchObject({ status: 'invalid', errors: [{ path: ['slug'] }] });
  });

  it('refuses a slug that is not a safe folder name before any path is built', async () => {
    const folder = folderWith([]);
    for (const slug of ['../x', 'a/b', '..', 'a\\b', '/etc', 'a\0b']) {
      expect((await save(folder, definitionOf(slug), 'create')).status).toBe('invalid');
    }
    expect(folder.written).toHaveLength(0);
  });

  it('refuses a folder that does not load', async () => {
    const folder = new FakeContentFolder({ status: 'unloadable' });
    expect(await save(folder, definitionOf('beta'), 'create')).toEqual({
      status: 'folder-pending',
    });
  });

  it('refuses a folder that is out of step with the snapshot', async () => {
    const folder = folderWith([definitionOf('alpha')]);
    folder.state = {
      status: 'loaded',
      definitions: [definitionOf('alpha'), definitionOf('pending')],
      snapshot: buildSnapshot([definitionOf('alpha')]),
      lastSequence: 1,
    };
    expect(await save(folder, definitionOf('beta'), 'create')).toEqual({
      status: 'folder-pending',
    });
    expect(folder.written).toHaveLength(0);
  });

  it('refuses a destructive change and lists it', async () => {
    const folder = folderWith([definitionOf('alpha', ['title', 'body'])]);
    const outcome = await save(folder, definitionOf('alpha', ['title']), 'update');
    expect(outcome).toMatchObject({
      status: 'destructive',
      changes: [{ description: expect.stringContaining('body') as string }],
    });
    expect(folder.written).toHaveLength(0);
  });

  it('lets an unexpected write failure through for the caller to map', async () => {
    const folder = folderWith([]);
    folder.writeError = new Error('disk');
    await expect(save(folder, definitionOf('beta'), 'create')).rejects.toThrow('disk');
  });
});

describe('ContentTypeFilesService schema file reads', () => {
  it('lists the slugs in order with the file displayName, null when missing, not a string or unparsable', async () => {
    const folder = folderWith([]);
    folder.schemaTexts.set('b-type', '{"displayName": "B type"}');
    folder.schemaTexts.set('a-type', '{"slug": "a-type"}');
    folder.schemaTexts.set('c-type', '{"displayName": 3}');
    folder.schemaTexts.set('d-type', '{ not json');
    folder.schemaTexts.set('e-type', '[]');

    const entries = await new ContentTypeFilesService(folder).listSchemaFiles();

    expect(entries).toEqual([
      { slug: 'a-type', displayName: null },
      { slug: 'b-type', displayName: 'B type' },
      { slug: 'c-type', displayName: null },
      { slug: 'd-type', displayName: null },
      { slug: 'e-type', displayName: null },
    ]);
  });

  it('reads the file text byte for byte, null when there is no file', async () => {
    const folder = folderWith([]);
    const text = '{  "slug":"a-type" }\n';
    folder.schemaTexts.set('a-type', text);
    const service = new ContentTypeFilesService(folder);

    expect(await service.readSchemaFile('a-type')).toEqual({ slug: 'a-type', json: text });
    expect(await service.readSchemaFile('missing')).toBeNull();
  });
});
