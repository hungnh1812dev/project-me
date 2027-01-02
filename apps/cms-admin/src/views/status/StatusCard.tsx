import type { ReactNode } from 'react';
import { Button, Card, FormAlert } from '@abyss/form-commons';
import { Chip, type ChipTone } from '@components/Chip';
import { useScreenText } from '@config/locales';
import { healthUrl } from '@features/status/Health.api';
import { formatTime } from '@lib/DateFormat.rules';
import { Activity, Clock, Link2, RefreshCw, Server, type LucideIcon } from 'lucide-react';

import { useLiveHealth, type LiveHealthState } from './useLiveHealth';

const STATE_TONE: Record<LiveHealthState, ChipTone> = {
  checking: 'neutral',
  ok: 'success',
  error: 'error',
};

/** One figure of the card: its icon square, then a label over its value, on a neutral tile (ADM-18). */
function StatTile({
  icon: Icon,
  label,
  children,
}: {
  icon: LucideIcon;
  label: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="grid min-w-0 grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-1 rounded-surface bg-muted p-4">
      <span className="row-span-2 flex size-10 items-center justify-center rounded-control bg-card text-primary shadow-card">
        <Icon aria-hidden="true" className="size-5" />
      </span>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="m-0 flex min-w-0 items-center gap-2 text-sm font-medium text-foreground">
        {children}
      </dd>
    </div>
  );
}

export function StatusCard() {
  const { status } = useScreenText('status');
  const { state, isFetching, lastCheckedAt, refetch } = useLiveHealth();

  return (
    <Card asChild>
      <section aria-labelledby="api-status-title" className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-control bg-muted text-primary">
              <Server aria-hidden="true" className="size-5" />
            </span>
            <div className="min-w-0">
              <h2 id="api-status-title" className="m-0 text-sm font-medium text-foreground">
                {status.cardTitle}
              </h2>
              <p className="m-0 text-xs text-muted-foreground">{status.cardDescription}</p>
            </div>
          </div>
          <output>
            <Chip tone={STATE_TONE[state]}>{status.state[state]}</Chip>
          </output>
        </div>

        <dl className="m-0 grid grid-cols-1 gap-4 sm:grid-cols-2">
          <StatTile icon={Link2} label={status.endpointLabel}>
            <span className="text-muted-foreground">GET</span>
            <span className="truncate" title={healthUrl}>
              {healthUrl}
            </span>
          </StatTile>
          <StatTile icon={Clock} label={status.lastCheckedLabel}>
            {lastCheckedAt ? (
              <time dateTime={lastCheckedAt.toISOString()} className="tabular-nums">
                {formatTime(lastCheckedAt)}
              </time>
            ) : (
              status.notCheckedYet
            )}
          </StatTile>
        </dl>

        {state === 'error' ? <FormAlert tone="error">{status.errorHint}</FormAlert> : null}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <Activity aria-hidden="true" className="size-3.5" />
            Live Health Monitoring
          </span>
          <Button variant="secondary" size="sm" loading={isFetching} onClick={() => void refetch()}>
            <RefreshCw aria-hidden="true" />
            {status.checkAgain}
          </Button>
        </div>
      </section>
    </Card>
  );
}
