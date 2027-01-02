import { FIELD_TYPE, VALUE_CAPS } from '../Content.constants';
import { valueCapProblemOf } from './ValueCaps.rules';

const nested = (levels: number) => `${'['.repeat(levels)}${']'.repeat(levels)}`;

describe('valueCapProblemOf (D28 point 2)', () => {
  it.each([
    [FIELD_TYPE.TEXT, VALUE_CAPS.textMaxLength],
    [FIELD_TYPE.STRING, VALUE_CAPS.stringMaxLength],
    [FIELD_TYPE.RICHTEXT, VALUE_CAPS.richtextMaxLength],
  ])('takes a %s value of exactly the cap and refuses one more', (type, limit) => {
    expect(valueCapProblemOf(type, 'x'.repeat(limit))).toBeNull();
    expect(valueCapProblemOf(type, 'x'.repeat(limit + 1))).toEqual({
      kind: 'tooLong',
      limit,
      actual: limit + 1,
    });
  });

  it('counts an emoji as one character, as cms-api does', () => {
    expect(valueCapProblemOf(FIELD_TYPE.TEXT, '😀'.repeat(VALUE_CAPS.textMaxLength))).toBeNull();
    expect(
      valueCapProblemOf(FIELD_TYPE.TEXT, '😀'.repeat(VALUE_CAPS.textMaxLength + 1)),
    ).toMatchObject({ kind: 'tooLong' });
  });

  it('measures json in the bytes that are sent, not in the indented text', () => {
    const quotes = 2;
    const fits = 'é'.repeat((VALUE_CAPS.jsonMaxBytes - quotes) / 2);
    expect(valueCapProblemOf(FIELD_TYPE.JSON, `  ${JSON.stringify(fits)}\n\n`)).toBeNull();
    expect(valueCapProblemOf(FIELD_TYPE.JSON, JSON.stringify(`${fits}a`))).toMatchObject({
      kind: 'tooLarge',
      limit: VALUE_CAPS.jsonMaxBytes,
    });
  });

  it('refuses json nested one level too deep, and far too deep', () => {
    expect(valueCapProblemOf(FIELD_TYPE.JSON, nested(VALUE_CAPS.jsonMaxDepth))).toBeNull();
    for (const levels of [VALUE_CAPS.jsonMaxDepth + 1, 50_000]) {
      expect(valueCapProblemOf(FIELD_TYPE.JSON, nested(levels))).toEqual({
        kind: 'tooDeep',
        limit: VALUE_CAPS.jsonMaxDepth,
      });
    }
  });

  it('leaves empty values, text that is not JSON and the other types alone', () => {
    const long = 'x'.repeat(VALUE_CAPS.richtextMaxLength + 1);
    expect(valueCapProblemOf(FIELD_TYPE.JSON, '')).toBeNull();
    expect(valueCapProblemOf(FIELD_TYPE.JSON, '[1,')).toBeNull();
    expect(valueCapProblemOf(FIELD_TYPE.TEXT, undefined)).toBeNull();
    expect(valueCapProblemOf(FIELD_TYPE.ENUMERATION, long)).toBeNull();
    expect(valueCapProblemOf('unknown', long)).toBeNull();
  });
});
