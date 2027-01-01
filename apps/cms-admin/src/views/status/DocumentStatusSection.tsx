import type { ReactNode } from 'react';
import { Button, Card, FormAlert } from '@abyss/form-commons';
import { useScreenText } from '@config/locales';
import { useCallerAccess } from '@features/access';
import type { DocumentStats } from '@features/content/api/Content.api';
import { useDocumentStats } from '@features/content/api/Content.queries';
import { formatHour } from '@lib/DateFormat.rules';

import { RingChart } from './ActivityCharts';

const HEADING_ID = 'document-status-heading';
const STATES = [
  { key: 'published', stroke: 'stroke-primary', swatch: 'bg-primary' },
  { key: 'modified', stroke: 'stroke-warning', swatch: 'bg-warning' },
  { key: 'draft', stroke: 'stroke-muted-foreground', swatch: 'bg-muted-foreground' },
] as const;
const percentFormat = new Intl.NumberFormat(undefined, {
  style: 'percent',
  maximumFractionDigits: 1,
});

/** CE-25: nothing at all for a caller without the grant of the home page charts. */
export function DocumentStatusSection() {
  const caller = useCallerAccess();
  return caller.isReady && caller.can('activity_stats', 'read') ? <DocumentStatus /> : null;
}

function DocumentStatus() {
  const { documents } = useScreenText('status').status;
  const { data, isError, isFetching, refetch } = useDocumentStats();

  return (
    <section aria-labelledby={HEADING_ID} className="flex flex-col gap-4">
      <div className="grid gap-1">
        <h2 id={HEADING_ID} className="m-0 text-base leading-6 font-medium text-foreground">
          {documents.title}
        </h2>
        {data === undefined || isError ? null : (
          <p className="m-0 text-xs text-muted-foreground">
            {documents.description(formatHour(data.countedAt))}
          </p>
        )}
      </div>
      {isError ? (
        <div className="grid justify-items-start gap-3">
          <FormAlert tone="error">{documents.error}</FormAlert>
          <Button
            type="button"
            variant="secondary"
            size="sm"
            loading={isFetching}
            onClick={() => void refetch()}
          >
            {documents.retry}
          </Button>
        </div>
      ) : (
        <Card>
          {data === undefined ? (
            <div aria-busy="true" aria-live="polite">
              <span className="sr-only">{documents.loading}</span>
              <span
                aria-hidden="true"
                className="block size-36 animate-pulse rounded-full bg-muted"
              />
            </div>
          ) : (
            <DocumentShares counts={data.counts} />
          )}
        </Card>
      )}
    </section>
  );
}

function DocumentShares({ counts }: { counts: DocumentStats['counts'] }): ReactNode {
  const { documents } = useScreenText('status').status;
  const total = STATES.reduce((sum, { key }) => sum + counts[key], 0);
  if (total === 0) return <p className="m-0 text-sm text-muted-foreground">{documents.empty}</p>;

  return (
    <div className="flex flex-wrap items-center gap-x-10 gap-y-5">
      <RingChart
        parts={STATES.map(({ key, stroke }) => ({ key, count: counts[key], className: stroke }))}
      >
        <span className="text-xl font-medium text-foreground tabular-nums">{total}</span>
        <span className="text-xs text-muted-foreground">{documents.unit(total)}</span>
      </RingChart>
      <ul aria-labelledby={HEADING_ID} className="m-0 grid min-w-60 flex-1 list-none gap-3 p-0">
        {STATES.map(({ key, swatch }) => (
          <li key={key} className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3">
            <span aria-hidden="true" className={`size-2.5 rounded-xs ${swatch}`} />
            <span className="grid">
              <span className="text-sm text-foreground">{documents.states[key]}</span>
              <span className="text-xs text-muted-foreground">{documents.hints[key]}</span>
            </span>
            <span className="text-sm font-medium text-foreground tabular-nums">
              {`${percentFormat.format(counts[key] / total)} (${counts[key]})`}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
