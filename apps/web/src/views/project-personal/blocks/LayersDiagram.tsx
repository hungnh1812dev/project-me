import { Fragment } from 'react';
import { z } from 'zod';

import { DrawSteps } from '@/components/motion/DrawSteps';

const MAX_LAYER_ROWS = 6;
const MAX_BOXES_PER_ROW = 4;
const MAX_BOX_TITLE_LENGTH = 40;
const MAX_BOX_TEXT_LENGTH = 160;
const MAX_BOX_ITEMS = 12;
const MAX_BOX_ITEM_LENGTH = 30;
const MAX_ARROW_LABELS = 4;
const MAX_ARROW_LABEL_LENGTH = 60;

const BOX_SCHEMA = z.object({
  title: z.string().trim().min(1).max(MAX_BOX_TITLE_LENGTH),
  text: z.string().trim().min(1).max(MAX_BOX_TEXT_LENGTH).optional(),
  items: z.array(z.string().trim().min(1).max(MAX_BOX_ITEM_LENGTH)).max(MAX_BOX_ITEMS).optional(),
});

export const LAYERS_DATA_SCHEMA = z.object({
  rows: z
    .array(
      z.object({
        boxes: z.array(BOX_SCHEMA).min(1).max(MAX_BOXES_PER_ROW),
        arrowsBelow: z
          .array(z.string().trim().min(1).max(MAX_ARROW_LABEL_LENGTH))
          .max(MAX_ARROW_LABELS)
          .optional(),
      }),
    )
    .min(1)
    .max(MAX_LAYER_ROWS),
});

/** Rows of boxes, top to bottom, with labelled arrows to the next row (AM-15). */
export function LayersDiagram({ data }: { data: z.infer<typeof LAYERS_DATA_SCHEMA> }) {
  const lastIndex = data.rows.length - 1;
  return (
    <DrawSteps className="flex flex-col gap-2">
      {data.rows.map((row, rowIndex) => (
        <Fragment key={rowIndex}>
          <ul className="grid gap-3 sm:grid-cols-[repeat(auto-fit,minmax(11rem,1fr))]">
            {row.boxes.map((box, boxIndex) => (
              <li
                key={`${boxIndex}-${box.title}`}
                className="border-border rounded-item bg-card min-w-0 border p-3"
              >
                <p className="font-display text-base leading-tight font-bold break-words">
                  {box.title}
                </p>
                {box.text !== undefined ? (
                  <p className="text-muted-foreground mt-1 text-sm leading-relaxed break-words">
                    {box.text}
                  </p>
                ) : null}
                {box.items !== undefined && box.items.length > 0 ? (
                  <ul className="mt-2 flex flex-wrap gap-1.5">
                    {box.items.map((item, itemIndex) => (
                      <li
                        key={`${itemIndex}-${item}`}
                        className="border-border bg-muted text-foreground rounded-item border px-2 py-0.5 text-xs break-words"
                      >
                        {item}
                      </li>
                    ))}
                  </ul>
                ) : null}
              </li>
            ))}
          </ul>
          {rowIndex < lastIndex ? (
            <ul className="text-muted-foreground flex flex-wrap justify-center gap-x-6 gap-y-1 text-sm">
              {row.arrowsBelow !== undefined && row.arrowsBelow.length > 0 ? (
                row.arrowsBelow.map((label, labelIndex) => (
                  <li key={`${labelIndex}-${label}`} className="min-w-0 break-words">
                    <span aria-hidden="true">↓ </span>
                    {label}
                  </li>
                ))
              ) : (
                <li aria-hidden="true">↓</li>
              )}
            </ul>
          ) : null}
        </Fragment>
      ))}
    </DrawSteps>
  );
}
