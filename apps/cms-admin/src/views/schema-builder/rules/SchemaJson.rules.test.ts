import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import {
  createNewSchemaTree,
  MAX_IMPORT_DEPTH,
  MAX_IMPORT_FIELDS,
  schemaTreeReducer,
  type SchemaTree,
} from '../canvas/SchemaTree.reducer';
import { fieldIdOfErrorPath, formatErrorPath } from './SchemaErrorPath.rules';
import { parseSchemaJson, serializeSchemaTree } from './SchemaJson.rules';

const SCHEMAS_DIR = join(__dirname, '../../../../../cms-api/content/schemas');
const schemaFiles = readdirSync(SCHEMAS_DIR, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

interface ExportedType {
  fields: Record<string, unknown>[];
  [key: string]: unknown;
}

function exportedOf(tree: SchemaTree): ExportedType {
  return JSON.parse(serializeSchemaTree(tree).json) as ExportedType;
}

function load(text: string): SchemaTree {
  const result = parseSchemaJson(text);
  if (!result.ok) throw new Error(`refused: ${result.refusal}`);
  return schemaTreeReducer(createNewSchemaTree(), { type: 'load', tree: result.tree });
}

describe('schema files round trip', () => {
  it('finds the repository schemas', () => {
    expect([...schemaFiles].sort()).toEqual([
      'common-text',
      'cv-common-text',
      'cv-profile',
      'en-vocab',
      'footer',
      'header',
      'module-auth',
      'module-consent',
      'page-cv-a',
      'page-cv-b',
      'page-not-found',
      'page-status',
    ]);
  });

  it.each(schemaFiles)('%s keeps the same JSON value', (name) => {
    const text = readFileSync(join(SCHEMAS_DIR, name, 'schema.json'), 'utf8');
    const { json, definition } = serializeSchemaTree(load(text));
    expect(JSON.parse(json)).toEqual(JSON.parse(text));
    expect(definition).toEqual(JSON.parse(text));
    expect(json.endsWith('}\n')).toBe(true);
  });
});

describe('parseSchemaJson refusals', () => {
  it('refuses text that is not JSON', () => {
    expect(parseSchemaJson('{ nope')).toEqual({ ok: false, refusal: 'notJson' });
  });

  it('refuses an array and a scalar', () => {
    expect(parseSchemaJson('[]')).toEqual({ ok: false, refusal: 'notObject' });
    expect(parseSchemaJson('3')).toEqual({ ok: false, refusal: 'notObject' });
  });

  it('refuses a root without a fields array', () => {
    expect(parseSchemaJson('{"slug":"a"}')).toEqual({ ok: false, refusal: 'fieldsMissing' });
  });

  it('refuses a component without fields at any level', () => {
    const text = JSON.stringify({
      slug: 'a',
      fields: [{ name: 'c', type: 'component', fields: [{ name: 'd', type: 'component' }] }],
    });
    expect(parseSchemaJson(text)).toEqual({ ok: false, refusal: 'fieldsMissing' });
  });

  it('refuses a field that is not an object', () => {
    expect(parseSchemaJson('{"slug":"a","fields":["x"]}')).toEqual({
      ok: false,
      refusal: 'fieldNotObject',
    });
  });
});

describe('kept keys', () => {
  it('writes unknown keys last and keeps them unchanged', () => {
    const text = JSON.stringify({
      zeta: { a: 1 },
      fields: [{ extra: [1], type: 'text', name: 'a' }],
      slug: 's',
    });
    const exported = exportedOf(load(text));
    expect(Object.keys(exported)).toEqual(['slug', 'fields', 'zeta']);
    expect(Object.keys(exported.fields[0] ?? {})).toEqual(['name', 'type', 'extra']);
    expect(exported.zeta).toEqual({ a: 1 });
  });

  it('keeps a wrongly typed known key as an unknown key', () => {
    const text = JSON.stringify({
      slug: 's',
      fields: [{ name: 'a', type: 'text', required: 'yes' }],
    });
    expect(exportedOf(load(text)).fields[0]?.required).toBe('yes');
  });

  it('keeps held default keys and drops unheld default values', () => {
    const held = load(
      JSON.stringify({
        slug: 's',
        kind: 'collection',
        draftAndPublish: true,
        fields: [{ name: 'a', type: 'text', required: false }],
      }),
    );
    expect(exportedOf(held)).toMatchObject({
      kind: 'collection',
      draftAndPublish: true,
      fields: [{ required: false }],
    });
    const bare = schemaTreeReducer(load('{"slug":"s","fields":[]}'), {
      type: 'setTypeKey',
      key: 'kind',
      value: undefined,
    });
    expect(exportedOf(bare)).toEqual({ slug: 's', fields: [] });
  });

  it('round-trips linkOnly, and exports none when the file has none', () => {
    const text = JSON.stringify({ slug: 's', linkOnly: true, fields: [] });
    expect(exportedOf(load(text))).toEqual({ slug: 's', linkOnly: true, fields: [] });
    const off = JSON.stringify({ slug: 's', linkOnly: false, fields: [] });
    expect(exportedOf(load(off))).toEqual({ slug: 's', linkOnly: false, fields: [] });
    expect(exportedOf(load('{"slug":"s","fields":[]}'))).not.toHaveProperty('linkOnly');
  });

  it('keeps a non-boolean linkOnly as given for the validator', () => {
    const text = JSON.stringify({ slug: 's', linkOnly: 'yes', fields: [] });
    expect(exportedOf(load(text)).linkOnly).toBe('yes');
  });

  it('writes a non-default optional key that was not held', () => {
    const tree: SchemaTree = {
      ...load('{"slug":"s","fields":[{"name":"a","type":"text"}]}'),
      kind: 'single',
    };
    expect(exportedOf(tree).kind).toBe('single');
  });

  it('orders keys as content-schema.md', () => {
    const text = JSON.stringify({
      fields: [
        {
          fields: [],
          width: 'full',
          sensitive: true,
          required: true,
          repeatable: true,
          component: 'c',
          type: 'component',
          displayName: 'C',
          name: 'c',
        },
      ],
      linkOnly: true,
      draftAndPublish: false,
      kind: 'single',
      displayName: 'S',
      slug: 's',
    });
    const parsed = exportedOf(load(text));
    expect(Object.keys(parsed)).toEqual([
      'slug',
      'displayName',
      'kind',
      'draftAndPublish',
      'linkOnly',
      'fields',
    ]);
    expect(Object.keys(parsed.fields[0] ?? {})).toEqual([
      'name',
      'displayName',
      'type',
      'component',
      'repeatable',
      'required',
      'sensitive',
      'width',
      'fields',
    ]);
  });
});

describe('error paths', () => {
  const tree = load(
    JSON.stringify({
      slug: 's',
      fields: [
        { name: 'a', type: 'text' },
        { name: 'c', type: 'component', fields: [{ name: 'x', type: 'text' }] },
      ],
    }),
  );
  const first = tree.fields[0]!;
  const component = tree.fields[1]!;

  it('maps root errors to no field', () => {
    expect(fieldIdOfErrorPath(tree, ['slug'])).toEqual({ fieldId: null, key: 'slug' });
    expect(fieldIdOfErrorPath(tree, [])).toEqual({ fieldId: null, key: undefined });
  });

  it('keeps the list position an error path ends on', () => {
    expect(fieldIdOfErrorPath(tree, ['fields', 0, 'options', 1])).toEqual({
      fieldId: first.id,
      key: 'options',
      itemIndex: 1,
    });
  });

  it('maps a field and a nested field with their key', () => {
    expect(fieldIdOfErrorPath(tree, ['fields', 0, 'name'])).toEqual({
      fieldId: first.id,
      key: 'name',
    });
    expect(fieldIdOfErrorPath(tree, ['fields', 1])).toEqual({
      fieldId: component.id,
      key: undefined,
    });
    expect(fieldIdOfErrorPath(tree, ['fields', 1, 'fields', 0, 'type'])).toEqual({
      fieldId: component.fields[0]!.id,
      key: 'type',
    });
  });

  it('maps an index that is gone to nowhere', () => {
    expect(fieldIdOfErrorPath(tree, ['fields', 9, 'name'])).toEqual({
      fieldId: null,
      key: undefined,
    });
  });

  it('formats paths', () => {
    expect(formatErrorPath(['fields', 5, 'fields', 2, 'name'])).toBe('fields[5].fields[2].name');
    expect(formatErrorPath(['slug'])).toBe('slug');
    expect(formatErrorPath([])).toBe('');
  });

  it('refuses more fields than the cap across all levels, and accepts exactly the cap', () => {
    const flat = (count: number) =>
      Array.from({ length: count }, (_, index) => ({ name: `f${index}`, type: 'string' }));
    const nested = (count: number) => ({
      slug: 'a',
      fields: [{ name: 'box', type: 'component', fields: flat(count - 1) }],
    });
    expect(parseSchemaJson(JSON.stringify({ slug: 'a', fields: flat(MAX_IMPORT_FIELDS) })).ok).toBe(
      true,
    );
    expect(
      parseSchemaJson(JSON.stringify({ slug: 'a', fields: flat(MAX_IMPORT_FIELDS + 1) })),
    ).toEqual({
      ok: false,
      refusal: 'tooManyFields',
    });
    expect(parseSchemaJson(JSON.stringify(nested(MAX_IMPORT_FIELDS + 1)))).toEqual({
      ok: false,
      refusal: 'tooManyFields',
    });
  });

  it('refuses fields nested deeper than the import depth bound, however few they are', () => {
    const nestedBoxes = (levels: number): unknown =>
      levels === 0
        ? { name: 'leaf', type: 'string' }
        : { name: `box${levels}`, type: 'component', fields: [nestedBoxes(levels - 1)] };
    const withLevels = (levels: number) =>
      JSON.stringify({ slug: 'a', fields: [nestedBoxes(levels - 1)] });
    expect(parseSchemaJson(withLevels(MAX_IMPORT_DEPTH)).ok).toBe(true);
    expect(parseSchemaJson(withLevels(MAX_IMPORT_DEPTH + 1))).toEqual({
      ok: false,
      refusal: 'tooDeep',
    });
    expect(parseSchemaJson(withLevels(400))).toEqual({ ok: false, refusal: 'tooDeep' });
  });
});

describe('new field types and keys', () => {
  const definition = {
    slug: 'sample',
    fields: [
      { name: 'a', type: 'integer', unsigned: true, required: true },
      { name: 'b', type: 'biginteger' },
      { name: 'c', type: 'float' },
      { name: 'd', type: 'double' },
      { name: 'e', type: 'time', displayName: 'Opens at' },
      { name: 'f', type: 'enumeration', options: ['draft', 'live'], required: false },
      { name: 'g', type: 'integer', unsigned: false },
    ],
  };

  it('exports an imported file with the new types and keys as the same JSON value', () => {
    const result = parseSchemaJson(JSON.stringify(definition));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const tree = schemaTreeReducer(createNewSchemaTree(), { type: 'load', tree: result.tree });
    expect(JSON.parse(serializeSchemaTree(tree).json)).toEqual(definition);
  });

  it('writes unsigned and options after type and before the other keys', () => {
    const result = parseSchemaJson(
      JSON.stringify({
        slug: 's',
        fields: [{ required: true, options: ['x'], unsigned: true, type: 'integer', name: 'n' }],
      }),
    );
    if (!result.ok) throw new Error('import refused');
    const tree = schemaTreeReducer(createNewSchemaTree(), { type: 'load', tree: result.tree });
    expect(Object.keys(exportedOf(tree).fields[0]!)).toEqual([
      'name',
      'type',
      'unsigned',
      'options',
      'required',
    ]);
  });

  it('keeps options that are not a list of text as an unknown key', () => {
    const result = parseSchemaJson(
      JSON.stringify({ slug: 's', fields: [{ name: 'n', type: 'enumeration', options: [1] }] }),
    );
    if (!result.ok) throw new Error('import refused');
    const field = result.tree.fields[0]!;
    expect(field.options).toBeUndefined();
    expect(field.unknownKeys).toEqual({ options: [1] });
  });

  it('writes default after options and round trips a file with defaults', () => {
    const file = {
      slug: 's',
      fields: [
        { name: 'a', type: 'integer', unsigned: true, default: 7, required: true },
        { name: 'b', type: 'enumeration', options: ['x', 'y'], default: 'y' },
        { name: 'c', type: 'boolean', default: false },
        { name: 'd', type: 'json', default: { k: [1] } },
      ],
    };
    const result = parseSchemaJson(JSON.stringify(file));
    if (!result.ok) throw new Error('import refused');
    const tree = schemaTreeReducer(createNewSchemaTree(), { type: 'load', tree: result.tree });
    expect(JSON.parse(serializeSchemaTree(tree).json)).toEqual(file);
    expect(Object.keys(exportedOf(tree).fields[0]!)).toEqual([
      'name',
      'type',
      'unsigned',
      'default',
      'required',
    ]);
    expect(Object.keys(exportedOf(tree).fields[1]!)).toEqual([
      'name',
      'type',
      'options',
      'default',
    ]);
  });
});

describe('item title and subtitle keys', () => {
  const definition = {
    slug: 'sample',
    fields: [
      {
        name: 'card',
        type: 'component',
        component: 'card',
        repeatable: true,
        titleField: 'heading',
        subtitleField: 'kicker',
        fields: [
          { name: 'heading', type: 'text' },
          { name: 'kicker', type: 'text' },
        ],
      },
    ],
  };

  it('exports a file that holds them as the same JSON value', () => {
    expect(JSON.parse(serializeSchemaTree(load(JSON.stringify(definition))).json)).toEqual(
      definition,
    );
  });

  it('writes them after repeatable and before required', () => {
    const shuffled = {
      slug: 's',
      fields: [
        {
          required: true,
          subtitleField: 'b',
          titleField: 'a',
          repeatable: true,
          type: 'component',
          name: 'n',
          fields: [],
        },
      ],
    };
    expect(Object.keys(exportedOf(load(JSON.stringify(shuffled))).fields[0]!)).toEqual([
      'name',
      'type',
      'repeatable',
      'titleField',
      'subtitleField',
      'required',
      'fields',
    ]);
  });

  it('keeps a title that is not text as an unknown key', () => {
    const tree = load(
      JSON.stringify({
        slug: 's',
        fields: [{ name: 'n', type: 'component', titleField: 3, fields: [] }],
      }),
    );
    expect(tree.fields[0]!.titleField).toBeUndefined();
    expect(tree.fields[0]!.unknownKeys).toEqual({ titleField: 3 });
  });

  it('round-trips allowedKinds after width, and writes none when the field has none', () => {
    const field = { name: 'cover', type: 'media', allowedKinds: ['image', 'audio'], width: 'full' };
    const tree = load(JSON.stringify({ slug: 's', fields: [field, { name: 'b', type: 'media' }] }));
    const [first, second] = exportedOf(tree).fields;
    expect(first).toEqual(field);
    expect(Object.keys(first!)).toEqual(['name', 'type', 'width', 'allowedKinds']);
    expect(second).not.toHaveProperty('allowedKinds');
  });

  it('keeps an imported empty allowedKinds as given', () => {
    const tree = load(
      JSON.stringify({ slug: 's', fields: [{ name: 'a', type: 'media', allowedKinds: [] }] }),
    );
    expect(tree.fields[0]!.allowedKinds).toEqual([]);
    expect(exportedOf(tree).fields[0]!.allowedKinds).toEqual([]);
  });
});
