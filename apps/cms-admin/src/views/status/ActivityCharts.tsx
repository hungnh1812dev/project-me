import { useId, useState, type PointerEvent, type ReactNode } from 'react';
import { Card } from '@abyss/form-commons';
import { formatUtcDay } from '@lib/DateFormat.rules';

const PERCENT = 100;
/** Share of a day's slot its column fills: few days stay slim, many days stay readable. */
const COLUMN_SHARE = { few: 0.4, many: 0.7 } as const;
const MANY_DAYS = 10;
/** Keeps a count of 1 visible next to a very high day. */
const MIN_BAR_PERCENT = 2;
const BAR_RADIUS = 2;

const percent = (value: number) => `${value}%`;

function barPercent(count: number, max: number): number {
  if (count === 0) return 0;
  return Math.max((count / max) * PERCENT, MIN_BAR_PERCENT);
}

function ChartCard({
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

/**
 * One count per day as columns. A see-through range input lies over the plot, so
 * hovering, touch, the arrow keys and a screen reader all pick a day the native
 * way; the picked day's value shows in the line above the plot.
 */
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
  const titleId = useId();
  const lastIndex = days.length - 1;
  const [pickedIndex, setPickedIndex] = useState<number | null>(null);
  const max = Math.max(...days.map(({ count }) => count), 1);
  const total = days.reduce((sum, { count }) => sum + count, 0);
  const textOf = ({ date, count }: DayCount) => `${formatUtcDay(date)}: ${valueText(count)}`;
  const picked = pickedIndex === null ? undefined : days[pickedIndex];

  const slot = PERCENT / days.length;
  const columnWidth = slot * (days.length > MANY_DAYS ? COLUMN_SHARE.many : COLUMN_SHARE.few);

  const pickUnderPointer = (event: PointerEvent<HTMLInputElement>) => {
    const { left, width } = event.currentTarget.getBoundingClientRect();
    if (width === 0) return;
    const index = Math.floor(((event.clientX - left) / width) * days.length);
    setPickedIndex(Math.min(Math.max(index, 0), lastIndex));
  };

  return (
    <ChartCard title={title} titleId={titleId}>
      <p className="m-0 text-xs text-muted-foreground tabular-nums">
        {picked === undefined ? totalText(total) : textOf(picked)}
      </p>
      <div className="relative rounded-item has-focus-visible:ring-2 has-focus-visible:ring-ring">
        <svg aria-hidden="true" className="block h-24 w-full border-b border-border">
          {days.map(({ date, count }, index) => {
            const height = barPercent(count, max);
            return (
              <g key={date}>
                {index === pickedIndex ? (
                  <rect
                    x={percent(index * slot)}
                    width={percent(slot)}
                    height="100%"
                    className="fill-muted"
                  />
                ) : null}
                <rect
                  x={percent(index * slot + (slot - columnWidth) / 2)}
                  y={percent(PERCENT - height)}
                  width={percent(columnWidth)}
                  height={percent(height)}
                  rx={BAR_RADIUS}
                  className="fill-primary"
                />
              </g>
            );
          })}
        </svg>
        <input
          type="range"
          min={0}
          max={lastIndex}
          value={pickedIndex ?? lastIndex}
          aria-labelledby={titleId}
          aria-valuetext={days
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
        {days
          .filter((_day, index) => index === 0 || index === lastIndex)
          .map(({ date }) => (
            <span key={date}>{formatUtcDay(date)}</span>
          ))}
      </div>
      <ul aria-labelledby={titleId} className="sr-only">
        {days.map((day) => (
          <li key={day.date}>{textOf(day)}</li>
        ))}
      </ul>
    </ChartCard>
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
