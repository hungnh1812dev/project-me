import {
  findUnstorableText,
  hasUnstorableCharacters,
  UNSTORABLE_TEXT_MESSAGES,
} from './StorableText.rules';

const { VALUE, KEY } = UNSTORABLE_TEXT_MESSAGES;

describe('hasUnstorableCharacters', () => {
  it.each(['a\u0000b', '\ud800', 'a\udc00b', '\udc00\ud800', '😀\ud83d'])('refuses %j', (text) => {
    expect(hasUnstorableCharacters(text)).toBe(true);
  });

  it.each(['', 'plain', '😀', 'Tiếng Việt', '\u0001\n\t', '\ufffd', '\\u0000'])(
    'accepts %j',
    (text) => {
      expect(hasUnstorableCharacters(text)).toBe(false);
    },
  );
});

describe('findUnstorableText', () => {
  it.each([
    ['a bare string', '\u0000', { path: [], message: VALUE }],
    ['a nested value', { a: [1, { b: '\u0000' }] }, { path: ['a', '1', 'b'], message: VALUE }],
    ['a key, by its object', { a: { 'x\u0000': 1 } }, { path: ['a'], message: KEY }],
    [
      'an own __proto__ key',
      JSON.parse('{"__proto__":{"a":"\\u0000"}}') as unknown,
      { path: ['__proto__', 'a'], message: VALUE },
    ],
  ])('names the place of %s', (_name, value, issue) => {
    expect(findUnstorableText(value)).toEqual(issue);
  });

  it.each([[undefined], [null], [5], [true], ['ok'], [{ a: ['😀', null, 1, {}] }]])(
    'finds nothing in %j',
    (value) => {
      expect(findUnstorableText(value)).toBeUndefined();
    },
  );

  it('cuts a long key in the path without splitting a character', () => {
    const issue = findUnstorableText({ [`a${'😀'.repeat(1_000)}`]: '\u0000' });
    expect(issue?.path).toEqual([`a${'😀'.repeat(63)}`]);
  });

  it('walks any nesting depth and names a bounded path', () => {
    const depth = 200_000;
    const nested = (leaf: unknown) => {
      let value = leaf;
      for (let level = 0; level < depth; level += 1) value = [value];
      return value;
    };
    expect(findUnstorableText(nested('ok'))).toBeUndefined();
    expect(findUnstorableText(nested('\u0000'))?.path).toHaveLength(32);
  });
});
