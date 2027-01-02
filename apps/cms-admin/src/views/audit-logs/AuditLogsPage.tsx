import { useMemo, useState } from 'react';
import { Button, FormAlert, SortableSheet } from '@abyss/form-commons';
import {
  EmptyState,
  LoadError,
  PageHeader,
  TableCard,
  TableSkeleton,
} from '@components/PageStates';
import { Pagination } from '@components/Pagination';
import { useRestoreFocus } from '@components/useRestoreFocus';
import { useTablePaging } from '@components/useTablePaging';
import { useScreenText } from '@config/locales';
import { isForbidden, useCallerAccess } from '@features/access';
import { AUDIT_LOGS_PAGE_SIZE, type AuditLogRow } from '@features/audit-logs/AuditLogs.api';
import { useAuditLogs, type AuditLogFilter } from '@features/audit-logs/AuditLogs.queries';
import { formatDateTime } from '@lib/DateFormat.rules';
import { useSearchParams } from 'react-router';

import { AuditLogDetail } from './AuditLogDetail';
import { isFiltered, readFilter, writeChangedFilter, writeFilter } from './AuditLogFilter.rules';
import { AuditLogFilters } from './AuditLogFilters';
import { columnsOf } from './AuditLogsTable';
import { PurgeAuditLogsDialog } from './PurgeAuditLogsDialog';
import { SignInSummaryView } from './SignInSummaryView';

const VIEW_KEY = 'view';
const SIGN_INS_VIEW = 'sign-ins';

/** `/audit-logs` (owner): what happened, to whom and from where; filters and page live in the URL. */
export function AuditLogsPage() {
  const copy = useScreenText('auditLogs').auditLogs;
  const caller = useCallerAccess();
  const known = useMemo(
    () => ({
      actions: Object.keys(copy.actions),
      origins: Object.keys(copy.origins),
      methods: Object.keys(copy.methods),
    }),
    [copy],
  );
  const [searchParams, setSearchParams] = useSearchParams();
  const filter = useMemo(() => readFilter(searchParams, known), [searchParams, known]);
  const { pageSize, setPageSize, sizes } = useTablePaging(AUDIT_LOGS_PAGE_SIZE);
  const logs = useAuditLogs(filter, pageSize);
  const [opened, setOpened] = useState<AuditLogRow | null>(null);
  const [isPurging, setIsPurging] = useState(false);
  const { rememberOpener, restoreFocus } = useRestoreFocus();
  const detailFocus = useRestoreFocus();
  const oldestAt = logs.data?.meta.oldestAt ?? null;

  const isSignInsView = searchParams.get(VIEW_KEY) === SIGN_INS_VIEW;
  const withView = (params: URLSearchParams) => {
    if (isSignInsView) params.set(VIEW_KEY, SIGN_INS_VIEW);
    return params;
  };
  const change = (patch: Partial<AuditLogFilter>) =>
    setSearchParams(withView(writeChangedFilter(filter, patch)));
  const showView = (isSignIns: boolean) => {
    const params = new URLSearchParams(searchParams);
    if (isSignIns) params.set(VIEW_KEY, SIGN_INS_VIEW);
    else params.delete(VIEW_KEY);
    params.delete('page');
    setSearchParams(params);
  };
  const rows = logs.data?.data ?? [];

  const columns = columnsOf(copy, (row, opener) => {
    detailFocus.rememberOpener(opener);
    setOpened(row);
  });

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
          <fieldset className="m-0 flex gap-2 border-0 p-0">
            <legend className="sr-only">{copy.views.label}</legend>
            <Button
              type="button"
              size="sm"
              variant={isSignInsView ? 'secondary' : 'primary'}
              aria-pressed={!isSignInsView}
              onClick={() => showView(false)}
            >
              {copy.views.log}
            </Button>
            <Button
              type="button"
              size="sm"
              variant={isSignInsView ? 'primary' : 'secondary'}
              aria-pressed={isSignInsView}
              onClick={() => showView(true)}
            >
              {copy.views.signIns}
            </Button>
          </fieldset>
          {isSignInsView ? (
            <SignInSummaryView
              filter={filter}
              copy={copy}
              pageSize={pageSize}
              sizes={sizes}
              onChange={change}
              onPage={(page) => setSearchParams(withView(writeFilter({ ...filter, page })))}
              onPageSize={(size) => {
                setPageSize(size);
                change({});
              }}
            />
          ) : (
            <>
              <AuditLogFilters filter={filter} known={known} copy={copy} onChange={change} />
              {logs.isPending ? (
                <TableSkeleton label={copy.loading} columns={columns} />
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
                <EmptyState
                  title={isFiltered(filter) ? copy.emptyFiltered : copy.empty}
                  hint={isFiltered(filter) ? copy.emptyFilteredHint : copy.emptyHint}
                />
              ) : (
                <TableCard>
                  <SortableSheet
                    className="rounded-none border-0"
                    caption={copy.tableLabel}
                    columns={columns}
                    busy={logs.isPlaceholderData}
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
                </TableCard>
              )}
            </>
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
      <AuditLogDetail
        row={opened}
        copy={copy}
        onClose={() => setOpened(null)}
        onCloseAutoFocus={detailFocus.restoreFocus}
      />
    </div>
  );
}
