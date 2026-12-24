import { describe, expect, it } from 'vitest';

import {
  changedWordsOf,
  diffWords,
  MERGE_WORD_DIFF_MAX_WORDS,
  splitWords,
  type TextSegment,
} from './ChangedWords.rules';
import type { DiffEntry } from './Conflict.rules';

const changedOf = (segments: readonly TextSegment[]): string[] =>
  segments.filter((segment) => segment.isChanged).map((segment) => segment.text);
const joined = (segments: readonly TextSegment[]): string =>
  segments.map((segment) => segment.text).join('');

const valueEntry: DiffEntry = { path: 'values.title', change: 'changed' };
const NO_MASK: ReadonlySet<string> = new Set();

describe('splitWords', () => {
  it('keeps words, single punctuation and space runs', () => {
    expect(splitWords('Hi, you\n\n ok!')).toEqual(['Hi', ',', ' ', 'you', '\n\n ', 'ok', '!']);
  });
});

describe('diffWords', () => {
  it('marks a replaced and an added word on each side', () => {
    const result = diffWords('The quick brown fox', 'The quick red fox jumps');
    expect(changedOf(result?.server ?? [])).toEqual(['brown']);
    expect(changedOf(result?.submitted ?? [])).toEqual(['red', 'jumps']);
  });

  it.each([
    ['composed', 'Kỹ sư phần mềm', 'Kỹ sư dữ liệu'],
    ['decomposed', 'Kỹ sư phần mềm'.normalize('NFD'), 'Kỹ sư dữ liệu'.normalize('NFD')],
  ])('marks whole Vietnamese words (%s)', (_form, server, submitted) => {
    const result = diffWords(server, submitted);
    expect(changedOf(result?.server ?? []).map((text) => text.normalize('NFC'))).toEqual([
      'phần',
      'mềm',
    ]);
    expect(changedOf(result?.submitted ?? []).map((text) => text.normalize('NFC'))).toEqual([
      'dữ',
      'liệu',
    ]);
  });

  it('marks nothing for a change only in spaces or line breaks', () => {
    const result = diffWords('a b\nc', 'a   b c');
    expect(changedOf(result?.server ?? [])).toEqual([]);
    expect(changedOf(result?.submitted ?? [])).toEqual([]);
  });

  it('is case sensitive', () => {
    const result = diffWords('Hello', 'hello');
    expect(changedOf(result?.server ?? [])).toEqual(['Hello']);
    expect(changedOf(result?.submitted ?? [])).toEqual(['hello']);
  });

  it('compares punctuation one by one', () => {
    const result = diffWords('Wait, what?', 'Wait. what?');
    expect(changedOf(result?.server ?? [])).toEqual([',']);
    expect(changedOf(result?.submitted ?? [])).toEqual(['.']);
  });

  it('marks only the inserted word in a long line', () => {
    const line = Array.from({ length: 40 }, (_, index) => `w${index}`);
    const longer = [...line.slice(0, 20), 'extra', ...line.slice(20)];
    const result = diffWords(line.join(' '), longer.join(' '));
    expect(changedOf(result?.server ?? [])).toEqual([]);
    expect(changedOf(result?.submitted ?? [])).toEqual(['extra']);
  });

  it('keeps the longest common run for a repeated word', () => {
    const result = diffWords('the cat and the dog', 'the dog and the cat');
    expect(changedOf(result?.server ?? [])).toHaveLength(2);
    expect(changedOf(result?.submitted ?? [])).toHaveLength(2);
  });

  it('gives back each side text when the segments are joined', () => {
    const server = 'Kỹ sư,  phần\nmềm !';
    const submitted = ' dữ liệu, ok';
    const result = diffWords(server, submitted);
    expect(joined(result?.server ?? [])).toBe(server);
    expect(joined(result?.submitted ?? [])).toBe(submitted);
  });

  it('compares exactly the word limit and skips one more', () => {
    const atLimit = Array.from({ length: MERGE_WORD_DIFF_MAX_WORDS }, () => 'a').join(' ');
    expect(diffWords(atLimit, 'a')).not.toBeNull();
    expect(diffWords(`${atLimit} a`, 'a')).toBeNull();
    expect(diffWords('a', `${atLimit} a`)).toBeNull();
  });
});

describe('changedWordsOf', () => {
  it('compares a changed field value', () => {
    expect(changedWordsOf(valueEntry, 'a b', 'a c', NO_MASK)).not.toBeNull();
  });

  it.each<DiffEntry>([
    { path: 'values.title', change: 'added' },
    { path: 'values.title', change: 'removed' },
    { path: 'components.skill', change: 'moved' },
    { path: 'components.skill[u1]', change: 'changed' },
  ])('is null for $change on $path', (entry) => {
    expect(changedWordsOf(entry, 'a b', 'a c', NO_MASK)).toBeNull();
  });

  it('is null when a side has no shown text', () => {
    expect(changedWordsOf(valueEntry, null, 'a', NO_MASK)).toBeNull();
    expect(changedWordsOf(valueEntry, 'a', null, NO_MASK)).toBeNull();
  });

  it('is null for a masked field, also through its parent list', () => {
    expect(changedWordsOf(valueEntry, 'a b', 'a c', new Set(['title']))).toBeNull();
    const nested: DiffEntry = { path: 'components.skill[u1].values.level', change: 'changed' };
    expect(changedWordsOf(nested, 'a', 'b', new Set(['skill']))).toBeNull();
    expect(changedWordsOf(nested, 'a', 'b', NO_MASK)).not.toBeNull();
  });
});
