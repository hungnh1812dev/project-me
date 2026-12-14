import type { RichtextTool } from '@abyss/form-commons';

/** `reviewer_settings` is the permission subject of the switch and the log. */
export const REVIEWER_SETTINGS_SUBJECT = 'reviewer_settings';

/** Sessions per page of the owner's log (API default 20, max 100). */
export const REVIEWER_SESSIONS_PAGE_SIZE = 20;

/** Limits of a visitor's note; mirror `reviewerNoteLimits` of the public constants. */
export const REVIEWER_NOTE_LIMITS = {
  TEXT_MAX_LENGTH: 500,
  HTML_MAX_LENGTH: 2000,
} as const;

/** The formatting a note may carry; the entry editor and the owner's log read it with the same schema. */
export const REVIEWER_NOTE_TOOLS: readonly RichtextTool[] = [
  'bold',
  'italic',
  'bulletList',
  'orderedList',
];
