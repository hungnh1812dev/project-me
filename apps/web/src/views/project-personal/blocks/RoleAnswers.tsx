'use client';

import { useState } from 'react';

import { PERSONAL_BLOCK_TEXT } from '@/config/fallback/LastResort.constants';

import type { RolesData } from './SectionBlock';

const PREFORMATTED_CLASS =
  'border-border bg-muted rounded-item overflow-x-auto border p-3 font-mono text-sm leading-relaxed break-words whitespace-pre-wrap';

/** One sample document and a button per role; the chosen role shows its answer (AM-15). */
export function RoleAnswers({ data }: { data: RolesData }) {
  const [chosenIndex, setChosenIndex] = useState(0);
  const chosen = data.roles[chosenIndex] ?? data.roles[0];
  return (
    <div className="flex flex-col gap-4">
      <div>
        <p className="mb-1 text-sm font-semibold">{PERSONAL_BLOCK_TEXT.sampleDocument}</p>
        <pre className={PREFORMATTED_CLASS}>{data.document}</pre>
      </div>
      <fieldset className="m-0 flex min-w-0 flex-wrap gap-2 border-0 p-0">
        <legend className="sr-only">{PERSONAL_BLOCK_TEXT.roles}</legend>
        {data.roles.map((role, index) => (
          <button
            key={role.name}
            type="button"
            aria-pressed={index === chosenIndex}
            onClick={() => setChosenIndex(index)}
            className="border-border rounded-item text-foreground focus-visible:ring-ring aria-pressed:bg-primary aria-pressed:text-primary-foreground aria-pressed:border-primary min-h-11 border px-3 py-1.5 text-sm font-semibold focus-visible:ring-2 focus-visible:outline-none"
          >
            {role.name}
          </button>
        ))}
      </fieldset>
      {chosen !== undefined ? (
        <div aria-live="polite">
          <p className="text-muted-foreground mb-1 text-sm">{chosen.note}</p>
          <p className="mb-1 text-sm font-semibold">{PERSONAL_BLOCK_TEXT.apiAnswer}</p>
          <pre className={PREFORMATTED_CLASS}>{chosen.answer}</pre>
        </div>
      ) : null}
    </div>
  );
}
