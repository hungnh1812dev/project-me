import { z } from 'zod';

import { turnstileTokenSchema } from '../../human-check';
import { REVIEWER_NOTE_LIMITS } from '../domain/Reviewer.constants';
import { sanitizeReviewerNote } from '../domain/ReviewerNote.rules';

/* eslint-disable no-control-regex -- NUL is exactly what is refused */
const UNSTORABLE_CHARACTERS =
  /\u0000|[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/;
/* eslint-enable no-control-regex */

/** The entry note: capped before sanitising, then stored only as sanitised HTML. */
const reviewerNoteSchema = z
  .string()
  .max(REVIEWER_NOTE_LIMITS.HTML_MAX_LENGTH)
  // Postgres text cannot hold NUL and a lone surrogate is not valid UTF-8: both would fail the insert.
  .refine((raw) => !UNSTORABLE_CHARACTERS.test(raw), {
    message: 'The note holds characters that cannot be stored.',
  })
  .transform((raw, ctx) => {
    const note = sanitizeReviewerNote(raw);
    if (note.isValid) return note.html;
    ctx.addIssue({ code: 'custom', message: note.issue });
    return z.NEVER;
  });

/** `POST /reviewer/sessions`. Strict: unknown keys are rejected. */
export const createReviewerSessionSchema = z.strictObject({
  note: reviewerNoteSchema,
  turnstileToken: turnstileTokenSchema,
});

export type CreateReviewerSessionRequest = z.infer<typeof createReviewerSessionSchema>;

/** `PUT /reviewer/settings`. */
export const reviewerSettingsSchema = z.strictObject({
  enabled: z.boolean(),
});

export type ReviewerSettingsRequest = z.infer<typeof reviewerSettingsSchema>;
