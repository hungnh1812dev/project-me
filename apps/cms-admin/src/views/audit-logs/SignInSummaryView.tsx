import { DateTimePicker, FormAlert, SortableSheet, type SheetColumn } from '@abyss/form-commons';
import { EmptyState, LoadError, TableCard, TableSkeleton } from '@components/PageStates';
import { Pagination } from '@components/Pagination';
import { APP_ROUTES } from '@config/App.routes';
import { isForbidden } from '@features/access';
import type { SignInSummaryEntry } from '@features/audit-logs/AuditLogs.api';
import {
  EMPTY_AUDIT_LOG_FILTER,
  useSignInSummary,
  type AuditLogFilter,
} from '@features/audit-logs/AuditLogs.queries';
import { formatDateTime } from '@lib/DateFormat.rules';
import { FormProvider, useForm } from 'react-hook-form';
import { Link } from 'react-router';

import { writeFilter } from './AuditLogFilter.rules';
import {
  actorTextOf,
  methodTextOf,
  originTextOf,
  reasonTextOf,
  type AuditLogsCopy,
} from './AuditLogsTable';

/** The log of one account in the summary's range; the failure count adds Failures only (SA-12, SA-14). */
function logLinkOf(
  entry: SignInSummaryEntry,
  range: Pick<AuditLogFilter, 'from' | 'to'>,
  isFailuresOnly: boolean,
) {
  if (entry.accountId === null) return null;
  const search = writeFilter({
    ...EMPTY_AUDIT_LOG_FILTER,
    ...range,
    accountId: entry.accountId,
    failuresOnly: isFailuresOnly,
  }).toString();
  return { pathname: APP_ROUTES.AUDIT_LOGS, search: `?${search}` };
}

function actorLabelOf(entry: SignInSummaryEntry, copy: AuditLogsCopy): string {
  const text = actorTextOf(entry.actor, copy);
  return entry.actor.type === 'unknown_email' && entry.actor.emailHashPrefix !== undefined
    ? copy.signIns.unknownEmail(text, entry.actor.emailHashPrefix)
    : text;
}

function columnsOf(
  copy: AuditLogsCopy,
  range: Pick<AuditLogFilter, 'from' | 'to'>,
): readonly SheetColumn<SignInSummaryEntry>[] {
  const labels = copy.signIns.columns;
  const timeOf = (value: string | null) =>
    value === null ? (
      copy.noValue
    ) : (
      <time dateTime={value} className="whitespace-nowrap tabular-nums">
        {formatDateTime(value)}
      </time>
    );
  return [
    {
      key: 'actor',
      header: labels.actor,
      rowHeader: true,
      renderCell: (entry) => {
        const to = logLinkOf(entry, range, false);
        const label = actorLabelOf(entry, copy);
        return to === null ? (
          label
        ) : (
          <Link
            to={to}
            className="text-primary underline-offset-2 hover:underline"
            aria-label={copy.signIns.openLog(label)}
          >
            {label}
          </Link>
        );
      },
    },
    {
      key: 'successes',
      header: labels.successes,
      renderCell: (entry) => <span className="tabular-nums">{entry.successCount}</span>,
    },
    {
      key: 'failures',
      header: labels.failures,
      renderCell: (entry) => {
        const to = entry.failureCount === 0 ? null : logLinkOf(entry, range, true);
        const count = <span className="tabular-nums">{entry.failureCount}</span>;
        return to === null ? (
          count
        ) : (
          <Link
            to={to}
            className="text-primary underline-offset-2 hover:underline"
            aria-label={copy.signIns.openFailures(actorLabelOf(entry, copy))}
          >
            {count}
          </Link>
        );
      },
    },
    {
      key: 'reasons',
      header: labels.reasons,
      renderCell: (entry) => {
        const reasons = Object.entries(entry.failuresByReason);
        return reasons.length === 0
          ? copy.noValue
          : reasons.map(([reason, count]) => `${reasonTextOf(reason, copy)}: ${count}`).join(', ');
      },
    },
    {
      key: 'methods',
      header: labels.methods,
      renderCell: (entry) =>
        entry.methods.length === 0
          ? copy.noValue
          : entry.methods.map((method) => methodTextOf(method, copy)).join(', '),
    },
    {
      key: 'lastSucceededAt',
      header: labels.lastSuccess,
      renderCell: (entry) => timeOf(entry.lastSucceededAt),
    },
    {
      key: 'lastFailedAt',
      header: labels.lastFailure,
      renderCell: (entry) => timeOf(entry.lastFailedAt),
    },
    {
      key: 'lastOrigin',
      header: labels.lastOrigin,
      renderCell: (entry) =>
        entry.lastOrigin === null ? copy.noValue : originTextOf(entry.lastOrigin, copy),
    },
  ];
}

