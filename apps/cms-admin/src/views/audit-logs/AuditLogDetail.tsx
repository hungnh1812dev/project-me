import { useState } from 'react';
import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  SortableSheet,
  type SheetColumn,
} from '@abyss/form-commons';
import { APP_ROUTES } from '@config/App.routes';
import { useCallerAccess } from '@features/access';
import { type AuditLogChange, type AuditLogRow } from '@features/audit-logs/AuditLogs.api';
import { REVIEWER_SETTINGS_SUBJECT } from '@features/reviewer/Reviewer.constants';
import { formatDateTime } from '@lib/DateFormat.rules';
import { Link } from 'react-router';

import {
  actionTextOf,
  actorTextOf,
  browserTextOf,
  methodTextOf,
  originTextOf,
  requestTextOf,
  resultTextOf,
  type AuditLogsCopy,
} from './AuditLogsTable';

const METADATA_INDENT = 2;

function reviewerSessionIdOf(row: AuditLogRow): string | null {
  const { metadata } = row;
  if (typeof metadata !== 'object' || metadata === null) return null;
  const id = (metadata as Record<string, unknown>).reviewerSessionId;
  return typeof id === 'string' && id !== '' ? id : null;
}

/** The API's marker for a value it does not store (SA-13); shown as the locale's hidden text. */
const REDACTED_MARKER = 'redacted';

/** One place maps a stored change value to text: hidden, empty, or the value as plain text. */
function changeValueTextOf(value: unknown, copy: AuditLogsCopy): string {
  if (value === REDACTED_MARKER) return copy.detail.hidden;
  if (value === null || value === undefined) return copy.noValue;
  return typeof value === 'string' ? value : JSON.stringify(value);
}

function CopyRequestId({ requestId, copy }: { requestId: string; copy: AuditLogsCopy }) {
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const copyId = async () => {
    try {
      await navigator.clipboard.writeText(requestId);
      setCopyState('copied');
    } catch {
      setCopyState('failed');
    }
  };
  return (
    <span className="flex flex-wrap items-center gap-2">
      <span className="font-mono">{requestId}</span>
      <Button type="button" variant="secondary" size="sm" onClick={() => void copyId()}>
        {copy.detail.copyRequestId}
      </Button>
      <output
        className={`text-xs ${copyState === 'failed' ? 'text-destructive-strong' : 'text-muted-foreground'}`}
      >
        {copyState === 'copied' ? copy.detail.copied : ''}
        {copyState === 'failed' ? copy.detail.copyFailed : ''}
      </output>
    </span>
  );
}

function ChangesTable({
  changes,
  copy,
}: {
  changes: readonly AuditLogChange[];
  copy: AuditLogsCopy;
}) {
  const labels = copy.detail;
  const columns: readonly SheetColumn<AuditLogChange>[] = [
    {
      key: 'field',
      header: labels.changeField,
      rowHeader: true,
      renderCell: (change) => <span className="break-all">{change.field}</span>,
    },
    {
      key: 'before',
      header: labels.changeBefore,
      renderCell: (change) => (
        <span className="break-all">{changeValueTextOf(change.before, copy)}</span>
      ),
    },
    {
      key: 'after',
      header: labels.changeAfter,
      renderCell: (change) => (
        <span className="break-all">{changeValueTextOf(change.after, copy)}</span>
      ),
    },
  ];
  return (
    <SortableSheet
      caption={labels.changes}
      columns={columns}
      rows={changes}
      getRowId={(change) => change.field}
      getRowLabel={(change) => change.field}
    />
  );
}

/** Everything stored on a row. Metadata is plain text: names and fixed values, never markup. */
export function AuditLogDetail({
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
          [labels.request, requestTextOf(row, copy) ?? copy.noValue],
          [labels.origin, row.origin === null ? copy.noValue : originTextOf(row.origin, copy)],
          [
            labels.method,
            row.authMethod === null ? copy.noValue : methodTextOf(row.authMethod, copy),
          ],
          [labels.result, resultTextOf(row, copy)],
          [labels.ipHash, row.ipHash ?? copy.noValue],
          [
            labels.userAgent,
            row.userAgent === null
              ? copy.noValue
              : `${row.userAgent} (${browserTextOf(row.browser, copy)})`,
          ],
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
          <dt className="text-muted-foreground">{labels.requestId}</dt>
          <dd className="m-0 break-all">
            {row?.requestId == null ? (
              copy.noValue
            ) : (
              <CopyRequestId requestId={row.requestId} copy={copy} />
            )}
          </dd>
        </dl>
        <div className="grid gap-1">
          <p className="m-0 text-sm font-medium">{labels.changes}</p>
          {row !== null && row.changes !== null && row.changes.length > 0 ? (
            <ChangesTable changes={row.changes} copy={copy} />
          ) : (
            <p className="m-0 text-sm text-muted-foreground">{labels.noChanges}</p>
          )}
        </div>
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
