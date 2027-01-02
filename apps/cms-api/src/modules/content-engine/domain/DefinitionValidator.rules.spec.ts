import { readFileSync } from 'node:fs';

import { frozenSchemaFile } from '../../../../test/fixtures/ContentRegistry.fixture';
import {
  DEFINITION_RULES,
  DISPLAY_NAME_MAX_LENGTH,
  MAX_IDENTIFIER_BYTES,
} from './ContentEngine.constants';
import {
  normalizedDefaultOf,
  type ContentTypeDefinition,
  type FieldDefinition,
} from './DefinitionSchema.rules';
import {
  formatDefinitionPath,
  validateCandidateDefinition,
  validateDefinition,
  validateDefinitions,
  type DefinitionValidationError,
} from './DefinitionValidator.rules';

const PAGE_CV_A_PATH = frozenSchemaFile('page-cv-a');

type Field = Record<string, unknown>;

function definition(fields: Field[], slug = 'post'): Record<string, unknown> {
  return { slug, displayName: 'Test Type', kind: 'collection', draftAndPublish: true, fields };
}

function component(name: string, fields: Field[]): Field {
  return { name, type: 'component', component: name, repeatable: true, fields };
}

/** Root -> c1 -> c2 -> ... -> c<depth>, the deepest holding one string field. */
function nested(depth: number): Field[] {
  let fields: Field[] = [{ name: 'title', type: 'string' }];
  for (let level = depth; level >= 1; level -= 1) {
    fields = [component(`c${level}`, fields)];
  }
  return fields;
}

/** Typed wrapper so asymmetric matchers can sit in typed object literals. */
function containing(text: string): unknown {
  return expect.stringContaining(text);
}

function errorsOf(input: unknown): DefinitionValidationError[] {
  const result = validateDefinition(input);
  if (result.ok) throw new Error('expected the definition to be rejected');
  return result.errors;
}

function isValid(input: unknown): boolean {
  return validateDefinition(input).ok;
}

function rulesOf(input: unknown): string[] {
  return errorsOf(input).map((error) => error.rule);
}

