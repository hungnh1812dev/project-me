import { useId, useState, type PointerEvent, type ReactNode } from 'react';
import { Card } from '@abyss/form-commons';
import { formatUtcDay } from '@lib/DateFormat.rules';

const PERCENT = 100;
/** Share of its slot a column fills: few columns stay slim, many stay readable. */
const COLUMN_SHARE = { few: 0.4, many: 0.7 } as const;
const MANY_COLUMNS = 10;
/** Keeps a count of 1 visible next to a very high one. */
const MIN_BAR_PERCENT = 2;
const BAR_RADIUS = 2;
/** Space between two parts of one column, so they stay apart without their colour. */
const PART_GAP_PERCENT = 2;

const percent = (value: number) => `${value}%`;

function barPercent(count: number, max: number): number {
  if (count === 0) return 0;
  return Math.max((count / max) * PERCENT, MIN_BAR_PERCENT);
}

/** Places the parts on top of each other; a part with no count takes no space. */
function stackOf(parts: readonly ColumnPart[], max: number) {
  const shown = parts.filter(({ count }) => count > 0);
  const heights = shown.map(({ count }) => barPercent(count, max));
  return shown.map((part, index) => {
    const upTo = heights.slice(0, index + 1).reduce((sum, height) => sum + height, 0);
    const height = heights[index] ?? 0;
    const gap = index === 0 ? 0 : Math.min(PART_GAP_PERCENT, height / 2);
    return { ...part, top: PERCENT - upTo, height: height - gap };
  });
}

export function ChartCard({
  title,
  titleId,
  children,
}: {
  title: string;
  titleId: string;
  children: ReactNode;
}) {
  return (
    <Card asChild>
      <section aria-labelledby={titleId} className="grid min-w-0 content-start gap-3">
        <h3 id={titleId} className="m-0 text-sm font-medium text-foreground">
          {title}
        </h3>
        {children}
      </section>
    </Card>
  );
}

export interface DayCount {
  /** UTC day, `YYYY-MM-DD`. */
  date: string;
  count: number;
}

/** One part of a column, drawn from the bottom up; the class carries its colour. */
export interface ColumnPart {
  key: string;
  count: number;
  className: string;
}

export interface ChartColumn {
  key: string;
  /** The time the column stands for, shown under the first and last one. */
  label: string;
  /** The column's numbers in words. */
  valueText: string;
  parts: readonly ColumnPart[];
}

/**
 * Columns over time. A see-through range input lies over the plot, so hovering,
 * touch, the arrow keys and a screen reader all pick a column the native way;
 * the picked column's value shows in the line above the plot.
 */
export function ColumnsChart({
  title,
  columns,
  summary,
  children,
}: {
  title: string;
  columns: readonly ChartColumn[];
  /** The line above the plot while no column is picked. */
  summary: string;
  children?: ReactNode;
}) {
  const titleId = useId();
  const lastIndex = columns.length - 1;
  const [pickedIndex, setPickedIndex] = useState<number | null>(null);
  const totalOf = ({ parts }: ChartColumn) => parts.reduce((sum, { count }) => sum + count, 0);
  const max = Math.max(...columns.map(totalOf), 1);
  const textOf = ({ label, valueText }: ChartColumn) => `${label}: ${valueText}`;
  const picked = pickedIndex === null ? undefined : columns[pickedIndex];

  const slot = PERCENT / columns.length;
  const columnWidth = slot * (columns.length > MANY_COLUMNS ? COLUMN_SHARE.many : COLUMN_SHARE.few);

  const pickUnderPointer = (event: PointerEvent<HTMLInputElement>) => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    if (width === 0) return;
    const index = Math.floor(((event.clientX - left) / width) * columns.length);
    setPickedIndex(Math.min(Math.max(index, 0), lastIndex));
  };

  return (
    <ChartCard title={title} titleId={titleId}>
      <p className="m-0 text-xs text-muted-foreground tabular-nums">
        {picked === undefined ? summary : textOf(picked)}
      </p>
      <div className="relative rounded-item has-focus-visible:ring-2 has-focus-visible:ring-ring">
        <svg aria-hidden="true" className="block h-24 w-full border-b border-border">
          {columns.map((column, index) => (
            <g key={column.key}>
              {index === pickedIndex ? (
                <rect
                  x={percent(index * slot)}
                  width={percent(slot)}
                  height="100%"
                  className="fill-muted"
                />
              ) : null}
              {stackOf(column.parts, max).map(({ key, className, top, height }) => (
                <rect
                  key={key}
                  x={percent(index * slot + (slot - columnWidth) / 2)}
                  y={percent(top)}
                  width={percent(columnWidth)}
                  height={percent(height)}
                  rx={BAR_RADIUS}
                  className={className}
                />
              ))}
            </g>
          ))}
        </svg>
        <input
          type="range"
          min={0}
          max={lastIndex}
          value={pickedIndex ?? lastIndex}
          aria-labelledby={titleId}
          aria-valuetext={columns
            .slice(pickedIndex ?? lastIndex)
            .slice(0, 1)
            .map(textOf)
            .join('')}
          onChange={(event) => setPickedIndex(event.currentTarget.valueAsNumber)}
          onFocus={() => setPickedIndex((index) => index ?? lastIndex)}
          onBlur={() => setPickedIndex(null)}
          onPointerMove={pickUnderPointer}
          onPointerLeave={() => setPickedIndex(null)}
          className="absolute inset-0 m-0 size-full cursor-crosshair opacity-0"
        />
      </div>
      <div
        aria-hidden="true"
        className="flex justify-between text-xs text-muted-foreground tabular-nums"
      >
        {columns
          .filter((_column, index) => index === 0 || index === lastIndex)
          .map(({ key, label }) => (
            <span key={key}>{label}</span>
          ))}
      </div>
      <ul aria-labelledby={titleId} className="sr-only">
        {columns.map((column) => (
          <li key={column.key}>{textOf(column)}</li>
        ))}
      </ul>
      {children}
    </ChartCard>
  );
}

