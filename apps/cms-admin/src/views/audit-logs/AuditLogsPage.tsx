import { useId, useMemo, useState } from 'react';
import {
  Button,
  Card,
  DateTimePicker,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FormAlert,
  Label,
  NativeSelect,
  SortableSheet,
  Switch,
  type SheetColumn,
} from '@abyss/form-commons';
import { LoadError, PageHeader, TableSkeleton } from '@components/PageStates';
import { Pagination } from '@components/Pagination';
import { useRestoreFocus } from '@components/useRestoreFocus';
import { useTablePaging } from '@components/useTablePaging';
import { APP_ROUTES } from '@config/App.routes';
import { useScreenText, type ScreenText } from '@config/locales';
import { isForbidden, useCallerAccess } from '@features/access';
import {
  AUDIT_LOGS_PAGE_SIZE,
  type AuditLogActor,
  type AuditLogRow,
} from '@features/audit-logs/AuditLogs.api';
import { useAuditLogs, type AuditLogFilter } from '@features/audit-logs/AuditLogs.queries';
import { REVIEWER_SETTINGS_SUBJECT } from '@features/reviewer/Reviewer.constants';
import { formatDateTime } from '@lib/DateFormat.rules';
import { FormProvider, useForm } from 'react-hook-form';
import { Link, useSearchParams } from 'react-router';

import { PurgeAuditLogsDialog } from './PurgeAuditLogsDialog';

type AuditLogsCopy = ScreenText<'auditLogs'>['auditLogs'];

const FIRST_PAGE = 1;
const QUERY_KEYS = {
  page: 'page',
  from: 'from',
  to: 'to',
  action: 'action',
  reviewerOnly: 'reviewer',
} as const;
const REVIEWER_ONLY_ON = '1';
const METADATA_INDENT = 2;

function readFilter(params: URLSearchParams, knownActions: readonly string[]): AuditLogFilter {
  const page = Number(params.get(QUERY_KEYS.page));
  const action = params.get(QUERY_KEYS.action) ?? '';
  return {
    page: Number.isInteger(page) && page >= FIRST_PAGE ? page : FIRST_PAGE,
    from: params.get(QUERY_KEYS.from) ?? '',
    to: params.get(QUERY_KEYS.to) ?? '',
    action: knownActions.includes(action) ? action : '',
    reviewerOnly: params.get(QUERY_KEYS.reviewerOnly) === REVIEWER_ONLY_ON,
  };
}

/** Writes only the values that differ from their defaults, so a reload keeps the filters. */
function writeFilter(filter: AuditLogFilter): URLSearchParams {
  const params = new URLSearchParams();
  if (filter.page !== FIRST_PAGE) params.set(QUERY_KEYS.page, String(filter.page));
  if (filter.from !== '') params.set(QUERY_KEYS.from, filter.from);
  if (filter.to !== '') params.set(QUERY_KEYS.to, filter.to);
  if (filter.action !== '') params.set(QUERY_KEYS.action, filter.action);
  if (filter.reviewerOnly) params.set(QUERY_KEYS.reviewerOnly, REVIEWER_ONLY_ON);
  return params;
}

function isFiltered(filter: AuditLogFilter): boolean {
  return filter.from !== '' || filter.to !== '' || filter.action !== '' || filter.reviewerOnly;
}

function actorTextOf(actor: AuditLogActor, copy: AuditLogsCopy): string {
  switch (actor.type) {
    case 'account':
      return copy.actor.account(actor.displayName, actor.roleName);
    case 'deleted_account':
      return copy.actor.deletedAccount;
    case 'unknown_email':
      return copy.actor.unknownEmail;
    case 'anonymous':
      return copy.actor.anonymous;
    case 'api_token':
      return actor.name === null ? copy.actor.deletedToken : copy.actor.apiToken(actor.name);
    case 'system':
      return copy.actor.system;
    default:
      return copy.actor.unknownType((actor as { type: string }).type);
  }
}

function actionTextOf(action: string, copy: AuditLogsCopy): string {
  return copy.actions[action] ?? action;
}

function reviewerSessionIdOf(row: AuditLogRow): string | null {
  const { metadata } = row;
  if (typeof metadata !== 'object' || metadata === null) return null;
  const id = (metadata as Record<string, unknown>).reviewerSessionId;
  return typeof id === 'string' && id !== '' ? id : null;
}

