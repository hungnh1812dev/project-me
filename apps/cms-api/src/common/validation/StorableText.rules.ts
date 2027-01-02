import type { RequestIssue } from './SharedSchemas.rules';

const NUL = '\u0000';
/** With the `u` flag a valid pair is one code point, so only a lone surrogate matches. */
const LONE_SURROGATE = /\p{Surrogate}/u;
/** Longest path an issue names; what lies deeper is reported at this depth. */
const MAX_ISSUE_PATH_LENGTH = 32;
/** Longest key an issue repeats, in code points, so a refusal stays small. */
const MAX_ISSUE_KEY_LENGTH = 64;

export const UNSTORABLE_TEXT_MESSAGES = {
  VALUE: 'The text holds characters that cannot be stored.',
  KEY: 'A key of this object holds characters that cannot be stored.',
} as const;

/** PostgreSQL text cannot hold U+0000, and a lone surrogate is not valid UTF-8 (D28 point 3). */
export function hasUnstorableCharacters(text: string): boolean {
  return text.includes(NUL) || LONE_SURROGATE.test(text);
}

interface Container {
  readonly value: object;
  /** Key in the parent; undefined for the root. */
  readonly key?: string;
  readonly parent?: Container;
}

function pathTo(container: Container): string[] {
  const path: string[] = [];
  for (let at: Container | undefined = container; at?.key !== undefined; at = at.parent) {
    path.push(at.key);
  }
  return path.reverse();
}

/** The first slice bounds the work: a code point takes at most two units. */
function shortKey(key: string): string {
  return Array.from(key.slice(0, MAX_ISSUE_KEY_LENGTH * 2))
    .slice(0, MAX_ISSUE_KEY_LENGTH)
    .join('');
}

function issueAt(path: readonly string[], message: string): RequestIssue {
  return { path: path.slice(0, MAX_ISSUE_PATH_LENGTH).map(shortKey), message };
}

/**
 * Looks at every string and object key of a parsed request value and names the place of
 * one that cannot be stored; a refused key is named by its object, never by itself. The
 * walk keeps its own stack, so no nesting depth can overflow the call stack.
 */
export function findUnstorableText(root: unknown): RequestIssue | undefined {
  if (typeof root === 'string') {
    return hasUnstorableCharacters(root) ? issueAt([], UNSTORABLE_TEXT_MESSAGES.VALUE) : undefined;
  }
  if (typeof root !== 'object' || root === null) return undefined;

  const pending: Container[] = [{ value: root }];
  for (let current = pending.pop(); current !== undefined; current = pending.pop()) {
    for (const [key, value] of Object.entries(current.value) as [string, unknown][]) {
      if (hasUnstorableCharacters(key)) {
        return issueAt(pathTo(current), UNSTORABLE_TEXT_MESSAGES.KEY);
      }
      if (typeof value === 'string') {
        if (hasUnstorableCharacters(value)) {
          return issueAt([...pathTo(current), key], UNSTORABLE_TEXT_MESSAGES.VALUE);
        }
      } else if (typeof value === 'object' && value !== null) {
        pending.push({ value, key, parent: current });
      }
    }
  }
  return undefined;
}
