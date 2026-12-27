import type { ContentTypeDefinition } from '../domain/DefinitionSchema.rules';
import { buildSnapshot, type DestructiveDecision } from '../domain/SqlGenerator.rules';
import {
  ContentFolderExistsError,
  ContentFolderStrayFileError,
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

function save(
  folder: ContentFolder,
  definition: unknown,
  mode: 'create' | 'update',
  destructive?: DestructiveDecision,
) {
  return new ContentTypeFilesService(folder).saveDefinition({
    definition,
    mode,
    derivedFiles: [SDL_FILE],
    ...(destructive === undefined ? {} : { destructive }),
  });
}

function decisionOf(action: DestructiveDecision['action'], targets: string[]): DestructiveDecision {
  return { action, targets, decidedBy: 7, decidedOn: '2026-12-01' };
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
    expect(Object.keys(change?.snapshot?.contentTypes ?? {})).toEqual(['alpha', 'page-cv-b']);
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
    expect(folder.written[0]).toMatchObject({ migration: null, snapshot: null });
  });

  it('writes the snapshot and no migration when only definition metadata changes', async () => {
    const folder = folderWith([definitionOf('alpha')]);
    const renamed = { ...definitionOf('alpha'), displayName: 'Renamed' };
    expect(await save(folder, renamed, 'update')).toMatchObject({
      status: 'saved',
      migration: null,
    });
    const [change] = folder.written;
    expect(change?.migration).toBeNull();
    expect(change?.snapshot?.contentTypes.alpha?.definition.displayName).toBe('Renamed');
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

  describe('with the owner confirmation', () => {
    const withBody = () => folderWith([definitionOf('alpha', ['title', 'body'])]);
    const dropBody = definitionOf('alpha', ['title']);

    it('lists the changes and whether schema-only is allowed when no decision came', async () => {
      const folder = withBody();
      expect(await save(folder, dropBody, 'update')).toEqual({
        status: 'destructive',
        changes: [
          { target: 'alpha.body', description: 'Drop column alpha.body', kind: 'drop-column' },
        ],
        schemaOnlyAllowed: true,
      });
      expect(folder.written).toHaveLength(0);
    });

    it.each([
      ['a missing target', []],
      ['an extra target', ['alpha.body', 'alpha.title']],
      ['a repeated target', ['alpha.body', 'alpha.body']],
      ['a foreign target', ['beta.body']],
    ])('refuses a decision with %s and writes nothing', async (_name, targets) => {
      const folder = withBody();
      const outcome = await save(folder, dropBody, 'update', decisionOf('apply', targets));
      expect(outcome).toMatchObject({ status: 'destructive', schemaOnlyAllowed: true });
      expect(folder.written).toHaveLength(0);
    });

    it('writes the drop with a Discards line on apply', async () => {
      const folder = withBody();
      const outcome = await save(folder, dropBody, 'update', decisionOf('apply', ['alpha.body']));
      expect(outcome).toMatchObject({ status: 'saved' });
      const [change] = folder.written;
      const migration = change?.migration;
      expect(migration?.sql).toContain('-- Discards alpha.body: owner 7, 2026-12-01, schema save');
      expect(migration?.sql).toContain('DROP COLUMN "body"');
      expect(change?.snapshot?.kept).toBeUndefined();
    });

    it('writes the kept snapshot and no migration on schema-only', async () => {
      const folder = withBody();
      const outcome = await save(
        folder,
        dropBody,
        'update',
        decisionOf('schema-only', ['alpha.body']),
      );
      expect(outcome).toMatchObject({ status: 'saved', migration: null });
      const [change] = folder.written;
      expect(change?.migration).toBeNull();
      expect(change?.snapshot?.kept).toEqual([{ target: 'alpha.body' }]);
    });

    it('writes a Kept line when the same save also needs SQL', async () => {
      const folder = withBody();
      const next = definitionOf('alpha', ['title', 'note']);
      await save(folder, next, 'update', decisionOf('schema-only', ['alpha.body']));
      const sql = folder.written[0]?.migration?.sql;
      expect(sql).toContain('-- Kept alpha.body: owner 7, 2026-12-01, schema save');
      expect(sql).toContain('ADD COLUMN "note"');
      expect(sql).not.toContain('DROP COLUMN');
    });

    it('refuses schema-only for a type change and answers schemaOnlyAllowed false', async () => {
      const folder = folderWith([definitionOf('alpha', ['title'])]);
      const changed = {
        ...definitionOf('alpha'),
        fields: [{ name: 'title', type: 'integer' }],
      };
      const outcome = await save(
        folder,
        changed,
        'update',
        decisionOf('schema-only', ['alpha.title']),
      );
      expect(outcome).toMatchObject({
        status: 'destructive',
        changes: [{ target: 'alpha.title', kind: 'change-type' }],
        schemaOnlyAllowed: false,
      });
      expect(folder.written).toHaveLength(0);
    });

    it('ignores a decision when the plan deletes nothing', async () => {
      const folder = folderWith([definitionOf('alpha')]);
      const outcome = await save(
        folder,
        definitionOf('alpha', ['title', 'note']),
        'update',
        decisionOf('apply', ['alpha.body']),
      );
      expect(outcome).toMatchObject({ status: 'saved' });
      expect(folder.written[0]?.migration?.sql).not.toContain('Discards');
    });
  });

  it('lets an unexpected write failure through for the caller to map', async () => {
    const folder = folderWith([]);
    folder.writeError = new Error('disk');
    await expect(save(folder, definitionOf('beta'), 'create')).rejects.toThrow('disk');
  });
});

