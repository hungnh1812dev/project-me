import sanitizeHtml from 'sanitize-html';

import { REVIEWER_NOTE_LIMITS } from './Reviewer.constants';

const NOTE_ALLOWED_TAGS = ['p', 'br', 'strong', 'em', 'ul', 'ol', 'li'];

const NOTE_SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: NOTE_ALLOWED_TAGS,
  allowedAttributes: {},
  allowedSchemes: [],
  allowedSchemesAppliedToAttributes: [],
  allowProtocolRelative: false,
  disallowedTagsMode: 'discard',
};

const TEXT_ONLY_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [],
  allowedAttributes: {},
};

/** What `sanitize-html` escapes in text; reversed so the length counts what a reader sees. */
const ESCAPED_TEXT: ReadonlyArray<readonly [string, string]> = [
  ['&lt;', '<'],
  ['&gt;', '>'],
  ['&quot;', '"'],
  ['&amp;', '&'],
];

export const REVIEWER_NOTE_ISSUES = {
  EMPTY: 'must have some text',
  TEXT_TOO_LONG: `must be at most ${REVIEWER_NOTE_LIMITS.TEXT_MAX_LENGTH} characters of text`,
  HTML_TOO_LONG: `must be at most ${REVIEWER_NOTE_LIMITS.HTML_MAX_LENGTH} characters of markup`,
} as const;

export type SanitizedReviewerNote =
  | { readonly isValid: true; readonly html: string }
  | { readonly isValid: false; readonly issue: string };

function visibleTextOf(html: string): string {
  const escaped = sanitizeHtml(html, TEXT_ONLY_OPTIONS);
  return ESCAPED_TEXT.reduce((text, [from, to]) => text.replaceAll(from, to), escaped).trim();
}

/** The sanitised note (allowlist only, no attribute) or the reason it is refused. */
export function sanitizeReviewerNote(html: string): SanitizedReviewerNote {
  const clean = sanitizeHtml(html, NOTE_SANITIZE_OPTIONS).trim();
  const textLength = visibleTextOf(clean).length;
  if (textLength === 0) return { isValid: false, issue: REVIEWER_NOTE_ISSUES.EMPTY };
  if (textLength > REVIEWER_NOTE_LIMITS.TEXT_MAX_LENGTH) {
    return { isValid: false, issue: REVIEWER_NOTE_ISSUES.TEXT_TOO_LONG };
  }
  if (clean.length > REVIEWER_NOTE_LIMITS.HTML_MAX_LENGTH) {
    return { isValid: false, issue: REVIEWER_NOTE_ISSUES.HTML_TOO_LONG };
  }
  return { isValid: true, html: clean };
}