/** `/audit-logs` (owner): what happened, to whom and from where; filters and page live in the URL. */
export function AuditLogsPage() {
  const copy = useScreenText('auditLogs').auditLogs;
  const caller = useCallerAccess();
  const knownActions = useMemo(() => Object.keys(copy.actions), [copy]);
  const [searchParams, setSearchParams] = useSearchParams();
  const filter = useMemo(
    () => readFilter(searchParams, knownActions),
    [searchParams, knownActions],
  );
  const { pageSize, setPageSize, sizes } = useTablePaging(AUDIT_LOGS_PAGE_SIZE);
  const logs = useAuditLogs(filter, pageSize);
  const [opened, setOpened] = useState<AuditLogRow | null>(null);
  const [isPurging, setIsPurging] = useState(false);
  const { rememberOpener, restoreFocus } = useRestoreFocus();
  const detailFocus = useRestoreFocus();
  const oldestAt = logs.data?.meta.oldestAt ?? null;

  const change = (patch: Partial<AuditLogFilter>) =>
    setSearchParams(writeFilter({ ...filter, page: FIRST_PAGE, ...patch }));
  const rows = logs.data?.data ?? [];

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <PageHeader
        title={copy.title}
        description={copy.description}
        action={
          caller.isOwner ? (
            <Button
              type="button"
              variant="destructive"
              disabled={oldestAt === null}
              onClick={(event) => {
                rememberOpener(event.currentTarget);
                setIsPurging(true);
              }}
            >
              {copy.purge.button}
            </Button>
          ) : undefined
        }
      />
      {caller.isOwner ? (
        <>
          <Filters filter={filter} knownActions={knownActions} copy={copy} onChange={change} />
          {logs.isPending ? (
            <TableSkeleton label={copy.loading} />
          ) : logs.isError ? (
            isForbidden(logs.error) ? (
              <FormAlert tone="info">{copy.forbidden}</FormAlert>
            ) : (
              <LoadError
                message={copy.loadFailed}
                isRetrying={logs.isFetching}
                onRetry={() => void logs.refetch()}
              />
            )
          ) : rows.length === 0 ? (
            <div className="grid justify-items-start gap-1">
              <p className="m-0 font-medium">
                {isFiltered(filter) ? copy.emptyFiltered : copy.empty}
              </p>
              <p className="m-0 text-sm text-muted-foreground">
                {isFiltered(filter) ? copy.emptyFilteredHint : copy.emptyHint}
              </p>
            </div>
          ) : (
            <Card padding="flush" className="relative overflow-x-auto">
              <SortableSheet
                className="rounded-none border-0"
                caption={copy.tableLabel}
                columns={columnsOf(copy, (row, opener) => {
                  detailFocus.rememberOpener(opener);
                  setOpened(row);
                })}
                rows={rows}
                getRowId={(row) => row.id}
                getRowLabel={(row) => formatDateTime(row.createdAt)}
              />
              <Pagination
                meta={logs.data.meta}
                count={rows.length}
                onPage={(page) => setSearchParams(writeFilter({ ...filter, page }))}
                copy={copy.pagination}
                sizes={sizes}
                onPageSize={(size) => {
                  setPageSize(size);
                  change({});
                }}
              />
            </Card>
          )}
        </>
      ) : (
        <FormAlert tone="info">{copy.forbidden}</FormAlert>
      )}
      {isPurging && oldestAt !== null ? (
        <PurgeAuditLogsDialog
          oldestAt={oldestAt}
          onClose={() => setIsPurging(false)}
          onCloseAutoFocus={restoreFocus}
        />
      ) : null}
      <RowDetail
        row={opened}
        copy={copy}
        onClose={() => setOpened(null)}
        onCloseAutoFocus={detailFocus.restoreFocus}
      />
    </div>
  );
}

function Filters({
  filter,
  knownActions,
  copy,
  onChange,
}: {
  filter: AuditLogFilter;
  knownActions: readonly string[];
  copy: AuditLogsCopy;
  onChange: (patch: Partial<AuditLogFilter>) => void;
}) {
  const labels = copy.filters;
  const switchId = useId();
  const form = useForm({ values: { from: filter.from, to: filter.to } });

  return (
    <search aria-label={labels.label} className="flex flex-wrap items-end gap-3">
      <FormProvider {...form}>
        <DateTimePicker
          name="from"
          label={labels.from}
          max={filter.to === '' ? undefined : filter.to}
          onChange={(event) => onChange({ from: event.target.value })}
        />
        <DateTimePicker
          name="to"
          label={labels.to}
          min={filter.from === '' ? undefined : filter.from}
          onChange={(event) => onChange({ to: event.target.value })}
        />
      </FormProvider>
      <label className="grid min-w-48 gap-1 text-sm font-medium">
        {labels.action}
        <NativeSelect
          name="action"
          value={filter.action}
          onChange={(event) => onChange({ action: event.target.value })}
        >
          <option value="">{labels.anyAction}</option>
          {knownActions.map((action) => (
            <option key={action} value={action}>
              {actionTextOf(action, copy)}
            </option>
          ))}
        </NativeSelect>
      </label>
      <div className="flex items-center gap-2 pb-2">
        <Switch
          id={switchId}
          checked={filter.reviewerOnly}
          onCheckedChange={(next) => onChange({ reviewerOnly: next })}
        />
        <Label htmlFor={switchId}>{labels.reviewerOnly}</Label>
      </div>
      {isFiltered(filter) ? (
        <Button
          type="button"
          variant="ghost"
          onClick={() => onChange({ from: '', to: '', action: '', reviewerOnly: false })}
        >
          {labels.clear}
        </Button>
      ) : null}
    </search>
  );
}