function RangeFilter({
  filter,
  copy,
  onChange,
}: {
  filter: AuditLogFilter;
  copy: AuditLogsCopy;
  onChange: (patch: Partial<AuditLogFilter>) => void;
}) {
  const form = useForm({ values: { from: filter.from, to: filter.to } });
  return (
    <search aria-label={copy.signIns.rangeLabel} className="flex flex-wrap items-end gap-3">
      <FormProvider {...form}>
        <DateTimePicker
          name="from"
          label={copy.filters.from}
          max={filter.to === '' ? undefined : filter.to}
          onChange={(event) => onChange({ from: event.target.value })}
        />
        <DateTimePicker
          name="to"
          label={copy.filters.to}
          min={filter.from === '' ? undefined : filter.from}
          onChange={(event) => onChange({ to: event.target.value })}
        />
      </FormProvider>
    </search>
  );
}

/** The "Sign-ins" view of the audit page (SA-14): successes and failures per identity in the page's time range. */
export function SignInSummaryView({
  filter,
  copy,
  pageSize,
  sizes,
  onChange,
  onPage,
  onPageSize,
}: {
  filter: AuditLogFilter;
  copy: AuditLogsCopy;
  pageSize: number;
  sizes: readonly number[];
  onChange: (patch: Partial<AuditLogFilter>) => void;
  onPage: (page: number) => void;
  onPageSize: (pageSize: number) => void;
}) {
  const summary = useSignInSummary(filter, pageSize);
  const columns = columnsOf(copy, filter);
  const entries = summary.data?.data ?? [];
  const isRangeSet = filter.from !== '' || filter.to !== '';

  return (
    <>
      <RangeFilter filter={filter} copy={copy} onChange={onChange} />
      <p className="text-sm text-muted-foreground">{copy.signIns.hint}</p>
      {summary.isPending ? (
        <TableSkeleton label={copy.signIns.loading} columns={columns} />
      ) : summary.isError ? (
        isForbidden(summary.error) ? (
          <FormAlert tone="info">{copy.forbidden}</FormAlert>
        ) : (
          <LoadError
            message={copy.signIns.loadFailed}
            isRetrying={summary.isFetching}
            onRetry={() => void summary.refetch()}
          />
        )
      ) : entries.length === 0 ? (
        <EmptyState
          title={isRangeSet ? copy.signIns.emptyRange : copy.signIns.empty}
          hint={isRangeSet ? copy.signIns.emptyRangeHint : copy.signIns.emptyHint}
        />
      ) : (
        <TableCard>
          <SortableSheet
            className="rounded-none border-0"
            caption={copy.signIns.tableLabel}
            columns={columns}
            busy={summary.isPlaceholderData}
            rows={entries}
            getRowId={(entry) => entry.accountId ?? actorLabelOf(entry, copy)}
            getRowLabel={(entry) => actorLabelOf(entry, copy)}
          />
          <Pagination
            meta={summary.data.meta}
            count={entries.length}
            onPage={onPage}
            copy={copy.signIns.pagination}
            sizes={sizes}
            onPageSize={onPageSize}
          />
        </TableCard>
      )}
    </>
  );
}
