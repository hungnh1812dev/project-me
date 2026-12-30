import { SCALAR_FIELD_TYPES } from '../ContentEngine.constants';
import { FIELD_TYPE_SPECS, fieldTypeOf } from './FieldTypeRegistry.rules';

const typesWhere = (
  predicate: (spec: (typeof FIELD_TYPE_SPECS)[keyof typeof FIELD_TYPE_SPECS]) => boolean,
) => SCALAR_FIELD_TYPES.filter((type) => predicate(FIELD_TYPE_SPECS[type]));

describe('field type registry', () => {
  it('has one spec per scalar type and no other', () => {
    expect(Object.keys(FIELD_TYPE_SPECS).sort()).toEqual([...SCALAR_FIELD_TYPES].sort());
  });

  it('marks exactly media as referencing a media file', () => {
    expect(typesWhere((spec) => spec.referencesMedia)).toEqual(['media']);
  });

  it('keeps media and json out of list filters and sorts', () => {
    expect(typesWhere((spec) => !spec.listQueryable).sort()).toEqual(['json', 'media', 'metadata']);
  });

  it('keeps media usable in conditions even though it is not list-queryable', () => {
    expect(FIELD_TYPE_SPECS.media.conditionKind).toBe('integer');
    expect(FIELD_TYPE_SPECS.json.conditionKind).toBeNull();
  });

  it('accepts a default on every type but media and metadata', () => {
    expect(typesWhere((spec) => !spec.acceptsDefault)).toEqual(['media', 'metadata']);
  });

  it('lets only types with a one-line text form title a component item', () => {
    expect(typesWhere((spec) => spec.canTitleItem).sort()).toEqual(
      [
        'text',
        'string',
        'enumeration',
        'integer',
        'biginteger',
        'decimal',
        'float',
        'double',
        'date',
        'datetime',
        'time',
      ].sort(),
    );
  });

  it('masks only text-like types with the sentinel', () => {
    expect(typesWhere((spec) => spec.maskedValue === 'sentinel')).toEqual([
      'string',
      'text',
      'richtext',
      'enumeration',
    ]);
  });

  it('keeps the column types the generated SQL was built with', () => {
    expect(
      Object.fromEntries(
        SCALAR_FIELD_TYPES.map((type) => [type, FIELD_TYPE_SPECS[type].columnType]),
      ),
    ).toEqual({
      string: 'text',
      text: 'text',
      richtext: 'text',
      integer: 'integer',
      biginteger: 'bigint',
      float: 'real',
      double: 'double precision',
      enumeration: 'text',
      time: 'time',
      decimal: 'numeric',
      boolean: 'boolean',
      date: 'date',
      datetime: 'timestamptz',
      json: 'jsonb',
      media: 'integer',
      metadata: 'jsonb',
    });
  });

  it('encodes json and metadata as text and no other type', () => {
    expect(FIELD_TYPE_SPECS.json.encodeForColumn([1, 2])).toBe('[1,2]');
    expect(FIELD_TYPE_SPECS.metadata.encodeForColumn({ title: 'a' })).toBe('{"title":"a"}');
    expect(typesWhere((spec) => 'encodeForColumn' in spec)).toEqual(['json', 'metadata']);
  });

  it('marks exactly metadata as page-level and masks it with null', () => {
    expect(typesWhere((spec) => 'isPageLevel' in spec && spec.isPageLevel)).toEqual(['metadata']);
    expect(FIELD_TYPE_SPECS.metadata.maskedValue).toBe('null');
    expect(FIELD_TYPE_SPECS.metadata.coerceValue({ title: ' a ' })).toEqual({ title: 'a' });
    expect(FIELD_TYPE_SPECS.metadata.coerceValue({ other: 1 })).toBeUndefined();
  });

  describe('new value rules', () => {
    const coerce = (type: keyof typeof FIELD_TYPE_SPECS, value: unknown, field?: object) =>
      FIELD_TYPE_SPECS[type].coerceValue(value, field === undefined ? undefined : { field });

    it.each([
      ['9223372036854775807', '9223372036854775807'],
      ['-9223372036854775808', '-9223372036854775808'],
      ['9007199254740993', '9007199254740993'],
      [42, '42'],
      [-1, '-1'],
    ])('accepts biginteger %p as %p', (value, expected) => {
      expect(coerce('biginteger', value)).toBe(expected);
    });

    it.each(['9223372036854775808', '-9223372036854775809', '12a', '1.5', '', 2 ** 60, 1.5, null])(
      'refuses biginteger %p',
      (value) => {
        expect(coerce('biginteger', value)).toBeUndefined();
      },
    );

    it.each(['float', 'double'] as const)('%s takes a finite number only', (type) => {
      expect(coerce(type, 1.5)).toBe(1.5);
      expect(coerce(type, Number.NaN)).toBeUndefined();
      expect(coerce(type, Infinity)).toBeUndefined();
      expect(coerce(type, '1.5')).toBeUndefined();
    });

    it('float refuses a value past the Postgres real range, double accepts it', () => {
      expect(coerce('float', 3.4028234663852886e38)).toBe(3.4028234663852886e38);
      expect(coerce('float', -3.4028234663852886e38)).toBe(-3.4028234663852886e38);
      expect(coerce('float', 1e39)).toBeUndefined();
      expect(coerce('float', -1e39)).toBeUndefined();
      expect(coerce('double', 1e39)).toBe(1e39);
      expect(coerce('float', 1e-50)).toBeUndefined();
      expect(coerce('float', -1e-50)).toBeUndefined();
      expect(coerce('float', 0)).toBe(0);
      expect(coerce('float', 1.401298464324817e-45)).toBe(1.401298464324817e-45);
    });

    it.each([
      ['09:30', '09:30:00'],
      ['23:59:59', '23:59:59'],
      ['00:00', '00:00:00'],
    ])('accepts time %p as %p', (value, expected) => {
      expect(coerce('time', value)).toBe(expected);
    });

    it.each(['25:00', '24:00', '12:60', '12:30:60', '9:30', '12', '', 930])(
      'refuses time %p',
      (value) => {
        expect(coerce('time', value)).toBeUndefined();
      },
    );

    it('refuses a negative integer only when unsigned', () => {
      expect(coerce('integer', -1)).toBe(-1);
      expect(coerce('integer', -1, { unsigned: false })).toBe(-1);
      expect(coerce('integer', -1, { unsigned: true })).toBeUndefined();
      expect(coerce('integer', 0, { unsigned: true })).toBe(0);
      expect(coerce('integer', 2147483647, { unsigned: true })).toBe(2147483647);
    });

    it('accepts an enumeration value only from the options', () => {
      const field = { options: ['red', 'green'] };
      expect(coerce('enumeration', 'red', field)).toBe('red');
      expect(coerce('enumeration', 'blue', field)).toBeUndefined();
      expect(coerce('enumeration', 1, field)).toBeUndefined();
    });

    it('refuses every enumeration value without the field in the context', () => {
      expect(coerce('enumeration', 'red')).toBeUndefined();
      expect(coerce('enumeration', 'red', {})).toBeUndefined();
    });
  });

  describe('fieldTypeOf', () => {
    it('resolves a scalar type', () => {
      expect(fieldTypeOf('media')).toBe(FIELD_TYPE_SPECS.media);
    });

    it.each(['component', 'unknown', 'constructor', 'toString', '__proto__'])(
      'returns undefined for %s',
      (key) => {
        expect(fieldTypeOf(key)).toBeUndefined();
      },
    );
  });
});