/** One count per UTC day. */
export function DailyColumnsChart({
  title,
  days,
  valueText,
  totalText,
}: {
  title: string;
  days: readonly DayCount[];
  valueText: (count: number) => string;
  totalText: (count: number) => string;
}) {
  return (
    <ColumnsChart
      title={title}
      summary={totalText(days.reduce((sum, { count }) => sum + count, 0))}
      columns={days.map(({ date, count }) => ({
        key: date,
        label: formatUtcDay(date),
        valueText: valueText(count),
        parts: [{ key: 'count', count, className: 'fill-primary' }],
      }))}
    />
  );
}

/** One bar per group with its value written beside it, so nothing waits for a hover. */
export function GroupBarsChart({
  title,
  groups,
}: {
  title: string;
  groups: readonly { key: string; label: string; count: number }[];
}) {
  const titleId = useId();
  const max = Math.max(...groups.map(({ count }) => count), 1);
  return (
    <ChartCard title={title} titleId={titleId}>
      <dl className="m-0 grid gap-4">
        {groups.map(({ key, label, count }) => (
          <div key={key} className="grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="m-0 text-xs font-medium text-foreground tabular-nums">{count}</dd>
            <svg aria-hidden="true" className="col-span-2 block h-2 w-full">
              <rect width="100%" height="100%" rx={BAR_RADIUS} className="fill-muted" />
              <rect
                width={percent(barPercent(count, max))}
                height="100%"
                rx={BAR_RADIUS}
                className="fill-primary"
              />
            </svg>
          </div>
        ))}
      </dl>
    </ChartCard>
  );
}

export interface RingPart {
  key: string;
  count: number;
  /** Stroke colour of the part. */
  className: string;
}

const RING = { size: 120, center: 60, radius: 50, width: 16 } as const;
/** Empty space between two parts, in percent of the ring. */
const RING_GAP = 1;

/** Shares of a whole as a ring. Decorative: the caller writes every number beside it. */
export function RingChart({
  parts,
  children,
}: {
  parts: readonly RingPart[];
  children: ReactNode;
}) {
  const shown = parts.filter(({ count }) => count > 0);
  const total = shown.reduce((sum, { count }) => sum + count, 0);
  const gap = shown.length > 1 ? RING_GAP : 0;
  return (
    <div className="relative size-36 shrink-0">
      <svg
        aria-hidden="true"
        viewBox={`0 0 ${RING.size} ${RING.size}`}
        className="size-full -rotate-90"
      >
        {shown.map(({ key, count, className }, index) => {
          const before = shown.slice(0, index).reduce((sum, part) => sum + part.count, 0);
          const share = (count / total) * PERCENT;
          return (
            <circle
              key={key}
              cx={RING.center}
              cy={RING.center}
              r={RING.radius}
              fill="none"
              strokeWidth={RING.width}
              pathLength={PERCENT}
              strokeDasharray={`${Math.max(share - gap, gap)} ${PERCENT}`}
              strokeDashoffset={-(before / total) * PERCENT}
              className={className}
            />
          );
        })}
      </svg>
      <div className="absolute inset-0 grid place-content-center text-center">{children}</div>
    </div>
  );
}
