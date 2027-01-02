import { useState, type ReactNode } from 'react';
import { Button, Card, FormAlert } from '@abyss/form-commons';
import { APP_ROUTES } from '@config/App.routes';
import { useScreenText } from '@config/locales';
import { useCallerAccess } from '@features/access';
import {
  SIGN_IN_STATS_RANGES,
  type SignInCounts,
  type SignInStats,
  type SignInStatsRange,
} from '@features/audit-logs/AuditLogs.api';
import { useSignInStats } from '@features/audit-logs/AuditLogs.queries';
import { formatDateTime, formatHour, formatUtcDay } from '@lib/DateFormat.rules';
import { Link } from 'react-router';

import { ChartCard, ColumnsChart } from './ActivityCharts';

const HEADING_ID = 'sign-in-security-heading';
const SIGNALS_ID = 'sign-in-signals-heading';
const SIGN_INS_VIEW_PATH = `${APP_ROUTES.AUDIT_LOGS}?view=sign-ins`;
const GRID_CLASSES = 'grid grid-cols-1 gap-4 lg:grid-cols-3';
const WIDE_CLASSES = 'grid min-w-0 lg:col-span-2';
const PERCENT = 100;
/** From the bottom of a column up. */
const SERIES = [
  { key: 'succeeded', fill: 'fill-primary', swatch: 'bg-primary' },
  { key: 'blocked', fill: 'fill-muted-foreground', swatch: 'bg-muted-foreground' },
  { key: 'failed', fill: 'fill-destructive', swatch: 'bg-destructive' },
] as const;
const SIGNAL_KEYS = ['failedSources', 'unknownEmails', 'wrongCodes'] as const;

/** SA-23: shows the owner whether sign-in is under attack; nothing at all for anyone else. */
export function SignInSecuritySection() {
  const caller = useCallerAccess();
  return caller.isOwner ? <SignInSecurityOverview /> : null;
}

function SignInSecurityOverview() {
  const { signIns } = useScreenText('status').status;
  const [range, setRange] = useState<SignInStatsRange>(SIGN_IN_STATS_RANGES[0]);

  return (
    <section aria-labelledby={HEADING_ID} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="grid gap-1">
          <h2 id={HEADING_ID} className="m-0 text-base leading-6 font-medium text-foreground">
            {signIns.title}
          </h2>
          <p className="m-0 text-xs text-muted-foreground">{signIns.description}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Link
            to={SIGN_INS_VIEW_PATH}
            className="text-xs font-medium text-primary hover:underline"
          >
            {signIns.openSignIns}
          </Link>
          <fieldset className="m-0 flex gap-2 border-0 p-0">
            <legend className="sr-only">{signIns.rangeLabel}</legend>
            {SIGN_IN_STATS_RANGES.map((option) => (
              <Button
                key={option}
                type="button"
                size="sm"
                variant={option === range ? 'primary' : 'secondary'}
                aria-pressed={option === range}
                onClick={() => setRange(option)}
              >
                {signIns.ranges[option]}
              </Button>
            ))}
          </fieldset>
        </div>
      </div>
      <SignInSecurityBody range={range} />
    </section>
  );
}

function SignInSecurityBody({ range }: { range: SignInStatsRange }): ReactNode {
  const { signIns } = useScreenText('status').status;
  const { data, isError, isFetching, isPlaceholderData, refetch } = useSignInStats(range);

  // Old numbers could look calm during an attack, so an error hides them.
  if (isError) {
    return (
      <div className="grid justify-items-start gap-3">
        <FormAlert tone="error">{signIns.error}</FormAlert>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          loading={isFetching}
          onClick={() => void refetch()}
        >
          {signIns.retry}
        </Button>
      </div>
    );
  }
  if (data === undefined) {
    return (
      <div aria-busy="true" aria-live="polite" className={GRID_CLASSES}>
        <span className="sr-only">{signIns.loading}</span>
        <Card aria-hidden="true" className={WIDE_CLASSES}>
          <span className="block h-44 animate-pulse rounded-item bg-muted" />
        </Card>
        <Card aria-hidden="true">
          <span className="block h-44 animate-pulse rounded-item bg-muted" />
        </Card>
      </div>
    );
  }
  return (
    <div aria-busy={isPlaceholderData} className="grid gap-4">
      <SignInAlerts alerts={data.alerts} />
      {data.storedFrom === null ? null : (
        <p className="m-0 text-xs text-muted-foreground">
          {signIns.storedFrom(formatDateTime(data.storedFrom))}
        </p>
      )}
      <div className={GRID_CLASSES}>
        <div className={WIDE_CLASSES}>
          {/* A new range starts with no column chosen. */}
          <SignInChart key={data.range} stats={data} />
        </div>
        <ChartCard title={signIns.signals.title} titleId={SIGNALS_ID}>
          <dl className="m-0 grid gap-3">
            {SIGNAL_KEYS.map((key) => (
              <div key={key} className="flex items-baseline justify-between gap-3">
                <dt className="text-xs text-muted-foreground">{signIns.signals[key]}</dt>
                <dd className="m-0 text-sm font-medium text-foreground tabular-nums">
                  {data.signals[key]}
                </dd>
              </div>
            ))}
          </dl>
        </ChartCard>
      </div>
    </div>
  );
}

function SignInAlerts({ alerts }: { alerts: SignInStats['alerts'] }) {
  const { signIns } = useScreenText('status').status;
  if (alerts.length === 0) {
    return <p className="m-0 text-sm text-muted-foreground">{signIns.quiet}</p>;
  }
  return (
    <FormAlert tone="error">
      <strong className="font-medium">{signIns.alertTitle}</strong>
      {alerts.map((alert) => (
        <span key={alert} className="block">
          {signIns.alerts[alert]}
        </span>
      ))}
    </FormAlert>
  );
}

function SignInChart({ stats: { bucket, buckets, totals } }: { stats: SignInStats }) {
  const { chart } = useScreenText('status').status.signIns;
  const checked = totals.succeeded + totals.failed;
  const labelOf = bucket === 'hour' ? formatHour : formatUtcDay;
  const partsOf = (counts: SignInCounts) =>
    SERIES.map(({ key, fill }) => ({ key, count: counts[key], className: fill }));

  return (
    <ColumnsChart
      title={chart.title}
      summary={
        checked === 0
          ? chart.none
          : chart.summary(totals.failed, checked, Math.round((totals.failed / checked) * PERCENT))
      }
      columns={buckets.map(({ start, ...counts }) => ({
        key: start,
        label: labelOf(start),
        valueText: chart.value(counts.succeeded, counts.failed, counts.blocked),
        parts: partsOf(counts),
      }))}
    >
      <dl className="m-0 flex flex-wrap gap-x-5 gap-y-1 text-xs">
        {SERIES.map(({ key, swatch }) => (
          <div key={key} className="flex items-center gap-1.5">
            <span aria-hidden="true" className={`size-2.5 rounded-xs ${swatch}`} />
            <dt className="text-muted-foreground">{chart.series[key]}</dt>
            <dd className="m-0 font-medium text-foreground tabular-nums">{totals[key]}</dd>
          </div>
        ))}
      </dl>
      <p className="m-0 text-xs text-muted-foreground">
        {bucket === 'hour' ? chart.hourNote : chart.dayNote} {chart.blockedHint}
      </p>
    </ColumnsChart>
  );
}
