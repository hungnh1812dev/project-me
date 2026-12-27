import type { ReactNode } from 'react';
import { Card, Radio } from '@abyss/form-commons';

import type { TextSegment } from './ChangedWords.rules';

export type DiffSide = 'server' | 'client';

export interface DiffViewerOption {
  /** Short name of the side ("Saved version", "Your version"). */
  label: string;
  /** What this side holds. `null` renders `emptyText`. */
  content: ReactNode | null;
  /** The shown text split into runs; a changed run is marked. Replaces `content` when given. */
  segments?: readonly TextSegment[];
}

/** Hidden text that lets a screen reader tell the marked words apart (CE-23). */
export interface ChangedWordText {
  savedPrefix: string;
  minePrefix: string;
  count: (changedCount: number) => string;
}

export interface DiffViewerBlockProps {
  /** Radio group name, unique on the page. */
  name: string;
  /** What differs ("Position", "Skill 2 > Level"). */
  title: string;
  /** Kind of difference ("Changed", "Added", "Removed", "Moved"). */
  changeLabel: string;
  server: DiffViewerOption;
  client: DiffViewerOption;
  choice: DiffSide;
  onChoiceChange: (side: DiffSide) => void;
  /** Shown for a side with no value. */
  emptyText: string;
  /** Needed to mark the `segments` of a side; with none, a side with segments shows them unmarked. */
  changedWordText?: ChangedWordText;
}

const SIDES: readonly DiffSide[] = ['server', 'client'];
const OPTION_CLASSES =
  'grid min-w-0 cursor-pointer content-start gap-1 rounded-item border p-2 text-sm has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring';
const SELECTED_OPTION_CLASSES = 'border-primary bg-info-soft';
const IDLE_OPTION_CLASSES = 'border-border bg-background hover:bg-muted';
const MARK_BASE_CLASSES = 'rounded-sm font-medium text-foreground underline underline-offset-2';
const MARK_CLASSES: Record<DiffSide, string> = {
  server: `${MARK_BASE_CLASSES} bg-warning-soft decoration-dotted`,
  client: `${MARK_BASE_CLASSES} bg-success-soft decoration-solid`,
};

function SegmentedText({
  segments,
  side,
  changedWordText,
}: {
  segments: readonly TextSegment[];
  side: DiffSide;
  changedWordText: ChangedWordText | undefined;
}) {
  const changedCount = segments.filter((segment) => segment.isChanged).length;
  if (changedWordText === undefined || changedCount === 0) {
    return <>{segments.map((segment) => segment.text).join('')}</>;
  }
  const prefix = side === 'server' ? changedWordText.savedPrefix : changedWordText.minePrefix;
  return (
    <>
      {segments.map((segment, index) =>
        segment.isChanged ? (
          <mark key={index} className={MARK_CLASSES[side]}>
            <span className="sr-only">{prefix} </span>
            {segment.text}
          </mark>
        ) : (
          segment.text
        ),
      )}
      <span className="sr-only"> {changedWordText.count(changedCount)}</span>
    </>
  );
}

/**
 * One difference between two versions of a value. Each side is a radio
 * card; the chosen side is outlined and tinted. Values are rendered as
 * text by the caller (`content`), never as HTML.
 */
function DiffViewerBlock({
  name,
  title,
  changeLabel,
  server,
  client,
  choice,
  onChoiceChange,
  emptyText,
  changedWordText,
}: DiffViewerBlockProps) {
  const options: Record<DiffSide, DiffViewerOption> = { server, client };
  return (
    <Card asChild padding="compact">
      <fieldset data-slot="diff-viewer-block" className="m-0 grid min-w-0 gap-2">
        <legend className="sr-only">{title}</legend>
        <div className="flex items-center justify-between gap-2" aria-hidden>
          <span className="text-sm font-medium text-foreground">{title}</span>
          <span className="rounded-item bg-muted px-1.5 py-0.5 text-xs text-muted-foreground">
            {changeLabel}
          </span>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {SIDES.map((side) => {
            const option = options[side];
            const selected = choice === side;
            return (
              <label
                key={side}
                className={`${OPTION_CLASSES} ${selected ? SELECTED_OPTION_CLASSES : IDLE_OPTION_CLASSES}`}
              >
                <span className="flex items-center gap-2 font-medium text-foreground">
                  <Radio
                    name={name}
                    value={side}
                    checked={selected}
                    onChange={() => onChoiceChange(side)}
                  />
                  {option.label}
                </span>
                <span className="min-w-0 break-words whitespace-pre-wrap text-foreground">
                  {option.segments !== undefined ? (
                    <SegmentedText
                      segments={option.segments}
                      side={side}
                      changedWordText={changedWordText}
                    />
                  ) : option.content === null ? (
                    <span className="text-muted-foreground">{emptyText}</span>
                  ) : (
                    option.content
                  )}
                </span>
              </label>
            );
          })}
        </div>
      </fieldset>
    </Card>
  );
}

export { DiffViewerBlock };