describe('coerceValue', () => {
  const coerce = (type: string, value: unknown) => fieldTypeOf(type)?.coerceValue(value);

  it('passes the image origins to the richtext sanitizer and ignores them elsewhere', () => {
    const html =
      '<img src="https://res.cloudinary.com/a.png" data-media-id="0197f3a0-7b1c-7c3e-8a52-0123456789ab">';
    const ctx = { richtextImageOrigins: ['https://res.cloudinary.com'] };
    expect(fieldTypeOf('richtext')?.coerceValue(html, ctx)).toContain('<img');
    expect(fieldTypeOf('richtext')?.coerceValue(html)).toBe('');
    expect(fieldTypeOf('text')?.coerceValue('x', ctx)).toBe('x');
  });

  it('sanitizes richtext and never stores it raw', () => {
    const out = coerce('richtext', '<p>hi</p><img src=x onerror=alert(1)>');
    expect(out).toBe('<p>hi</p>');
    expect(coerce('richtext', 5)).toBeUndefined();
  });

  it('keeps text as it is and refuses non-strings', () => {
    expect(coerce('text', '<b>x</b>')).toBe('<b>x</b>');
    expect(coerce('string', 1)).toBeUndefined();
  });

  it.each([
    ['integer', 7, 7],
    ['integer', 2_147_483_647, 2_147_483_647],
    ['decimal', '1.50', '1.50'],
    ['decimal', 1.5, 1.5],
    ['boolean', false, false],
    ['date', '2026-02-28', '2026-02-28'],
    ['datetime', '2026-03-01T10:00:00+07:00', '2026-03-01T03:00:00.000Z'],
    ['media', '0A0A0A0A-0A0A-4A0A-8A0A-0A0A0A0A0A0A', '0a0a0a0a-0a0a-4a0a-8a0a-0a0a0a0a0a0a'],
  ])('%s accepts %p', (type, value, expected) => {
    expect(coerce(type, value)).toBe(expected);
  });

  it.each([
    ['integer', 1.5],
    ['integer', 2_147_483_648],
    ['integer', '1'],
    ['decimal', Infinity],
    ['decimal', '1,5'],
    ['boolean', 'true'],
    ['date', '2026-02-31'],
    ['date', '0000-01-01'],
    ['date', '2026-13-45'],
    ['datetime', 'yesterday'],
    ['datetime', '2026-02-31T10:00:00Z'],
    ['datetime', '2026-02-31'],
    ['datetime', '0000-01-01T00:00:00Z'],
    ['media', 12],
    ['media', 'not-a-uuid'],
  ])('%s refuses %p', (type, value) => {
    expect(coerce(type, value)).toBeUndefined();
  });

  it('passes any json value through', () => {
    expect(coerce('json', [1, { a: null }])).toEqual([1, { a: null }]);
  });

  it('has a rule for every scalar type', () => {
    for (const type of SCALAR_FIELD_TYPES) {
      expect(typeof FIELD_TYPE_SPECS[type].coerceValue).toBe('function');
    }
  });
});