describe('validateDefinition', () => {
  describe('page-cv-a/schema.json', () => {
    const pageCvA: unknown = JSON.parse(readFileSync(PAGE_CV_A_PATH, 'utf8'));

    it('is accepted', () => {
      expect(validateDefinition(pageCvA)).toMatchObject({
        ok: true,
        definition: { slug: 'page-cv-a' },
        tables: { length: 8 },
      });
    });

    it('flags only experiences.company and references.phone as sensitive', () => {
      expect(JSON.stringify(pageCvA).match(/"sensitive":true/g)).toHaveLength(2);
      expect(JSON.stringify(pageCvA)).toContain(
        '"name":"company","type":"text","sensitive":true,"width":"1/2"',
      );
      expect(JSON.stringify(pageCvA)).toContain(
        '"name":"phone","type":"text","sensitive":true,"width":"1/2"',
      );
    });
  });

  describe('displayName', () => {
    const withDisplayName = (displayName: unknown): unknown => ({
      ...definition([{ name: 'a', type: 'string' }]),
      displayName,
    });
    const fields = [{ name: 'a', type: 'string' }];

    it('is required', () => {
      const { displayName: _omitted, ...rest } = definition(fields);
      expect(errorsOf(rest).map((error) => error.path)).toEqual([['displayName']]);
    });

    it.each([
      ['empty', ''],
      ['untrimmed at the start', ' Post'],
      ['untrimmed at the end', 'Post '],
      ['holding a line break', 'Post\nPage'],
      ['holding a tab', 'Post\tPage'],
      ['61 code points', 'a'.repeat(61)],
    ])('rejects a value that is %s', (_label, value) => {
      expect(errorsOf(withDisplayName(value))).toEqual([
        {
          path: ['displayName'],
          rule: DEFINITION_RULES.DISPLAY_NAME_INVALID,
          message: containing(`1 to ${DISPLAY_NAME_MAX_LENGTH} characters`),
        },
      ]);
    });

    it('accepts 60 code points and counts an emoji once', () => {
      expect(validateDefinition(withDisplayName('a'.repeat(60))).ok).toBe(true);
      expect(validateDefinition(withDisplayName('😀'.repeat(60))).ok).toBe(true);
    });
  });

  it('accepts every scalar field type and the optional hints', () => {
    const result = validateDefinition({
      slug: 'about',
      displayName: 'About',
      kind: 'single',
      draftAndPublish: false,
      fields: [
        { name: 'title', type: 'string', required: true },
        { name: 'intro', type: 'text' },
        { name: 'body', type: 'richtext' },
        { name: 'years', type: 'integer' },
        { name: 'salary', type: 'decimal', sensitive: true },
        { name: 'available', type: 'boolean' },
        { name: 'birthDate', type: 'date' },
        { name: 'lastSeenAt', type: 'datetime' },
        { name: 'meta', type: 'json' },
        { name: 'photo', type: 'media' },
        {
          name: 'address',
          type: 'component',
          component: 'address',
          fields: [{ name: 'city', type: 'string' }],
        },
      ],
    });
    expect(result.ok).toBe(true);
  });

  describe('page-level metadata field (CM-18)', () => {
    const metadata = (extra: Field = {}): Field => ({
      name: 'metadata',
      type: 'metadata',
      ...extra,
    });
    const title: Field = { name: 'title', type: 'string' };
    const issuePaths = (input: unknown) =>
      errorsOf(input).map((error) => [error.rule, formatDefinitionPath(error.path)]);

    it('accepts one at the top level', () => {
      expect(isValid(definition([title, metadata()]))).toBe(true);
    });

    it('refuses one inside a component, with the field path', () => {
      expect(issuePaths(definition([component('seo', [title, metadata()])]))).toEqual([
        [DEFINITION_RULES.SCHEMA_INVALID, 'fields[0].fields[1]'],
      ]);
    });

    it('refuses a second one in a type', () => {
      const second = metadata({ name: 'otherMetadata' });
      expect(issuePaths(definition([metadata(), title, second]))).toEqual([
        [DEFINITION_RULES.SCHEMA_INVALID, 'fields[2]'],
      ]);
    });

    it.each(['required', 'sensitive'])('refuses one marked %s', (key) => {
      expect(issuePaths(definition([metadata({ [key]: true })]))).toEqual([
        [DEFINITION_RULES.SCHEMA_INVALID, `fields[0].${key}`],
      ]);
    });

    it('refuses a default', () => {
      expect(issuePaths(definition([metadata({ default: { title: 'a' } })]))).toEqual([
        [DEFINITION_RULES.SCHEMA_INVALID, 'fields[0].default'],
      ]);
    });
  });

  describe('linkOnly (CM-13)', () => {
    it('accepts true and false on a collection', () => {
      const fields = [{ name: 'a', type: 'string' }];
      expect(validateDefinition({ ...definition(fields), linkOnly: true }).ok).toBe(true);
      expect(validateDefinition({ ...definition(fields), linkOnly: false }).ok).toBe(true);
    });

    it('refuses true on a single type, naming the key and no value', () => {
      const input = {
        ...definition([{ name: 'a', type: 'string' }]),
        kind: 'single',
        linkOnly: true,
      };
      const [error] = errorsOf(input);
      expect(error?.rule).toBe(DEFINITION_RULES.SCHEMA_INVALID);
      expect(error?.path).toEqual(['linkOnly']);
      expect(error?.message).toContain('linkOnly');
    });

    it('refuses a string', () => {
      const [error] = errorsOf({ ...definition([{ name: 'a', type: 'string' }]), linkOnly: 'yes' });
      expect(error?.rule).toBe(DEFINITION_RULES.SCHEMA_INVALID);
      expect(error?.path).toEqual(['linkOnly']);
    });
  });

  describe('shape (schema.invalid)', () => {
    it.each<[string, unknown]>([
      ['a non-object', 'cv-page'],
      [
        'a missing draftAndPublish',
        {
          slug: 'post',
          kind: 'collection',
          fields: [{ name: 'a', type: 'string' }],
        },
      ],
      ['an unknown kind', { ...definition([{ name: 'a', type: 'string' }]), kind: 'list' }],
      ['an unknown top-level key', { ...definition([{ name: 'a', type: 'string' }]), extra: 1 }],
      ['an empty field list', definition([])],
      ['an unknown field type', definition([{ name: 'a', type: 'uuid' }])],
      ['an unknown field key', definition([{ name: 'a', type: 'string', color: 'red' }])],
      ['a numeric width', definition([{ name: 'a', type: 'string', width: 50 }])],
      ['a percent width', definition([{ name: 'a', type: 'string', width: '50%' }])],
      ['an empty width', definition([{ name: 'a', type: 'string', width: '' }])],
      [
        'a width on a component',
        definition([{ ...component('a', [{ name: 'b', type: 'string' }]), width: 'full' }]),
      ],
      [
        'a component field without component',
        definition([{ name: 'a', type: 'component', fields: [{ name: 'b', type: 'string' }] }]),
      ],
      ['component on a scalar', definition([{ name: 'a', type: 'string', component: 'a' }])],
      ['a non-string displayName', definition([{ name: 'a', type: 'string', displayName: 1 }])],
      ['a component without fields', definition([{ name: 'a', type: 'component' }])],
      ['a component with no children', definition([component('a', [])])],
      ['a scalar with children', definition([{ name: 'a', type: 'string', fields: [] }])],
      ['repeatable on a scalar', definition([{ name: 'a', type: 'string', repeatable: true }])],
      ['a non-boolean sensitive', definition([{ name: 'a', type: 'string', sensitive: 'yes' }])],
    ])('rejects %s', (_label, input) => {
      const errors = errorsOf(input);
      expect(errors.length).toBeGreaterThan(0);
      expect(errors.every((e) => e.rule === DEFINITION_RULES.SCHEMA_INVALID)).toBe(true);
    });

    it('accepts 200 fields and refuses 201, in a component too', () => {
      const fields = (count: number): Field[] =>
        Array.from({ length: count }, (_, index) => ({ name: `f${index}`, type: 'string' }));
      expect(isValid(definition(fields(200)))).toBe(true);
      expect(errorsOf(definition(fields(201)))[0]?.path).toEqual(['fields']);
      const inComponent = definition([component('a', fields(201))]);
      expect(errorsOf(inComponent)[0]?.path).toEqual(['fields', 0, 'fields']);
    });

    it('points at the offending key', () => {
      const [error] = errorsOf(definition([component('a', [{ name: 'b', type: 'uuid' }])]));
      expect(error?.path).toEqual(['fields', 0, 'fields', 0, 'type']);
    });
  });

  describe('unsigned and options keys', () => {
    const enumeration = (options: unknown): Field => ({ name: 'a', type: 'enumeration', options });

    it('accepts unsigned on integer and options on enumeration', () => {
      expect(isValid(definition([{ name: 'a', type: 'integer', unsigned: true }]))).toBe(true);
      expect(isValid(definition([enumeration(['one', 'two'])]))).toBe(true);
    });

    it.each([
      ['unsigned on a string', { name: 'a', type: 'string', unsigned: true }, 'unsigned'],
      ['unsigned on a biginteger', { name: 'a', type: 'biginteger', unsigned: true }, 'unsigned'],
      ['a non-boolean unsigned', { name: 'a', type: 'integer', unsigned: 'yes' }, 'unsigned'],
      ['options on a string', { name: 'a', type: 'string', options: ['x'] }, 'options'],
      ['an enumeration without options', { name: 'a', type: 'enumeration' }, 'options'],
      ['empty options', enumeration([]), 'options'],
      ['51 options', enumeration(Array.from({ length: 51 }, (_, i) => `v${i}`)), 'options'],
      ['duplicate options', enumeration(['a', 'a']), 'options'],
      ['a blank option', enumeration(['a', '']), 'options'],
      ['an option with a leading space', enumeration([' a']), 'options'],
      ['an option with a trailing space', enumeration(['a ']), 'options'],
      ['an option over 100 characters', enumeration(['x'.repeat(101)]), 'options'],
      ['a non-string option', enumeration([1]), 'options'],
    ])('rejects %s on fields[0].%s', (_label, field, key) => {
      const errors = errorsOf(definition([field]));
      expect(errors.every((e) => e.rule === DEFINITION_RULES.SCHEMA_INVALID)).toBe(true);
      expect(errors[0]?.path.slice(0, 3)).toEqual(['fields', 0, key]);
    });

    it('accepts 50 options of 100 characters', () => {
      const options = Array.from({ length: 50 }, (_, i) => String(i).padEnd(100, 'x'));
      expect(isValid(definition([enumeration(options)]))).toBe(true);
    });

    it('names the entry that fails', () => {
      const [error] = errorsOf(definition([enumeration(['a', ' b'])]));
      expect(error?.path).toEqual(['fields', 0, 'options', 1]);
    });
  });

  describe('allowedKinds key (MU-10)', () => {
    const media = (allowedKinds: unknown): Field => ({ name: 'a', type: 'media', allowedKinds });

    it('accepts known kinds on a media field at the root and in a component', () => {
      expect(isValid(definition([media(['image', 'audio'])]))).toBe(true);
      expect(isValid(definition([component('block', [media(['pdf'])])]))).toBe(true);
    });

    it.each([
      ['allowedKinds on a string', { name: 'a', type: 'string', allowedKinds: ['image'] }],
      ['an empty list', media([])],
      ['duplicate kinds', media(['image', 'image'])],
      ['an unknown kind', media(['sound'])],
    ])('rejects %s on fields[0].allowedKinds', (_label, field) => {
      const errors = errorsOf(definition([field]));
      expect(errors.every((e) => e.rule === DEFINITION_RULES.SCHEMA_INVALID)).toBe(true);
      expect(errors[0]?.path.slice(0, 3)).toEqual(['fields', 0, 'allowedKinds']);
    });

    it('names the key at fields[i].allowedKinds inside a component', () => {
      const [error] = errorsOf(definition([component('block', [media([])])]));
      expect(error?.path).toEqual(['fields', 0, 'fields', 0, 'allowedKinds']);
    });
  });

  describe('default key', () => {
    it.each([
      ['text', 'hello'],
      ['string', 'a\nb'],
      ['richtext', '<p>Hi</p>'],
      ['integer', 5],
      ['biginteger', '9007199254740993'],
      ['biginteger', 12],
      ['decimal', '1.50'],
      ['float', 1.5],
      ['double', 2.5],
      ['boolean', false],
      ['date', '2026-01-31'],
      ['datetime', '2026-01-31T10:00:00Z'],
      ['time', '08:30'],
      ['json', { a: [1] }],
      ['json', false],
    ])('accepts a default on %s: %j', (type, value) => {
      expect(isValid(definition([{ name: 'a', type, default: value }]))).toBe(true);
    });

    it('accepts an enumeration default from its options and a default on an unsigned integer', () => {
      const enumeration = { name: 'a', type: 'enumeration', options: ['x', 'y'], default: 'y' };
      expect(isValid(definition([enumeration]))).toBe(true);
      expect(
        isValid(definition([{ name: 'a', type: 'integer', unsigned: true, default: 0 }])),
      ).toBe(true);
    });

    it.each([
      ['media', { name: 'a', type: 'media', default: 'x' }],
      ['a component', { ...component('a', [{ name: 'b', type: 'text' }]), default: 'x' }],
      ['null on text', { name: 'a', type: 'text', default: null }],
      ['null on json', { name: 'a', type: 'json', default: null }],
      ['a number on text', { name: 'a', type: 'text', default: 1 }],
      ['a fraction on integer', { name: 'a', type: 'integer', default: 1.5 }],
      ['a negative on unsigned', { name: 'a', type: 'integer', unsigned: true, default: -1 }],
      ['a text on boolean', { name: 'a', type: 'boolean', default: 'true' }],
      ['a bad time', { name: 'a', type: 'time', default: '25:00' }],
      ['a bad date', { name: 'a', type: 'date', default: 'tomorrow' }],
      ['a non-digit biginteger', { name: 'a', type: 'biginteger', default: '1.5' }],
      [
        'a value outside the options',
        { name: 'a', type: 'enumeration', options: ['x'], default: 'z' },
      ],
      [
        'richtext with an image',
        { name: 'a', type: 'richtext', default: '<img src="https://x.test/a.png">' },
      ],
      [
        'richtext with a script',
        { name: 'a', type: 'richtext', default: '<script>alert(1)</script>' },
      ],
    ])('rejects a default on %s at fields[0].default', (_label, field) => {
      const errors = errorsOf(definition([field]));
      expect(errors.every((e) => e.rule === DEFINITION_RULES.SCHEMA_INVALID)).toBe(true);
      expect(errors[0]?.path).toEqual(['fields', 0, 'default']);
    });

    it('names the field type in the message', () => {
      const [error] = errorsOf(definition([{ name: 'a', type: 'media', default: 'x' }]));
      expect(error?.message).toContain('media');
    });

    it('reports a nested field with its full path', () => {
      const errors = errorsOf(
        definition([component('c', [{ name: 'a', type: 'boolean', default: 1 }])]),
      );
      expect(errors[0]?.path).toEqual(['fields', 0, 'fields', 0, 'default']);
    });

    describe('normalizedDefaultOf', () => {
      const normalized = (field: Record<string, unknown>) =>
        normalizedDefaultOf(field as unknown as FieldDefinition);

      it('gives the API value form', () => {
        expect(normalized({ name: 'a', type: 'time', default: '08:30' })).toBe('08:30:00');
        expect(normalized({ name: 'a', type: 'biginteger', default: 12 })).toBe('12');
        expect(normalized({ name: 'a', type: 'biginteger', default: '12' })).toBe('12');
      });

      it('gives undefined when unset, on a component and on an invalid value', () => {
        expect(normalized({ name: 'a', type: 'text' })).toBeUndefined();
        expect(normalized({ name: 'a', type: 'media', default: 'x' })).toBeUndefined();
        expect(normalized({ ...component('a', []), default: 'x' })).toBeUndefined();
        expect(normalized({ name: 'a', type: 'integer', default: 'x' })).toBeUndefined();
      });
    });
  });

  describe('field metadata', () => {
    it.each(['1/3', '1/2', 'full'])('accepts width %s on a scalar', (width) => {
      expect(isValid(definition([{ name: 'a', type: 'string', width }]))).toBe(true);
    });

    it('accepts a displayName on a scalar and on a component', () => {
      const fields: Field[] = [
        { name: 'a', type: 'text', displayName: 'Tech stack' },
        { ...component('b', [{ name: 'c', type: 'text' }]), displayName: 'Bees' },
      ];
      expect(isValid(definition(fields))).toBe(true);
    });

    it.each(['', ' x', 'x ', 'a\nb', 'x'.repeat(61)])(
      'rejects field displayName %j with its path',
      (displayName) => {
        expect(errorsOf(definition([{ name: 'a', type: 'text', displayName }]))).toEqual([
          expect.objectContaining({
            rule: DEFINITION_RULES.DISPLAY_NAME_INVALID,
            path: ['fields', 0, 'displayName'],
          }),
        ]);
      },
    );
  });

  describe('item title keys (CM-14)', () => {
    const children: Field[] = [
      { name: 'label', type: 'text' },
      { name: 'note', type: 'string' },
      { name: 'flag', type: 'boolean' },
      { name: 'body', type: 'richtext' },
      { name: 'sub', ...component('sub', [{ name: 'x', type: 'text' }]), type: 'component' },
    ];
    const withKeys = (keys: Field, fields: Field[] = children): Record<string, unknown> =>
      definition([{ ...component('items', fields), ...keys }]);

    it('accepts a titleField, and a titleField with a subtitleField', () => {
      expect(isValid(withKeys({ titleField: 'label' }))).toBe(true);
      expect(isValid(withKeys({ titleField: 'label', subtitleField: 'note' }))).toBe(true);
    });

    it('accepts the keys on a component at level 2 and 3', () => {
      const level3 = {
        ...component('c3', children.slice(0, 4)),
        titleField: 'label',
        subtitleField: 'note',
      };
      const level2 = { ...component('c2', [{ name: 'a', type: 'text' }, level3]), titleField: 'a' };
      const level1 = {
        ...component('c1', [{ name: 'a', type: 'text' }, level2]),
        titleField: 'a',
      };
      expect(isValid(definition([level1]))).toBe(true);
    });

    it('refuses the keys of a nested component with the nested path', () => {
      const bad = { ...component('c2', children), titleField: 'missing' };
      expect(errorsOf(definition([component('c1', [bad])]))).toEqual([
        expect.objectContaining({
          rule: DEFINITION_RULES.SCHEMA_INVALID,
          path: ['fields', 0, 'fields', 0, 'titleField'],
        }),
      ]);
    });

    it.each(['titleField', 'subtitleField'])('refuses %s on a non-repeatable component', (key) => {
      const field = { ...component('items', children), repeatable: false, titleField: 'label' };
      const keys = key === 'titleField' ? field : { ...field, subtitleField: 'note' };
      expect(errorsOf(definition([keys])).map((error) => error.path)).toContainEqual([
        'fields',
        0,
        key,
      ]);
    });

    it.each([
      ['a name that is no child', { titleField: 'nope' }, 'titleField'],
      ['a boolean child', { titleField: 'flag' }, 'titleField'],
      ['a richtext child', { titleField: 'body' }, 'titleField'],
      ['a component child', { titleField: 'sub' }, 'titleField'],
      [
        'a subtitle that is no child',
        { titleField: 'label', subtitleField: 'nope' },
        'subtitleField',
      ],
      ['a boolean subtitle', { titleField: 'label', subtitleField: 'flag' }, 'subtitleField'],
      ['a subtitle without a title', { subtitleField: 'note' }, 'subtitleField'],
      [
        'a subtitle equal to the title',
        { titleField: 'label', subtitleField: 'label' },
        'subtitleField',
      ],
    ])('refuses %s with the path of the key', (_label, keys, key) => {
      const errors = errorsOf(withKeys(keys));
      expect(errors).toEqual([
        expect.objectContaining({
          rule: DEFINITION_RULES.SCHEMA_INVALID,
          path: ['fields', 0, key],
        }),
      ]);
      expect(errors[0]?.message).toContain(`"${key}"`);
    });

    it('refuses a title key on a scalar field as an unknown key', () => {
      expect(rulesOf(definition([{ name: 'a', type: 'text', titleField: 'a' }]))).toEqual([
        DEFINITION_RULES.SCHEMA_INVALID,
      ]);
    });
  });

  describe('component value', () => {
    function withComponent(value: string): Record<string, unknown> {
      return definition([{ ...component('a', [{ name: 'b', type: 'text' }]), component: value }]);
    }

    it('accepts a camelCase value that differs from name', () => {
      expect(isValid(withComponent('subNavigation'))).toBe(true);
    });

    it.each([
      ['Bad', DEFINITION_RULES.IDENTIFIER_INVALID],
      ['', DEFINITION_RULES.IDENTIFIER_INVALID],
      ['with__double', DEFINITION_RULES.IDENTIFIER_INVALID],
      ['select', DEFINITION_RULES.IDENTIFIER_RESERVED],
      ['status', DEFINITION_RULES.IDENTIFIER_RESERVED],
    ])('rejects component %j', (value, rule) => {
      expect(errorsOf(withComponent(value))).toEqual([
        expect.objectContaining({ rule, path: ['fields', 0, 'component'] }),
      ]);
    });

    it('rejects two siblings with the same component value', () => {
      const first = component('first', [{ name: 'x', type: 'text' }]);
      const second = { ...component('second', [{ name: 'y', type: 'text' }]), component: 'first' };
      expect(rulesOf(definition([first, second]))).toContain(DEFINITION_RULES.IDENTIFIER_COLLISION);
    });
  });

  describe('component depth (component.depth_exceeded)', () => {
    it('accepts 3 levels', () => {
      expect(validateDefinition(definition(nested(3))).ok).toBe(true);
    });

    it('rejects a 4th level at the component that crosses the limit', () => {
      expect(errorsOf(definition(nested(4)))).toEqual([
        {
          path: ['fields', 0, 'fields', 0, 'fields', 0, 'fields', 0],
          rule: DEFINITION_RULES.COMPONENT_DEPTH_EXCEEDED,
          message: containing('depth 4'),
        },
      ]);
    });
  });

  describe('identifier rule (identifier.invalid)', () => {
    it.each(['CV-page', 'cv_page', 'cv--page', '1cv', 'cv-page-', '-cv', 'cv page'])(
      'rejects slug %j',
      (slug) => {
        expect(errorsOf(definition([{ name: 'a', type: 'string' }], slug))).toEqual([
          expect.objectContaining({
            path: ['slug'],
            rule: DEFINITION_RULES.IDENTIFIER_INVALID,
          }),
        ]);
      },
    );

    it.each([
      'TeamSize',
      '1team',
      'team-size',
      'team size',
      'têam',
      'team__size',
      'team_B',
      'team_',
      '_team',
    ])('rejects field name %j', (name) => {
      expect(errorsOf(definition([{ name, type: 'string' }]))).toEqual([
        expect.objectContaining({
          path: ['fields', 0, 'name'],
          rule: DEFINITION_RULES.IDENTIFIER_INVALID,
        }),
      ]);
    });

    it('checks names inside components too', () => {
      expect(errorsOf(definition([component('items', [{ name: 'Bad', type: 'string' }])]))).toEqual(
        [expect.objectContaining({ path: ['fields', 0, 'fields', 0, 'name'] })],
      );
    });
  });

  describe('reserved slug (SB-16)', () => {
    const fields = [{ name: 'a', type: 'string' }];

    it('refuses schema-save as schema.invalid on the slug', () => {
      expect(errorsOf(definition(fields, 'schema-save'))).toEqual([
        expect.objectContaining({ path: ['slug'], rule: DEFINITION_RULES.SCHEMA_INVALID }),
      ]);
    });

    it.each(['single', 'collection'])('refuses %s as schema.invalid on the slug', (slug) => {
      expect(errorsOf(definition(fields, slug))).toEqual([
        expect.objectContaining({ path: ['slug'], rule: DEFINITION_RULES.SCHEMA_INVALID }),
      ]);
    });

    it('refuses it in validateDefinitions and validateCandidateDefinition', () => {
      expect(validateDefinitions([definition(fields, 'schema-save')])).toMatchObject({
        ok: false,
        errors: [{ path: [0, 'slug'], rule: DEFINITION_RULES.SCHEMA_INVALID }],
      });
      expect(validateCandidateDefinition(definition(fields, 'schema-save'), [])).toEqual([
        expect.objectContaining({ path: ['slug'], rule: DEFINITION_RULES.SCHEMA_INVALID }),
      ]);
    });

    it('accepts schema-saves and a slug that only starts or ends with the reserved one', () => {
      for (const slug of [
        'schema-saves',
        'schema-save-b',
        'my-schema-save',
        'singles',
        'collection-a',
        'my-single',
      ]) {
        expect(validateDefinition(definition(fields, slug)).ok).toBe(true);
      }
    });
  });

  describe('reserved names (identifier.reserved)', () => {
    it.each([
      'id',
      'documentId',
      'document_id',
      'parentId',
      'componentUid',
      'orderIndex',
      'version',
      'status',
      'publishedAt',
      'createdAt',
      'updatedAt',
      'createdBy',
      'updatedBy',
      'locale',
    ])('rejects engine-owned %j', (name) => {
      expect(rulesOf(definition([{ name, type: 'string' }]))).toEqual([
        DEFINITION_RULES.IDENTIFIER_RESERVED,
      ]);
    });

    it.each(['order', 'user', 'select', 'table', 'group', 'limit'])(
      'rejects SQL keyword %j as a field or component name',
      (name) => {
        expect(rulesOf(definition([{ name, type: 'string' }]))).toEqual([
          DEFINITION_RULES.IDENTIFIER_RESERVED,
        ]);
        // A component field may be named by the word; the `component` value may not.
        expect(rulesOf(definition([component(name, [{ name: 'a', type: 'string' }])]))).toEqual([
          DEFINITION_RULES.IDENTIFIER_RESERVED,
        ]);
        expect(
          errorsOf(
            definition([{ ...component(name, [{ name: 'a', type: 'string' }]), name: 'x' }]),
          ),
        ).toEqual([expect.objectContaining({ path: ['fields', 0, 'component'] })]);
      },
    );

    it('allows an SQL keyword as a component field name but not an engine-owned one', () => {
      const inner = [{ name: 'a', type: 'string' }] as const;
      const named = (name: string, componentValue: string) => ({
        ...component(componentValue, [...inner]),
        name,
      });
      expect(validateDefinition(definition([named('references', 'reference')])).ok).toBe(true);
      expect(validateDefinition(definition([named('order', 'order_item')])).ok).toBe(true);
      expect(errorsOf(definition([named('order', 'order')]))).toEqual([
        expect.objectContaining({ path: ['fields', 0, 'component'] }),
      ]);
      for (const name of ['status', 'id']) {
        expect(rulesOf(definition([named(name, 'reference')]))).toEqual([
          DEFINITION_RULES.IDENTIFIER_RESERVED,
        ]);
      }
    });

    it('rejects a slug that maps to an SQL keyword', () => {
      expect(rulesOf(definition([{ name: 'a', type: 'string' }], 'user'))).toEqual([
        DEFINITION_RULES.IDENTIFIER_RESERVED,
      ]);
    });

    it('allows non-reserved keywords used by cv-page', () => {
      const fields = ['position', 'role', 'level', 'name', 'language'].map((name) => ({
        name,
        type: 'string',
      }));
      expect(validateDefinition(definition(fields)).ok).toBe(true);
    });
  });

  describe('composed length (identifier.too_long)', () => {
    const bytes = (length: number) => 'a'.repeat(length);

    it('accepts a 63-byte column and rejects a 64-byte one', () => {
      expect(
        validateDefinition(definition([{ name: bytes(MAX_IDENTIFIER_BYTES), type: 'string' }])).ok,
      ).toBe(true);
      expect(
        errorsOf(definition([{ name: bytes(MAX_IDENTIFIER_BYTES + 1), type: 'string' }])),
      ).toEqual([
        expect.objectContaining({
          path: ['fields', 0, 'name'],
          rule: DEFINITION_RULES.IDENTIFIER_TOO_LONG,
          message: containing('64 bytes'),
        }),
      ]);
    });

    it('rejects a slug whose root index name exceeds 63 bytes', () => {
      // `<slug>_published_idx` and `<slug>_draft_upd_idx` add 14 bytes, so 49 is the longest root table.
      const field = [{ name: 'a', type: 'string' }];
      expect(validateDefinition(definition(field, bytes(49))).ok).toBe(true);
      expect(errorsOf(definition(field, bytes(50)))).toEqual([
        expect.objectContaining({
          path: ['slug'],
          rule: DEFINITION_RULES.IDENTIFIER_TOO_LONG,
          message: containing(`${bytes(50)}_published_idx`),
        }),
        expect.objectContaining({
          path: ['slug'],
          rule: DEFINITION_RULES.IDENTIFIER_TOO_LONG,
          message: containing(`${bytes(50)}_draft_upd_idx`),
        }),
      ]);
    });

    it('rejects a component table whose composed path exceeds 63 bytes', () => {
      const deep = definition(
        [component('experience', [component(bytes(43), [{ name: 'a', type: 'string' }])])],
        'cv-page',
      );
      expect(errorsOf(deep)).toEqual([
        expect.objectContaining({
          path: ['fields', 0, 'fields', 0, 'component'],
          rule: DEFINITION_RULES.IDENTIFIER_TOO_LONG,
          message: containing(`Table name "cv_page__experience__${bytes(43)}"`),
        }),
      ]);
    });

    it('rejects a component whose parent index name exceeds 63 bytes', () => {
      // `cv_page__` (9) + 44 = 53-byte table; `_parent_idx` makes it 64.
      expect(
        rulesOf(definition([component(bytes(44), [{ name: 'a', type: 'string' }])], 'cv-page')),
      ).toEqual([DEFINITION_RULES.IDENTIFIER_TOO_LONG]);
      expect(
        validateDefinition(
          definition([component(bytes(43), [{ name: 'a', type: 'string' }])], 'cv-page'),
        ).ok,
      ).toBe(true);
    });

    it('rejects a media column whose foreign key name exceeds 63 bytes', () => {
      // `post_` + 49 + `_media_fk` = 63 bytes.
      expect(validateDefinition(definition([{ name: bytes(49), type: 'media' }])).ok).toBe(true);
      expect(errorsOf(definition([{ name: bytes(50), type: 'media' }]))).toEqual([
        expect.objectContaining({
          path: ['fields', 0, 'name'],
          rule: DEFINITION_RULES.IDENTIFIER_TOO_LONG,
        }),
      ]);
    });

    it('reports a non-ASCII name as invalid, not as too long', () => {
      // Names must be ASCII, so composed names are measured only after the
      // identifier rule passed; bytes then equal characters.
      expect(rulesOf(definition([{ name: `${bytes(40)}é`, type: 'string' }]))).toEqual([
        DEFINITION_RULES.IDENTIFIER_INVALID,
      ]);
    });
  });

  describe('collisions after normalisation (identifier.collision)', () => {
    it('rejects camelCase and snake_case spellings of the same column', () => {
      expect(
        errorsOf(
          definition([
            { name: 'teamSize', type: 'integer' },
            { name: 'team_size', type: 'integer' },
          ]),
        ),
      ).toEqual([
        expect.objectContaining({
          path: ['fields', 1, 'name'],
          rule: DEFINITION_RULES.IDENTIFIER_COLLISION,
          message: containing('"team_size" and "teamSize"'),
        }),
      ]);
    });

    it('rejects a duplicate field name', () => {
      expect(
        rulesOf(
          definition([
            { name: 'title', type: 'string' },
            component('title', [{ name: 'a', type: 'string' }]),
          ]),
        ),
      ).toEqual([DEFINITION_RULES.IDENTIFIER_COLLISION]);
    });

    it('allows the same name at different levels', () => {
      expect(
        validateDefinition(
          definition([
            { name: 'role', type: 'string' },
            component('items', [{ name: 'role', type: 'string' }]),
          ]),
        ).ok,
      ).toBe(true);
    });
  });

  it('collects every error instead of stopping at the first', () => {
    const errors = errorsOf(
      definition(
        [{ name: 'id', type: 'string' }, { name: 'Bad', type: 'string' }, ...nested(4)],
        'Bad',
      ),
    );
    expect(errors.map((error) => error.rule).sort()).toEqual(
      [
        DEFINITION_RULES.COMPONENT_DEPTH_EXCEEDED,
        DEFINITION_RULES.IDENTIFIER_INVALID,
        DEFINITION_RULES.IDENTIFIER_INVALID,
        DEFINITION_RULES.IDENTIFIER_RESERVED,
      ].sort(),
    );
    for (const error of errors) {
      expect(typeof error.message).toBe('string');
      expect(error.message.length).toBeGreaterThan(0);
    }
  });
});

