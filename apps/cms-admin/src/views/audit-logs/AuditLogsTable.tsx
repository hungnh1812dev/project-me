import { Button, type SheetColumn } from '@abyss/form-commons';
import { type ScreenText } from '@config/locales';
import { type AuditLogActor, type AuditLogRow } from '@features/audit-logs/AuditLogs.api';
import { formatDateTime } from '@lib/DateFormat.rules';

export type AuditLogsCopy = ScreenText<'auditLogs'>['auditLogs'];

const SESSION_ID_PREFIX_LENGTH = 8;

export function actorTextOf(actor: AuditLogActor, copy: AuditLogsCopy): string {
  switch (actor.type) {
    case 'account':
      return copy.actor.account(actor.displayName, actor.roleName);
    case 'reviewer_session':
      return copy.actor.reviewer(actor.sessionId.slice(0, SESSION_ID_PREFIX_LENGTH));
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

const REVIEWER_REQUEST_ACTION = 'reviewer.request';
const SIGN_IN_BLOCKED_ACTION = 'auth.sign_in_blocked';
const FIRST_REFUSED_STATUS = 400;

interface ReviewerRequest {
  readonly method: string;
  readonly routePattern: string;
  readonly status: number;
}

/** The request a `reviewer.request` row holds in its metadata (SA-4); null on every other row. */
function reviewerRequestOf(row: AuditLogRow): ReviewerRequest | null {
  if (row.action !== REVIEWER_REQUEST_ACTION) return null;
  if (typeof row.metadata !== 'object' || row.metadata === null) return null;
  const { method, routePattern, status } = row.metadata as Record<string, unknown>;
  return typeof method === 'string' &&
    typeof routePattern === 'string' &&
    typeof status === 'number'
    ? { method, routePattern, status }
    : null;
}

/** How many refused sign-ins one `auth.sign_in_blocked` row stands for (SA-22); null on every other row. */
function blockedCountOf(row: AuditLogRow): number | null {
  if (row.action !== SIGN_IN_BLOCKED_ACTION) return null;
  if (typeof row.metadata !== 'object' || row.metadata === null) return null;
  const { count } = row.metadata as Record<string, unknown>;
  return typeof count === 'number' ? count : null;
}

export function requestTextOf(row: AuditLogRow, copy: AuditLogsCopy): string | null {
  const request = reviewerRequestOf(row);
  return request === null
    ? null
    : copy.request(request.method, request.routePattern, request.status);
}

/** The failure reason, Refused for a refused reviewer request, or Success; a failure row without a reason says Failed. */
export function resultTextOf(row: AuditLogRow, copy: AuditLogsCopy): string {
  if (row.failureReason !== null) {
    const reason = reasonTextOf(row.failureReason, copy);
    const count = blockedCountOf(row);
    return count === null ? reason : copy.result.blocked(reason, count);
  }
  if ((reviewerRequestOf(row)?.status ?? 0) >= FIRST_REFUSED_STATUS) return copy.result.refused;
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
      key: 'request',
      header: copy.columns.request,
      renderCell: (row) => (
        <span className="block min-w-40 break-words">{valueOf(requestTextOf(row, copy))}</span>
      ),
    },
    {
      key: 'origin',
      header: copy.columns.origin,
      renderCell: (row) => (row.origin === null ? copy.noValue : originTextOf(row.origin, copy)),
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
