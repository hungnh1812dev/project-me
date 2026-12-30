import { z } from 'zod';

import { DrawSteps } from '@/components/motion/DrawSteps';

const MIN_FLOW_STEPS = 2;
const MAX_FLOW_STEPS = 8;
const MAX_FLOW_TITLE_LENGTH = 60;
const MAX_FLOW_TEXT_LENGTH = 200;

export const FLOW_DATA_SCHEMA = z.object({
  steps: z
    .array(
      z.object({
        title: z.string().trim().min(1).max(MAX_FLOW_TITLE_LENGTH),
        text: z.string().trim().min(1).max(MAX_FLOW_TEXT_LENGTH).optional(),
      }),
    )
    .min(MIN_FLOW_STEPS)
    .max(MAX_FLOW_STEPS),
});

/** Steps in a row joined by arrows; one below the other on a phone (AM-15). */
export function FlowDiagram({ data }: { data: z.infer<typeof FLOW_DATA_SCHEMA> }) {
  return (
    <DrawSteps
      as="ol"
      className="flex flex-col items-stretch gap-2 sm:flex-row sm:flex-wrap sm:items-stretch"
    >
      {data.steps.map((step, index) => (
        <li
          key={`${index}-${step.title}`}
          className="flex min-w-0 flex-col gap-2 sm:flex-row sm:items-center"
        >
          {index > 0 ? (
            <span
              aria-hidden="true"
              className="text-muted-foreground self-center text-xl sm:rotate-0"
            >
              <span className="sm:hidden">↓</span>
              <span className="hidden sm:inline">→</span>
            </span>
          ) : null}
          <div className="border-border rounded-item bg-card h-full min-w-0 border p-3 sm:max-w-56">
            <p className="font-display text-base leading-tight font-bold break-words">
              {step.title}
            </p>
            {step.text !== undefined ? (
              <p className="text-muted-foreground mt-1 text-sm leading-relaxed break-words">
                {step.text}
              </p>
            ) : null}
          </div>
        </li>
      ))}
    </DrawSteps>
  );
}
