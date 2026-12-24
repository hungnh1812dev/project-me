import type { DiffEntry } from './Conflict.rules';
import { fieldPathOf, isMaskedPath, parseEntryPath } from './Merge.reducer';

/** Most words per side that are compared; a longer side shows unmarked (CE-23). */
export const MERGE_WORD_DIFF_MAX_WORDS = 2000;

const TOKEN = /[\p{L}\p{M}\p{N}]+|\s+|[^\s]/gu;
const SPACE_TOKEN = /^\s/u;

/** A run of one side's shown text, marked when the other side lacks it. */
export interface TextSegment {
  text: string;
  isChanged: boolean;
}

export interface ChangedWords {
  server: readonly TextSegment[];
  submitted: readonly TextSegment[];
}

/**
 * Splits a shown text into words (letters, marks, digits of any script),
 * single punctuation characters and runs of spaces or line breaks. Joining the
 * tokens gives back the text.
 */
export function splitWords(text: string): string[] {
  return text.match(TOKEN) ?? [];
}

const isSpaceToken = (token: string): boolean => SPACE_TOKEN.test(token);

/** Marks, per token index of `left` and `right`, the tokens outside their longest common run. */
function unsharedFlags(left: readonly string[], right: readonly string[]): [boolean[], boolean[]] {
  const width = right.length + 1;
  const lengths = new Uint16Array((left.length + 1) * width);
  for (let i = left.length - 1; i >= 0; i -= 1) {
    for (let j = right.length - 1; j >= 0; j -= 1) {
      lengths[i * width + j] =
        left[i] === right[j]
          ? (lengths[(i + 1) * width + j + 1] ?? 0) + 1
          : Math.max(lengths[(i + 1) * width + j] ?? 0, lengths[i * width + j + 1] ?? 0);
    }
  }
  const leftChanged = left.map(() => true);
  const rightChanged = right.map(() => true);
  let i = 0;
  let j = 0;
  while (i < left.length && j < right.length) {
    if (left[i] === right[j]) {
      leftChanged[i] = false;
      rightChanged[j] = false;
      i += 1;
      j += 1;
    } else if ((lengths[(i + 1) * width + j] ?? 0) >= (lengths[i * width + j + 1] ?? 0)) {
      i += 1;
    } else {
      j += 1;
    }
  }
  return [leftChanged, rightChanged];
}

function segmentsOf(
  tokens: readonly string[],
  changedByWordIndex: readonly boolean[],
): TextSegment[] {
  let wordIndex = 0;
  return tokens.map((text) => {
    if (isSpaceToken(text)) return { text, isChanged: false };
    const isChanged = changedByWordIndex[wordIndex] ?? false;
    wordIndex += 1;
    return { text, isChanged };
  });
}

/**
 * Compares the non-space tokens of both sides (case counts) and marks those
 * outside their longest common run. Null when a side passes the word limit.
 */
export function diffWords(serverText: string, submittedText: string): ChangedWords | null {
  const serverTokens = splitWords(serverText);
  const submittedTokens = splitWords(submittedText);
  const serverWords = serverTokens.filter((token) => !isSpaceToken(token));
  const submittedWords = submittedTokens.filter((token) => !isSpaceToken(token));
  if (
    serverWords.length > MERGE_WORD_DIFF_MAX_WORDS ||
    submittedWords.length > MERGE_WORD_DIFF_MAX_WORDS
  ) {
    return null;
  }
  const [serverChanged, submittedChanged] = unsharedFlags(serverWords, submittedWords);
  return {
    server: segmentsOf(serverTokens, serverChanged),
    submitted: segmentsOf(submittedTokens, submittedChanged),
  };
}

/**
 * The changed words of one merge entry, or null when it is not marked: not a
 * changed field value, a side without a shown text, or a masked field.
 */
export function changedWordsOf(
  entry: DiffEntry,
  serverText: string | null,
  submittedText: string | null,
  masked: ReadonlySet<string>,
): ChangedWords | null {
  if (entry.change !== 'changed' || serverText === null || submittedText === null) return null;
  const parsed = parseEntryPath(entry.path);
  if (parsed === null || parsed.kind !== 'value') return null;
  if (isMaskedPath(fieldPathOf(parsed), masked)) return null;
  return diffWords(serverText, submittedText);
}