function columnsOf(
  copy: AuditLogsCopy,
  onOpen: (row: AuditLogRow, opener: HTMLElement) => void,
): readonly SheetColumn<AuditLogRow>[] {
  const valueOf = (value: string | null) => value ?? copy.noValue;
  return [
    {
      key: 'time',
      header: copy.columns.time,
      rowHeader: true,
      renderCell: (row) => (
        <time dateTime={row.createdAt} className="whitespace-nowrap tabular-nums">
          {formatDateTime(row.createdAt)}
        </time>
      ),
    },
    {
      key: 'action',
      header: copy.columns.action,
      renderCell: (row) => actionTextOf(row.action, copy),
    },
    {
      key: 'actor',
      header: copy.columns.actor,
      renderCell: (row) => actorTextOf(row.actor, copy),
    },
    {
      key: 'subject',
      header: copy.columns.subject,
      renderCell: (row) => <span className="break-words">{valueOf(row.subject)}</span>,
    },
    {
      key: 'target',
      header: copy.columns.target,
      renderCell: (row) => <span className="break-all">{valueOf(row.targetId)}</span>,
    },
    {
      key: 'ip',
      header: copy.columns.ip,
      renderCell: (row) => <span className="break-all tabular-nums">{valueOf(row.ip)}</span>,
    },
    {
      key: 'details',
      header: copy.columns.details,
      renderCell: (row) => (
        <Button
          type="button"
          variant="ghost"
          size="sm"
          aria-label={copy.detail.openLabel(formatDateTime(row.createdAt))}
          onClick={(event) => onOpen(row, event.currentTarget)}
        >
          {copy.detail.open}
        </Button>
      ),
    },
  ];
}

/** Everything stored on a row. Metadata is plain text: names and fixed values, never markup. */
function RowDetail({
  row,
  copy,
  onClose,
  onCloseAutoFocus,
}: {
  row: AuditLogRow | null;
  copy: AuditLogsCopy;
  onClose: () => void;
  onCloseAutoFocus: (event: Event) => void;
}) {
  const caller = useCallerAccess();
  const labels = copy.detail;
  const reviewerSessionId = row === null ? null : reviewerSessionIdOf(row);
  const canOpenReviewerLog = caller.can(REVIEWER_SETTINGS_SUBJECT, 'read');
  const fields: readonly [string, string][] =
    row === null
      ? []
      : [
          [labels.time, formatDateTime(row.createdAt)],
          [labels.action, actionTextOf(row.action, copy)],
          [labels.actor, actorTextOf(row.actor, copy)],
          [labels.subject, row.subject ?? copy.noValue],
          [labels.target, row.targetId ?? copy.noValue],
          [labels.ip, row.ip ?? copy.noValue],
        ];
  const hasMetadata = row !== null && row.metadata !== null && row.metadata !== undefined;

  return (
    <Dialog open={row !== null} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent onCloseAutoFocus={onCloseAutoFocus}>
        <DialogHeader>
          <DialogTitle>{labels.title}</DialogTitle>
          <DialogDescription>{row === null ? '' : row.action}</DialogDescription>
        </DialogHeader>
        <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-2 text-sm">
          {fields.map(([term, value]) => (
            <div key={term} className="contents">
              <dt className="text-muted-foreground">{term}</dt>
              <dd className="m-0 break-all">{value}</dd>
            </div>
          ))}
        </dl>
        <div className="grid gap-1">
          <p className="m-0 text-sm font-medium">{labels.metadata}</p>
          {hasMetadata ? (
            <pre className="m-0 max-h-64 overflow-auto rounded-control border border-border bg-muted p-3 text-xs break-all whitespace-pre-wrap">
              {JSON.stringify(row.metadata, null, METADATA_INDENT)}
            </pre>
          ) : (
            <p className="m-0 text-sm text-muted-foreground">{labels.noMetadata}</p>
          )}
        </div>
        {reviewerSessionId !== null && canOpenReviewerLog ? (
          <Link
            className="w-fit text-sm font-medium text-primary underline-offset-4 hover:underline"
            to={`${APP_ROUTES.REVIEWER_SESSIONS}#session-${encodeURIComponent(reviewerSessionId)}`}
          >
            {labels.openReviewerSession}
          </Link>
        ) : null}
        <DialogFooter>
          <DialogClose asChild>
            <Button type="button">{labels.close}</Button>
          </DialogClose>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
