import { z } from 'zod';

import {
  hasUnstorableCharacters,
  UNSTORABLE_TEXT_MESSAGES,
} from '../../../common/validation/StorableText.rules';
import { turnstileTokenSchema } from '../../human-check';
import { REVIEWER_NOTE_LIMITS, REVIEWER_VISITOR_ROLES } from '../domain/Reviewer.constants';
import { sanitizeReviewerNote } from '../domain/ReviewerNote.rules';

/** The optional entry note: capped before sanitising, then stored only as sanitised HTML; no text is null. */
const reviewerNoteSchema = z
  .string()
  .max(REVIEWER_NOTE_LIMITS.HTML_MAX_LENGTH)
  .refine((raw) => !hasUnstorableCharacters(raw), { message: UNSTORABLE_TEXT_MESSAGES.VALUE })
  .transform((raw, ctx) => {
    const note = sanitizeReviewerNote(raw);
    if (note.isValid) return note.html;
    ctx.addIssue({ code: 'custom', message: note.issue });
    return z.NEVER;
  })
  .optional()
  .transform((note) => note ?? null);

/** `POST /reviewer/sessions`. Strict: unknown keys are rejected. */
export const createReviewerSessionSchema = z.strictObject({
  visitorRole: z.enum(REVIEWER_VISITOR_ROLES),
  note: reviewerNoteSchema,
  turnstileToken: turnstileTokenSchema,
});

export type CreateReviewerSessionRequest = z.infer<typeof createReviewerSessionSchema>;

/** `PUT /reviewer/settings`. */
export const reviewerSettingsSchema = z.strictObject({
  enabled: z.boolean(),
});

export type ReviewerSettingsRequest = z.infer<typeof reviewerSettingsSchema>;
