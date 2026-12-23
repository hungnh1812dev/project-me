import {
  Button,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@abyss/form-commons';
import { APP_ROUTES } from '@config/App.routes';
import { useCallerAccess } from '@features/access';
import { type AuditLogRow } from '@features/audit-logs/AuditLogs.api';
import { REVIEWER_SETTINGS_SUBJECT } from '@features/reviewer/Reviewer.constants';
import { formatDateTime } from '@lib/DateFormat.rules';
import { Link } from 'react-router';

import { actionTextOf, actorTextOf, type AuditLogsCopy } from './AuditLogsTable';

const METADATA_INDENT = 2;

function reviewerSessionIdOf(row: AuditLogRow): string | null {
  const { metadata } = row;
  if (typeof metadata !== 'object' || metadata === null) return null;
  const id = (metadata as Record<string, unknown>).reviewerSessionId;
  return typeof id === 'string' && id !== '' ? id : null;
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
