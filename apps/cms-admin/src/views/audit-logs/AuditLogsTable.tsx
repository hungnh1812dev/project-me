import { Button, type SheetColumn } from '@abyss/form-commons';
import { type ScreenText } from '@config/locales';
import { type AuditLogActor, type AuditLogRow } from '@features/audit-logs/AuditLogs.api';
import { formatDateTime } from '@lib/DateFormat.rules';

export type AuditLogsCopy = ScreenText<'auditLogs'>['auditLogs'];

export function actorTextOf(actor: AuditLogActor, copy: AuditLogsCopy): string {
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

/** Failure actions end in one of these; an older failure row may hold no reason. */
const FAILURE_ACTION_PATTERN = /_(failed|rejected)$/;

export function originTextOf(origin: string, copy: AuditLogsCopy): string {
  return copy.origins[origin] ?? origin;
}

export function methodTextOf(method: string, copy: AuditLogsCopy): string {
  return copy.methods[method] ?? method;
}

export function reasonTextOf(reason: string, copy: AuditLogsCopy): string {
  return copy.reasons[reason] ?? reason;
}

/** The failure reason, or Success; a failure row without a reason says Failed. */
export function resultTextOf(row: AuditLogRow, copy: AuditLogsCopy): string {
  if (row.failureReason !== null) return reasonTextOf(row.failureReason, copy);
  return FAILURE_ACTION_PATTERN.test(row.action) ? copy.result.failed : copy.result.success;
}

export function browserTextOf(browser: AuditLogRow['browser'], copy: AuditLogsCopy): string {
  return browser === null ? copy.noValue : copy.browser(browser.name, browser.os);
}

export function actionTextOf(action: string, copy: AuditLogsCopy): string {
  return copy.actions[action] ?? action;
}

export function columnsOf(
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
      renderCell: (row) => (
        <span className="block min-w-40 break-all">{valueOf(row.targetId)}</span>
      ),
    },
    {
      key: 'origin',
      header: copy.columns.origin,
      renderCell: (row) => (row.origin === null ? copy.noValue : originTextOf(row.origin, copy)),
    },
    {
      key: 'method',
      header: copy.columns.method,
      renderCell: (row) =>
        row.authMethod === null ? copy.noValue : methodTextOf(row.authMethod, copy),
    },
    {
      key: 'browser',
      header: copy.columns.browser,
      renderCell: (row) => browserTextOf(row.browser, copy),
    },
    {
      key: 'result',
      header: copy.columns.result,
      renderCell: (row) => resultTextOf(row, copy),
    },
    {
      key: 'ip',
      header: copy.columns.ip,
      renderCell: (row) => <span className="block min-w-28 break-all">{valueOf(row.ip)}</span>,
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
