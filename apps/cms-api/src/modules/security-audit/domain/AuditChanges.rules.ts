import type { AuditChange, AuditMetadataValue } from './AuditActor.rules';
import { AUDIT_ACTIONS, AUDIT_REDACTED } from './SecurityAudit.constants';

const ACCOUNT_FIELDS = ['role', 'status'] as const;
const ROLE_FIELDS = ['slug', 'rank'] as const;
const API_TOKEN_FIELDS = ['scopes', 'expiresAt'] as const;
const TWO_FACTOR_FIELDS = ['twoFactorMethod'] as const;
const NO_FIELDS: readonly string[] = [];

/** SA-13: per action, the fields whose values are stored; every other changed field is `redacted`. */
export const AUDIT_CHANGE_VALUE_FIELDS: Readonly<Record<string, readonly string[]>> = {
  [AUDIT_ACTIONS.ACCOUNT_INVITED]: ACCOUNT_FIELDS,
  [AUDIT_ACTIONS.ACCOUNT_UPDATED]: ACCOUNT_FIELDS,
  [AUDIT_ACTIONS.ACCOUNT_ROLE_CHANGED]: ACCOUNT_FIELDS,
  [AUDIT_ACTIONS.ACCOUNT_DISABLED]: ACCOUNT_FIELDS,
  [AUDIT_ACTIONS.ACCOUNT_ENABLED]: ACCOUNT_FIELDS,
  [AUDIT_ACTIONS.ROLE_CREATED]: ROLE_FIELDS,
  [AUDIT_ACTIONS.ROLE_UPDATED]: ROLE_FIELDS,
  [AUDIT_ACTIONS.ROLE_DELETED]: ROLE_FIELDS,
  [AUDIT_ACTIONS.ROLE_PERMISSIONS_REPLACED]: ['permissions'],
  [AUDIT_ACTIONS.API_TOKEN_CREATED]: API_TOKEN_FIELDS,
  [AUDIT_ACTIONS.API_TOKEN_UPDATED]: API_TOKEN_FIELDS,
  [AUDIT_ACTIONS.API_TOKEN_REVOKED]: API_TOKEN_FIELDS,
  [AUDIT_ACTIONS.TWO_FACTOR_ENABLED]: TWO_FACTOR_FIELDS,
  [AUDIT_ACTIONS.TWO_FACTOR_DISABLED]: TWO_FACTOR_FIELDS,
  [AUDIT_ACTIONS.TWO_FACTOR_RESET_BY_OPERATOR]: TWO_FACTOR_FIELDS,
  [AUDIT_ACTIONS.PASSWORD_SET]: NO_FIELDS,
  [AUDIT_ACTIONS.PASSWORD_CHANGED]: NO_FIELDS,
  [AUDIT_ACTIONS.PASSWORD_RESET]: NO_FIELDS,
  [AUDIT_ACTIONS.REVIEWER_SETTINGS_CHANGED]: ['enabled'],
  [AUDIT_ACTIONS.MEDIA_DELETED]: NO_FIELDS,
  [AUDIT_ACTIONS.MEDIA_REPLACED]: NO_FIELDS,
};

/** Fields holding a permission or scope set, stored as sorted `<subject>:<action>` pairs. */
const PERMISSION_SET_FIELDS: readonly string[] = ['permissions', 'scopes'];
const PERMISSION_DETAIL_FIELD = 'conditions';

export type AuditChangeSource = Readonly<Record<string, unknown>>;

interface PermissionLike {
  readonly subject: string;
  readonly action: string;
  readonly conditions?: unknown;
  readonly readableFields?: unknown;
  readonly writableFields?: unknown;
}

function isPermissionLike(value: unknown): value is PermissionLike {
  if (typeof value !== 'object' || value === null) return false;
  const candidate = value as Record<string, unknown>;
  return typeof candidate['subject'] === 'string' && typeof candidate['action'] === 'string';
}

function permissionPairsOf(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const pairs: string[] = [];
  for (const entry of value as unknown[]) {
    if (typeof entry === 'string') pairs.push(entry);
    else if (isPermissionLike(entry)) pairs.push(`${entry.subject}:${entry.action}`);
    else return null;
  }
  return pairs.sort();
}

function permissionDetailsOf(value: unknown): string {
  if (!Array.isArray(value)) return '';
  return JSON.stringify(
    (value as unknown[])
      .filter(isPermissionLike)
      .map((p) => ({
        pair: `${p.subject}:${p.action}`,
        conditions: p.conditions ?? null,
        readableFields: p.readableFields ?? null,
        writableFields: p.writableFields ?? null,
      }))
      .sort((a, b) => a.pair.localeCompare(b.pair)),
  );
}

function scalarOf(value: unknown): AuditMetadataValue | undefined {
  if (value === undefined || value === null) return null;
  if (value instanceof Date) return value.toISOString();
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  return undefined;
}

/** The comparable form of a field value: scalar, pair list, or a JSON string for anything else. */
function comparableOf(field: string, value: unknown): AuditMetadataValue {
  if (PERMISSION_SET_FIELDS.includes(field)) {
    const pairs = permissionPairsOf(value);
    if (pairs !== null) return pairs;
    if (value === undefined || value === null) return null;
  }
  const scalar = scalarOf(value);
  return scalar === undefined ? JSON.stringify(value) : scalar;
}

function isSameValue(a: AuditMetadataValue, b: AuditMetadataValue): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

function fieldNamesOf(before: AuditChangeSource | null, after: AuditChangeSource | null): string[] {
  return [...new Set([...Object.keys(after ?? {}), ...Object.keys(before ?? {})])];
}

/**
 * SA-13: one `{ field, before, after }` per changed field. `before` is null on a create and
 * `after` null on a delete. A value is kept only for a field the action's row allows; every
 * other changed field is stored as `redacted`, so the name shows and the value never does.
 */
export function auditChangesOf(
  action: string,
  before: AuditChangeSource | null,
  after: AuditChangeSource | null,
): AuditChange[] {
  const allowedFields = AUDIT_CHANGE_VALUE_FIELDS[action] ?? NO_FIELDS;
  const changes: AuditChange[] = [];
  for (const field of fieldNamesOf(before, after)) {
    const beforeValue = comparableOf(field, before?.[field]);
    const afterValue = comparableOf(field, after?.[field]);
    const isStored = allowedFields.includes(field);
    if (!isSameValue(beforeValue, afterValue)) {
      changes.push({
        field,
        before: before === null ? null : isStored ? beforeValue : AUDIT_REDACTED,
        after: after === null ? null : isStored ? afterValue : AUDIT_REDACTED,
      });
    } else if (
      PERMISSION_SET_FIELDS.includes(field) &&
      permissionDetailsOf(before?.[field]) !== permissionDetailsOf(after?.[field])
    ) {
      changes.push({
        field: `${field}.${PERMISSION_DETAIL_FIELD}`,
        before: AUDIT_REDACTED,
        after: AUDIT_REDACTED,
      });
    }
  }
  return changes;
}
