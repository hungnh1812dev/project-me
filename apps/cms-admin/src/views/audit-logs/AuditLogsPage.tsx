import { useMemo, useState } from 'react';
import { Button, Card, FormAlert, SortableSheet } from '@abyss/form-commons';
import { LoadError, PageHeader, TableSkeleton } from '@components/PageStates';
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
import {
  AuditLogFilters,
  isFiltered,
  readFilter,
  writeChangedFilter,
  writeFilter,
} from './AuditLogFilters';
import { columnsOf } from './AuditLogsTable';
import { PurgeAuditLogsDialog } from './PurgeAuditLogsDialog';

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
    setSearchParams(writeChangedFilter(filter, patch));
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
          <AuditLogFilters
            filter={filter}
            knownActions={knownActions}
            copy={copy}
            onChange={change}
          />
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
      <AuditLogDetail
        row={opened}
        copy={copy}
        onClose={() => setOpened(null)}
        onCloseAutoFocus={detailFocus.restoreFocus}
      />
    </div>
  );
}