describe('ContentTypeFilesService.deleteDefinition', () => {
  const remove = (folder: ContentFolder, slug: string, destructive?: DestructiveDecision) =>
    new ContentTypeFilesService(folder).deleteDefinition({
      slug,
      derivedFiles: [SDL_FILE],
      ...(destructive === undefined ? {} : { destructive }),
    });
  const twoTypes = () => folderWith([definitionOf('alpha'), definitionOf('page-b')], 3);

  it('lists the tables and writes nothing until the owner confirms', async () => {
    const folder = twoTypes();
    expect(await remove(folder, 'page-b')).toEqual({
      status: 'destructive',
      changes: [{ target: 'page_b', description: 'Drop table page_b', kind: 'drop-table' }],
      schemaOnlyAllowed: true,
    });
    expect(folder.written).toHaveLength(0);
  });

  it('drops the tables on apply and leaves the other types in every file', async () => {
    const folder = twoTypes();
    const outcome = await remove(folder, 'page-b', decisionOf('apply', ['page_b']));
    expect(outcome).toMatchObject({ status: 'saved', migration: '0004_page_b_delete.sql' });
    const [change] = folder.written;
    expect(change).toMatchObject({
      mode: 'delete',
      slug: 'page-b',
      schemaText: null,
      derivedFiles: [{ fileName: 'schema.graphql', text: 'alpha' }],
    });
    expect(change?.migration?.sql).toContain('-- Discards page_b: owner 7');
    expect(change?.migration?.sql).toContain('DROP TABLE "content"."page_b"');
    expect(Object.keys(change?.snapshot?.contentTypes ?? {})).toEqual(['alpha']);
  });

  it('keeps the tables and writes no migration on schema-only', async () => {
    const folder = twoTypes();
    const outcome = await remove(folder, 'page-b', decisionOf('schema-only', ['page_b']));
    expect(outcome).toMatchObject({ status: 'saved', migration: null });
    expect(folder.written[0]?.snapshot?.kept).toEqual([{ target: 'page_b' }]);
  });

  it('refuses an unknown type, a folder out of step and a folder with other files', async () => {
    expect(await remove(twoTypes(), 'nope')).toEqual({ status: 'file-not-found' });

    const pending = twoTypes();
    if (pending.state.status !== 'loaded') throw new Error('not loaded');
    pending.state = { ...pending.state, snapshot: buildSnapshot([definitionOf('alpha')]) };
    expect(await remove(pending, 'alpha')).toEqual({ status: 'folder-pending' });

    const stray = twoTypes();
    stray.writeError = new ContentFolderStrayFileError();
    expect(await remove(stray, 'page-b', decisionOf('apply', ['page_b']))).toEqual({
      status: 'folder-pending',
    });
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
