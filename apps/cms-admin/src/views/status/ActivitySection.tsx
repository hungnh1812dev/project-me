import { useState, type ReactNode } from 'react';
import { Button, Card, FormAlert } from '@abyss/form-commons';
import { APP_ROUTES } from '@config/App.routes';
import { useScreenText } from '@config/locales';
import { useCallerAccess } from '@features/access';
import { ACTIVITY_STATS_DAYS, type ActivityStatsDays } from '@features/audit-logs/AuditLogs.api';
import { useActivityStats, useCanReadActivityStats } from '@features/audit-logs/AuditLogs.queries';
import { formatUtcDay } from '@lib/DateFormat.rules';
import { Link } from 'react-router';

import { DailyColumnsChart, GroupBarsChart } from './ActivityCharts';

const HEADING_ID = 'activity-heading';
const CHART_GRID_CLASSES = 'grid grid-cols-1 gap-4 lg:grid-cols-3';
const CHART_KEYS = ['visits', 'reads', 'groups'] as const;

/** SA-21: nothing at all for a caller without `activity_stats: read`. */
export function ActivitySection() {
  const canRead = useCanReadActivityStats();
  return canRead ? <ActivityOverview /> : null;
}

function ActivityOverview() {
  const { activity } = useScreenText('status').status;
  const caller = useCallerAccess();
  const [days, setDays] = useState<ActivityStatsDays>(ACTIVITY_STATS_DAYS[0]);

  return (
    <section aria-labelledby={HEADING_ID} className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="grid gap-1">
          <h2 id={HEADING_ID} className="m-0 text-base leading-6 font-medium text-foreground">
            {activity.title}
          </h2>
          <p className="m-0 text-xs text-muted-foreground">{activity.description}</p>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          {caller.isOwner ? (
            <Link
              to={APP_ROUTES.AUDIT_LOGS}
              className="text-xs font-medium text-primary hover:underline"
            >
              {activity.openAuditLog}
            </Link>
          ) : null}
          <fieldset className="m-0 flex gap-2 border-0 p-0">
            <legend className="sr-only">{activity.rangeLabel}</legend>
            {ACTIVITY_STATS_DAYS.map((option) => (
              <Button
                key={option}
                type="button"
                size="sm"
                variant={option === days ? 'primary' : 'secondary'}
                aria-pressed={option === days}
                onClick={() => setDays(option)}
              >
                {activity.range(option)}
              </Button>
            ))}
          </fieldset>
        </div>
      </div>
      <ActivityBody days={days} />
    </section>
  );
}

function ActivityBody({ days }: { days: ActivityStatsDays }): ReactNode {
  const { activity } = useScreenText('status').status;
  const { data, isError, isFetching, isPlaceholderData, refetch } = useActivityStats(days);

  // An error hides earlier numbers too: the caller may have lost the right to see them.
  if (isError) {
    return (
      <div className="grid justify-items-start gap-3">
        <FormAlert tone="error">{activity.error}</FormAlert>
        <Button
          type="button"
          variant="secondary"
          size="sm"
          loading={isFetching}
          onClick={() => void refetch()}
        >
          {activity.retry}
        </Button>
      </div>
    );
  }
  if (data === undefined) {
    return (
      <div aria-busy="true" aria-live="polite" className={CHART_GRID_CLASSES}>
        <span className="sr-only">{activity.loading}</span>
        {CHART_KEYS.map((key) => (
          <Card key={key} aria-hidden="true" className="grid content-start gap-3">
            <span className="block h-4 w-32 animate-pulse rounded-item bg-muted" />
            <span className="block h-32 animate-pulse rounded-item bg-muted" />
          </Card>
        ))}
      </div>
    );
  }
  if (data.dataFrom === null) {
    return <p className="m-0 text-sm text-muted-foreground">{activity.empty}</p>;
  }

  const { charts } = activity;
  return (
    <div aria-busy={isPlaceholderData} className="grid gap-3">
      {data.dataFrom > data.from ? (
        <p className="m-0 text-xs text-muted-foreground">
          {activity.dataFrom(formatUtcDay(data.dataFrom))}
        </p>
      ) : null}
      <div className={CHART_GRID_CLASSES}>
        <DailyColumnsChart
          // A new range starts with no day chosen.
          key={`visits-${data.days}`}
          title={charts.visits.title}
          valueText={charts.visits.value}
          totalText={charts.visits.total}
          days={data.daily.map(({ date, reviewerVisits }) => ({ date, count: reviewerVisits }))}
        />
        <DailyColumnsChart
          key={`reads-${data.days}`}
          title={charts.reads.title}
          valueText={charts.reads.value}
          totalText={charts.reads.total}
          days={data.daily.map(({ date, reviewerReads }) => ({ date, count: reviewerReads }))}
        />
        <GroupBarsChart
          title={charts.groups.title}
          groups={data.groups.map(({ group, count }) => ({
            key: group,
            label: charts.groups.labels[group],
            count,
          }))}
        />
      </div>
    </div>
  );
}