describe('validateDefinition with extreme nesting', () => {
  it('answers a depth error instead of overflowing the stack', () => {
    let fields: unknown[] = [];
    for (let level = 0; level < 5000; level += 1) {
      fields = [{ name: 'c', component: 'c', fields }];
    }
    const result = validateDefinition({ slug: 'deep', displayName: 'Deep', fields });
    expect(result.ok).toBe(false);
    expect(result.ok ? [] : result.errors.map(({ rule }) => rule)).toEqual([
      DEFINITION_RULES.COMPONENT_DEPTH_EXCEEDED,
    ]);
  });
});

describe('validateDefinitions', () => {
  const simple = (slug: string) => definition([{ name: 'title', type: 'string' }], slug);

  it('accepts distinct definitions', () => {
    expect(validateDefinitions([simple('post'), simple('cv-page')])).toMatchObject({
      ok: true,
      definitions: { length: 2 },
    });
  });

  it('rejects two definitions with the same slug', () => {
    expect(validateDefinitions([simple('post'), simple('post')])).toEqual({
      ok: false,
      errors: expect.arrayContaining([
        expect.objectContaining({
          path: [1, 'slug'],
          rule: DEFINITION_RULES.IDENTIFIER_COLLISION,
        }),
      ]) as unknown,
    });
  });

  it('rejects a table that collides with another table index name', () => {
    // `post` owns the index `post_pk`; slug `post-pk` maps to table `post_pk`.
    const result = validateDefinitions([simple('post'), simple('post-pk')]);
    expect(result).toEqual({
      ok: false,
      errors: [
        expect.objectContaining({
          path: [1, 'slug'],
          rule: DEFINITION_RULES.IDENTIFIER_COLLISION,
          message: containing('"post_pk"'),
        }),
      ],
    });
  });

  it('prefixes per-definition errors with the list index', () => {
    const result = validateDefinitions([simple('post'), simple('Bad')]);
    expect(result).toEqual({
      ok: false,
      errors: [
        expect.objectContaining({
          path: [1, 'slug'],
          rule: DEFINITION_RULES.IDENTIFIER_INVALID,
        }),
      ],
    });
  });
});

