import { add, run } from '@test/SchemaTree.fixture';
import { describe, expect, it } from 'vitest';

import { FIELD_TYPES, titleFieldCandidates } from '../rules/FieldTypes.registry';
import {
  createNewSchemaTree,
  schemaTreeReducer,
  type SchemaTree,
  type SchemaTreeAction,
} from './SchemaTree.reducer';

describe('number, datetime and enumeration fields', () => {
  const fieldOf = (tree: SchemaTree) => tree.fields[0]!;
  const withField = (type: string) => {
    const tree = add(createNewSchemaTree(), type);
    return { tree, id: fieldOf(tree).id };
  };

  it('starts an enumeration field with an empty options list', () => {
    const { tree } = withField('enumeration');
    expect(fieldOf(tree)).toMatchObject({ options: [], heldKeys: ['options'] });
  });

  it('keeps unsigned only on integer and options only on enumeration', () => {
    const { tree, id } = withField('integer');
    const unsigned = run(tree, { type: 'setFieldKey', fieldId: id, key: 'unsigned', value: true });
    expect(fieldOf(unsigned).unsigned).toBe(true);
    const options = run(unsigned, {
      type: 'setFieldKey',
      fieldId: id,
      key: 'options',
      value: ['a'],
    });
    expect(fieldOf(options).options).toBeUndefined();
    const big = withField('biginteger');
    const refused = run(big.tree, {
      type: 'setFieldKey',
      fieldId: big.id,
      key: 'unsigned',
      value: true,
    });
    expect(fieldOf(refused).unsigned).toBeUndefined();
    const enumeration = withField('enumeration');
    const set = run(enumeration.tree, {
      type: 'setFieldKey',
      fieldId: enumeration.id,
      key: 'options',
      value: ['a', 'b'],
    });
    expect(fieldOf(set).options).toEqual(['a', 'b']);
  });

  it('drops the keys a new type does not allow when retyping', () => {
    const { tree, id } = withField('enumeration');
    const set = run(
      tree,
      { type: 'setFieldKey', fieldId: id, key: 'options', value: ['a'] },
      { type: 'changeFieldType', fieldId: id, fieldType: 'text' },
    );
    expect(fieldOf(set).options).toBeUndefined();
    expect(fieldOf(set).heldKeys).not.toContain('options');
    const back = run(set, { type: 'changeFieldType', fieldId: id, fieldType: 'enumeration' });
    expect(fieldOf(back)).toMatchObject({ options: [], heldKeys: ['options'] });
    const unsigned = withField('integer');
    const retyped = run(
      unsigned.tree,
      { type: 'setFieldKey', fieldId: unsigned.id, key: 'unsigned', value: true },
      { type: 'changeFieldType', fieldId: unsigned.id, fieldType: 'float' },
    );
    expect(fieldOf(retyped).unsigned).toBeUndefined();
    expect(fieldOf(retyped).heldKeys).toEqual([]);
  });

  it('changes the variant: sets the type and presets, drops unsigned when leaving', () => {
    const { tree, id } = withField('integer');
    const unsigned = run(tree, {
      type: 'changeFieldVariant',
      fieldId: id,
      variant: 'unsignedInteger',
    });
    expect(fieldOf(unsigned)).toMatchObject({
      type: 'integer',
      unsigned: true,
      heldKeys: ['unsigned'],
    });
    const big = run(unsigned, { type: 'changeFieldVariant', fieldId: id, variant: 'biginteger' });
    expect(fieldOf(big)).toMatchObject({ type: 'biginteger', heldKeys: [] });
    expect(fieldOf(big).unsigned).toBeUndefined();
    const plain = run(unsigned, { type: 'changeFieldVariant', fieldId: id, variant: 'integer' });
    expect(fieldOf(plain).unsigned).toBeUndefined();
    const date = run(plain, { type: 'changeFieldVariant', fieldId: id, variant: 'time' });
    expect(fieldOf(date).type).toBe('time');
  });

  it('changes between single and multi-line text and keeps the other keys', () => {
    const { tree, id } = withField('text');
    const required = run(
      tree,
      { type: 'setFieldKey', fieldId: id, key: 'required', value: true },
      { type: 'changeFieldVariant', fieldId: id, variant: 'multiLine' },
    );
    expect(fieldOf(required)).toMatchObject({ type: 'string', required: true });
    const back = run(required, { type: 'changeFieldVariant', fieldId: id, variant: 'singleLine' });
    expect(fieldOf(back)).toMatchObject({ type: 'text', required: true, heldKeys: ['required'] });
  });

  it('ignores an unknown variant', () => {
    const { tree, id } = withField('integer');
    expect(run(tree, { type: 'changeFieldVariant', fieldId: id, variant: 'nope' })).toBe(tree);
  });

  it('copies options when duplicating', () => {
    const { tree, id } = withField('enumeration');
    const copied = run(
      tree,
      { type: 'setFieldKey', fieldId: id, key: 'options', value: ['a', 'b'] },
      { type: 'duplicateField', fieldId: id },
    );
    expect(copied.fields[1]).toMatchObject({ options: ['a', 'b'], heldKeys: ['options'] });
  });

  describe('default key', () => {
    const setDefault = (id: string, value: unknown) =>
      ({ type: 'setFieldKey', fieldId: id, key: 'default', value }) as const;

    it('sets the key on a type that takes it and refuses media, page metadata and component', () => {
      const { tree, id } = withField('integer');
      const set = run(tree, setDefault(id, 5));
      expect(fieldOf(set)).toMatchObject({ default: 5, heldKeys: ['default'] });
      expect(run(set, setDefault(id, undefined)).fields[0]).not.toHaveProperty('default');
      for (const type of ['media', 'metadata', 'component']) {
        const other = withField(type);
        expect(run(other.tree, setDefault(other.id, 'x'))).toBe(other.tree);
      }
    });

    it('drops the default on a type change, except between text and multi-line text', () => {
      const text = withField('text');
      const typed = run(text.tree, setDefault(text.id, 'hi'));
      const multi = run(typed, {
        type: 'changeFieldVariant',
        fieldId: text.id,
        variant: 'multiLine',
      });
      expect(fieldOf(multi)).toMatchObject({ type: 'string', default: 'hi' });
      const rich = run(typed, { type: 'changeFieldType', fieldId: text.id, fieldType: 'richtext' });
      expect(fieldOf(rich).default).toBeUndefined();
      expect(fieldOf(rich).heldKeys).not.toContain('default');

      const number = withField('integer');
      const numbered = run(number.tree, setDefault(number.id, 3));
      const asEnum = run(numbered, {
        type: 'changeFieldType',
        fieldId: number.id,
        fieldType: 'enumeration',
      });
      expect(fieldOf(asEnum).default).toBeUndefined();
    });

    it('keeps the default when the same type takes another variant', () => {
      const { tree, id } = withField('integer');
      const unsigned = run(tree, setDefault(id, 3), {
        type: 'changeFieldVariant',
        fieldId: id,
        variant: 'unsignedInteger',
      });
      expect(fieldOf(unsigned)).toMatchObject({ default: 3, unsigned: true });
    });

    it('keeps a default the options no longer hold, and copies it when duplicating', () => {
      const { tree, id } = withField('enumeration');
      const kept = run(
        tree,
        { type: 'setFieldKey', fieldId: id, key: 'options', value: ['a', 'b'] },
        setDefault(id, 'b'),
        { type: 'setFieldKey', fieldId: id, key: 'options', value: ['a'] },
        { type: 'duplicateField', fieldId: id },
      );
      expect(kept.fields[0]).toMatchObject({ options: ['a'], default: 'b' });
      expect(kept.fields[1]).toMatchObject({ default: 'b' });
      expect(kept.fields[1]!.heldKeys).toContain('default');
    });
  });
});

