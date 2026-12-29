'use client';

import { useState } from 'react';
import { z } from 'zod';

const MIN_ROLES = 2;
const MAX_ROLES = 6;
const MAX_ROLE_NAME_LENGTH = 30;
const MAX_ROLE_NOTE_LENGTH = 200;
const MAX_DOCUMENT_LENGTH = 1200;
const MAX_ANSWER_LENGTH = 1200;
const DOCUMENT_HEADING = 'Sample document';
const ROLES_LABEL = 'Role';
const ANSWER_HEADING = 'What the API answers';

/** Plain text that keeps its line breaks, so it is trimmed only. */
const PREFORMATTED_TEXT = (maxLength: number) => z.string().trim().min(1).max(maxLength);

export const ROLES_DATA_SCHEMA = z
  .object({
    document: PREFORMATTED_TEXT(MAX_DOCUMENT_LENGTH),
    roles: z
      .array(
        z.object({
          name: z.string().trim().min(1).max(MAX_ROLE_NAME_LENGTH),
          note: z.string().trim().min(1).max(MAX_ROLE_NOTE_LENGTH),
          answer: PREFORMATTED_TEXT(MAX_ANSWER_LENGTH),
        }),
      )
      .min(MIN_ROLES)
      .max(MAX_ROLES),
  })
  .refine((data) => new Set(data.roles.map((role) => role.name)).size === data.roles.length, {
    message: 'role names must be unique',
  });

const PREFORMATTED_CLASS =
  'border-border bg-muted rounded-item overflow-x-auto border p-3 font-mono text-sm leading-relaxed break-words whitespace-pre-wrap';

/** One sample document and a button per role; the chosen role shows its answer (AM-15). */
export function RoleAnswers({ data }: { data: z.infer<typeof ROLES_DATA_SCHEMA> }) {
  const [chosenIndex, setChosenIndex] = useState(0);
  const chosen = data.roles[chosenIndex] ?? data.roles[0];
  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="mb-1 text-sm font-semibold">{DOCUMENT_HEADING}</p>
        <pre className={PREFORMATTED_CLASS}>{data.document}</pre>
      </div>
      <fieldset className="m-0 flex min-w-0 flex-wrap gap-2 border-0 p-0">
        <legend className="sr-only">{ROLES_LABEL}</legend>
        {data.roles.map((role, index) => (
          <button
            key={role.name}
            type="button"
            aria-pressed={index === chosenIndex}
            onClick={() => setChosenIndex(index)}
            className="border-border rounded-item text-foreground focus-visible:ring-ring aria-pressed:bg-primary aria-pressed:text-primary-foreground aria-pressed:border-primary border px-3 py-1.5 text-sm font-semibold focus-visible:ring-2 focus-visible:outline-none"
          >
            {role.name}
          </button>
        ))}
      </fieldset>
      {chosen !== undefined ? (
        <div aria-live="polite">
          <p className="text-muted-foreground mb-1 text-sm">{chosen.note}</p>
          <p className="mb-1 text-sm font-semibold">{ANSWER_HEADING}</p>
          <pre className={PREFORMATTED_CLASS}>{chosen.answer}</pre>
        </div>
      ) : null}
    </div>
  );
}
