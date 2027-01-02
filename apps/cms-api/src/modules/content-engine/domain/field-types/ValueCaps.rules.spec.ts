import { SCALAR_FIELD_TYPES } from '../ContentEngine.constants';
import { validateDefinition } from '../DefinitionValidator.rules';
import { fieldTypeOf } from './FieldTypeRegistry.rules';
import { VALUE_CAPS } from './ValueCaps.rules';

const issueOf = (type: string, value: unknown) => fieldTypeOf(type)?.findCapIssue?.(value);

function nested(depth: number): unknown {
  let value: unknown = 1;
  for (let level = 0; level < depth; level += 1) value = { a: value };
  return value;
}

describe('value caps (D28 point 2)', () => {
  it.each([
    ['text', VALUE_CAPS.textMaxLength],
    ['string', VALUE_CAPS.stringMaxLength],
    ['richtext', VALUE_CAPS.richtextMaxLength],
  ])('counts %s in code points', (type, max) => {
    expect(issueOf(type, '😀'.repeat(max))).toBeUndefined();
    expect(issueOf(type, '😀'.repeat(max + 1))).toBe(`is longer than ${max} characters`);
  });

  it('caps the nesting of json, scalars at level 0', () => {
    expect(issueOf('json', 'x')).toBeUndefined();
    expect(issueOf('json', nested(VALUE_CAPS.jsonMaxDepth))).toBeUndefined();
    expect(issueOf('json', nested(VALUE_CAPS.jsonMaxDepth + 1))).toMatch(/nested deeper than 20/);
    expect(issueOf('json', nested(200_000))).toMatch(/nested deeper than 20/);
  });

  it('caps json in serialized bytes', () => {
    const quotes = 2;
    const bytesOfE = 2;
    const fits = 'é'.repeat((VALUE_CAPS.jsonMaxBytes - quotes) / bytesOfE);
    expect(issueOf('json', fits)).toBeUndefined();
    expect(issueOf('json', `${fits}x`)).toBe(`is larger than ${VALUE_CAPS.jsonMaxBytes} bytes`);
  });

  it('leaves a value of the wrong type to the type check', () => {
    expect(issueOf('text', 5)).toBeUndefined();
  });

  it('is answered by every scalar type, with null for a type its own rule bounds', () => {
    const capped = SCALAR_FIELD_TYPES.filter((type) => fieldTypeOf(type)?.findCapIssue !== null);
    expect([...capped].sort()).toEqual(['json', 'richtext', 'string', 'text']);
  });

  it.each([
    ['text', 'x'.repeat(VALUE_CAPS.textMaxLength + 1)],
    ['json', nested(50_000)],
  ])('refuses a %s default over its cap', (type, value) => {
    const definition = {
      slug: 'capped',
      displayName: 'Capped',
      kind: 'collection',
      draftAndPublish: false,
      fields: [{ name: 'a', type, default: value }],
    };
    expect(JSON.stringify(validateDefinition(definition))).toContain('The \\"default\\" is ');
  });
});