describe('item title and subtitle fields', () => {
  const TITLE_TYPES = [
    'text',
    'string',
    'enumeration',
    'integer',
    'biginteger',
    'float',
    'double',
    'decimal',
    'date',
    'datetime',
    'time',
  ];

  /** A repeatable component `card` holding `heading` and `kicker`, with both references set. */
  function titled() {
    let tree = add(createNewSchemaTree(), 'component');
    const cardId = tree.lastAddedId as string;
    tree = add(tree, 'text', cardId);
    const headingId = tree.lastAddedId as string;
    tree = add(tree, 'text', cardId);
    const kickerId = tree.lastAddedId as string;
    tree = run(
      tree,
      { type: 'setFieldKey', fieldId: headingId, key: 'name', value: 'heading' },
      { type: 'setFieldKey', fieldId: kickerId, key: 'name', value: 'kicker' },
      { type: 'setFieldKey', fieldId: cardId, key: 'repeatable', value: true },
      { type: 'setFieldKey', fieldId: cardId, key: 'titleField', value: 'heading' },
      { type: 'setFieldKey', fieldId: cardId, key: 'subtitleField', value: 'kicker' },
    );
    return { tree, cardId, headingId, kickerId };
  }
  const card = (tree: SchemaTree) => tree.fields[0]!;

  it('marks exactly the eleven text-like types as able to title an item', () => {
    const marked = FIELD_TYPES.filter((entry) => entry.canTitleItem).map((entry) => entry.type);
    expect([...marked].sort()).toEqual([...TITLE_TYPES].sort());
  });

  it('lists the direct children of a component a title may name, in field order', () => {
    const { tree, cardId } = titled();
    const withMedia = add(tree, 'media', cardId);
    expect(titleFieldCandidates(card(withMedia)).map((child) => child.name)).toEqual([
      'heading',
      'kicker',
    ]);
  });

  it('holds both keys on a component and refuses them on another type', () => {
    const { tree, cardId } = titled();
    expect(card(tree).titleField).toBe('heading');
    expect(card(tree).subtitleField).toBe('kicker');
    expect(card(tree).heldKeys).toEqual(expect.arrayContaining(['titleField', 'subtitleField']));
    const plain = add(createNewSchemaTree(), 'text');
    const refused = schemaTreeReducer(plain, {
      type: 'setFieldKey',
      fieldId: plain.lastAddedId as string,
      key: 'titleField',
      value: 'x',
    });
    expect(refused).toBe(plain);
    expect(cardId).toBeDefined();
  });

  it('drops both keys when the component is retyped', () => {
    const { tree, cardId } = titled();
    const emptied = run(
      tree,
      ...card(tree).fields.map((child): SchemaTreeAction => ({
        type: 'deleteField',
        fieldId: child.id,
      })),
      { type: 'changeFieldType', fieldId: cardId, fieldType: 'text' },
    );
    expect(card(emptied).type).toBe('text');
    expect(card(emptied).titleField).toBeUndefined();
    expect(card(emptied).subtitleField).toBeUndefined();
    expect(card(emptied).heldKeys).not.toContain('titleField');
    expect(card(emptied).heldKeys).not.toContain('subtitleField');
  });

  it('drops both keys when repeatable is turned off', () => {
    const { tree, cardId } = titled();
    for (const value of [false, undefined]) {
      const off = schemaTreeReducer(tree, {
        type: 'setFieldKey',
        fieldId: cardId,
        key: 'repeatable',
        value,
      });
      expect(card(off).titleField).toBeUndefined();
      expect(card(off).subtitleField).toBeUndefined();
      expect(card(off).heldKeys).not.toContain('titleField');
    }
  });

  it('drops the subtitle only when the title is set to none', () => {
    const { tree, cardId } = titled();
    const none = schemaTreeReducer(tree, {
      type: 'setFieldKey',
      fieldId: cardId,
      key: 'titleField',
      value: undefined,
    });
    expect(card(none).titleField).toBeUndefined();
    expect(card(none).subtitleField).toBeUndefined();
    expect(card(none).repeatable).toBe(true);
  });

  it('renames the parent references with a renamed direct child, and only that parent', () => {
    const { tree, headingId, kickerId } = titled();
    const renamed = run(
      tree,
      { type: 'setFieldKey', fieldId: headingId, key: 'name', value: 'title' },
      { type: 'setFieldKey', fieldId: kickerId, key: 'name', value: 'tagline' },
    );
    expect(card(renamed).titleField).toBe('title');
    expect(card(renamed).subtitleField).toBe('tagline');

    const withOther = add(tree, 'component');
    const otherId = withOther.lastAddedId as string;
    const withChild = add(withOther, 'text', otherId);
    const unrelated = run(
      withChild,
      {
        type: 'setFieldKey',
        fieldId: withChild.lastAddedId as string,
        key: 'name',
        value: 'heading',
      },
      {
        type: 'setFieldKey',
        fieldId: withChild.lastAddedId as string,
        key: 'name',
        value: 'renamed',
      },
    );
    expect(card(unrelated).titleField).toBe('heading');
    expect(card(unrelated).subtitleField).toBe('kicker');
  });

  it('keeps the references when the child is deleted, moved out or retyped', () => {
    const { tree, headingId } = titled();
    const deleted = schemaTreeReducer(tree, { type: 'deleteField', fieldId: headingId });
    expect(card(deleted).titleField).toBe('heading');
    const moved = schemaTreeReducer(tree, {
      type: 'moveField',
      fieldId: headingId,
      parentId: null,
      index: 0,
    });
    expect(moved.fields.map((field) => field.name)).toContain('heading');
    expect(moved.fields.find((field) => field.type === 'component')!.titleField).toBe('heading');
    const retyped = schemaTreeReducer(tree, {
      type: 'changeFieldType',
      fieldId: headingId,
      fieldType: 'media',
    });
    expect(card(retyped).titleField).toBe('heading');
  });

  it('returns the same state object for a refused action', () => {
    const { tree } = titled();
    const refused = schemaTreeReducer(tree, {
      type: 'setFieldKey',
      fieldId: 'missing',
      key: 'titleField',
      value: 'x',
    });
    expect(refused).toBe(tree);
  });

  it('keeps allowedKinds on media only and drops it when the type changes', () => {
    const tree = add(createNewSchemaTree(), 'media');
    const id = tree.lastAddedId as string;
    const set = (target: SchemaTree, fieldId: string) =>
      schemaTreeReducer(target, {
        type: 'setFieldKey',
        fieldId,
        key: 'allowedKinds',
        value: ['image', 'pdf'],
      });
    const withKinds = set(tree, id);
    expect(withKinds.fields[0]!.allowedKinds).toEqual(['image', 'pdf']);
    expect(withKinds.fields[0]!.heldKeys).toContain('allowedKinds');
    const asString = schemaTreeReducer(withKinds, {
      type: 'changeFieldType',
      fieldId: id,
      fieldType: 'string',
    });
    expect(asString.fields[0]!.allowedKinds).toBeUndefined();
    expect(asString.fields[0]!.heldKeys).not.toContain('allowedKinds');
    const text = add(createNewSchemaTree(), 'string');
    expect(set(text, text.lastAddedId as string)).toBe(text);
  });
});
