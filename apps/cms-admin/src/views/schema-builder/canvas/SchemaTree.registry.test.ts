import { describe, expect, it } from 'vitest';

import {
  FIELD_TYPES,
  paletteItemOfType,
  paletteItems,
  variantOf,
} from '../rules/FieldTypes.registry';

describe('field type registry', () => {
  it('lists the seventeen field types', () => {
    expect(FIELD_TYPES.map((entry) => entry.type)).toEqual([
      'text',
      'string',
      'richtext',
      'integer',
      'biginteger',
      'float',
      'double',
      'decimal',
      'boolean',
      'date',
      'datetime',
      'time',
      'enumeration',
      'json',
      'media',
      'metadata',
      'component',
    ]);
  });

  it('gives the palette one item per group in place of its members', () => {
    expect(paletteItems().map((item) => item.group ?? item.defaultType)).toEqual([
      'textInput',
      'richtext',
      'number',
      'boolean',
      'datetimePicker',
      'enumeration',
      'json',
      'media',
      'metadata',
      'component',
    ]);
    expect(paletteItemOfType('metadata')?.group).toBeUndefined();
    expect(paletteItemOfType('integer')?.group).toBe('number');
    expect(paletteItemOfType('datetime')?.group).toBe('datetimePicker');
  });

  it('finds the group and variant of a field from its type and unsigned', () => {
    const keyOf = (field: { type: string; unsigned?: boolean }) => variantOf(field)?.variant.key;
    expect(keyOf({ type: 'integer' })).toBe('integer');
    expect(keyOf({ type: 'integer', unsigned: true })).toBe('unsignedInteger');
    expect(keyOf({ type: 'integer', unsigned: false })).toBe('integer');
    expect(keyOf({ type: 'biginteger', unsigned: true })).toBe('biginteger');
    expect(keyOf({ type: 'time' })).toBe('time');
    expect(keyOf({ type: 'text' })).toBe('singleLine');
    expect(keyOf({ type: 'string' })).toBe('multiLine');
    expect(variantOf({ type: 'richtext' })).toBeUndefined();
  });
});
