import { z } from 'zod';

import { turnstileTokenSchema } from '../../human-check';
import { REVIEWER_NOTE_LIMITS } from '../domain/Reviewer.constants';
import { sanitizeReviewerNote } from '../domain/ReviewerNote.rules';

/** The entry note: capped before sanitising, then stored only as sanitised HTML. */
const reviewerNoteSchema = z
  .string()
  .max(REVIEWER_NOTE_LIMITS.HTML_MAX_LENGTH)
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
