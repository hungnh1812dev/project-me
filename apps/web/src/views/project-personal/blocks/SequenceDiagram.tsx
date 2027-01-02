import type { CSSProperties } from 'react';
import { z } from 'zod';

import { DrawSteps } from '@/components/motion/DrawSteps';
import { PERSONAL_BLOCK_TEXT } from '@/config/fallback/LastResort.constants';

const MIN_LANES = 2;
const MAX_LANES = 4;
const MAX_LANE_NAME_LENGTH = 30;
const MAX_MESSAGES = 16;
const MAX_MESSAGE_TEXT_LENGTH = 120;

const LANE_NAME_SCHEMA = z.string().trim().min(1).max(MAX_LANE_NAME_LENGTH);

export const SEQUENCE_DATA_SCHEMA = z
  .object({
    lanes: z.array(LANE_NAME_SCHEMA).min(MIN_LANES).max(MAX_LANES),
    messages: z
      .array(
        z.object({
          from: LANE_NAME_SCHEMA,
          to: LANE_NAME_SCHEMA,
          text: z.string().trim().min(1).max(MAX_MESSAGE_TEXT_LENGTH),
        }),
      )
      .min(1)
      .max(MAX_MESSAGES),
  })
  .refine((data) => new Set(data.lanes).size === data.lanes.length, {
    message: 'lane names must be unique',
  })
  .refine(
    (data) => data.messages.every((m) => data.lanes.includes(m.from) && data.lanes.includes(m.to)),
    {
      message: 'a message must name lanes',
    },
  );

type SequenceData = z.infer<typeof SEQUENCE_DATA_SCHEMA>;

const GRID_COLUMNS_OF_LANES: Readonly<Record<number, string>> = {
  2: 'sm:grid-cols-2',
  3: 'sm:grid-cols-3',
  4: 'sm:grid-cols-4',
};

/** The grid lines a message spans: from the first to the last lane it names, inclusive. */
function columnSpanOf(data: SequenceData, from: string, to: string): CSSProperties {
  const first = Math.min(data.lanes.indexOf(from), data.lanes.indexOf(to));
  const last = Math.max(data.lanes.indexOf(from), data.lanes.indexOf(to));
  return { '--column-start': first + 1, '--column-end': last + 2 } as CSSProperties;
}

/** Up to four lanes and the messages between them in order; text in reading order (AM-15). */
export function SequenceDiagram({ data }: { data: SequenceData }) {
  const columns = GRID_COLUMNS_OF_LANES[data.lanes.length] ?? '';
  return (
    <div className="flex flex-col gap-3">
      <ul className={`grid gap-2 ${columns} grid-cols-2`}>
        {data.lanes.map((lane) => (
          <li
            key={lane}
            className="border-border bg-muted rounded-item border px-2 py-1 text-center text-sm font-semibold break-words"
          >
            {lane}
          </li>
        ))}
      </ul>
      <DrawSteps as="ol" className={`grid gap-2 ${columns}`}>
        {data.messages.map((message, index) => (
          <li
            key={`${index}-${message.text}`}
            style={columnSpanOf(data, message.from, message.to)}
            className="border-border bg-card rounded-item min-w-0 border p-2 sm:[grid-column:var(--column-start)/var(--column-end)]"
          >
            <p className="text-muted-foreground text-xs break-words">
              {message.from} <span aria-hidden="true">→</span>
              <span className="sr-only">{PERSONAL_BLOCK_TEXT.messageTo}</span> {message.to}
            </p>
            <p className="text-sm leading-relaxed break-words">{message.text}</p>
          </li>
        ))}
      </DrawSteps>
    </div>
  );
}