describe('validateCandidateDefinition', () => {
  const simple = (slug: string): Record<string, unknown> =>
    definition([{ name: 'title', type: 'string' }], slug);
  const registeredPost = simple('post') as unknown as ContentTypeDefinition;

  it('accepts a valid candidate when nothing is registered', () => {
    expect(validateCandidateDefinition(simple('post'), [])).toEqual([]);
  });

  it('reports a slug equal to a registered slug on the candidate, naming only the slug', () => {
    const errors = validateCandidateDefinition(simple('post'), [registeredPost]);
    expect(errors).toContainEqual(
      expect.objectContaining({
        path: ['slug'],
        rule: DEFINITION_RULES.IDENTIFIER_COLLISION,
        message: containing('the content type "post"'),
      }),
    );
    for (const { message } of errors) expect(message).not.toMatch(/^\[|already used by \[/);
  });

  it('reports a component table that clashes with another type on the candidate field', () => {
    const registered = definition([component('x', [{ name: 'a', type: 'text' }])]);
    const candidate = definition([component('x', [{ name: 'b', type: 'text' }])]);
    const errors = validateCandidateDefinition(candidate, [
      registered as unknown as ContentTypeDefinition,
    ]);
    expect(errors).toContainEqual(
      expect.objectContaining({
        path: ['fields', 0, 'component'],
        rule: DEFINITION_RULES.IDENTIFIER_COLLISION,
        message: containing('the content type "post"'),
      }),
    );
  });

  it('returns only the candidate schema errors, without the list index', () => {
    const errors = validateCandidateDefinition({ slug: 'x' }, [registeredPost]);
    expect(errors.length).toBeGreaterThan(0);
    for (const error of errors) expect(error.rule).toBe(DEFINITION_RULES.SCHEMA_INVALID);
  });

  it('never reports an error inside a registered definition', () => {
    const broken = simple('Bad') as unknown as ContentTypeDefinition;
    expect(validateCandidateDefinition(simple('other'), [broken])).toEqual([]);
  });

  it('keeps a self clash on the candidate path text', () => {
    const second = { ...component('second', [{ name: 'y', type: 'text' }]), component: 'first' };
    const errors = validateCandidateDefinition(
      definition([component('first', [{ name: 'x', type: 'text' }]), second]),
      [registeredPost],
    );
    expect(errors).toContainEqual(
      expect.objectContaining({
        path: ['fields', 1, 'component'],
        message: containing('already used by fields[0].component'),
      }),
    );
  });

  it('keeps the CLI message of validateDefinitions', () => {
    const result = validateDefinitions([simple('post'), simple('post')]);
    expect(result.ok ? [] : result.errors[0]?.message).toEqual(containing('already used by [0].'));
  });
});

describe('formatDefinitionPath', () => {
  it('renders a readable path', () => {
    expect(formatDefinitionPath(['fields', 2, 'fields', 0, 'name'])).toBe(
      'fields[2].fields[0].name',
    );
    expect(formatDefinitionPath([1, 'slug'])).toBe('[1].slug');
    expect(formatDefinitionPath([])).toBe('');
  });
});
