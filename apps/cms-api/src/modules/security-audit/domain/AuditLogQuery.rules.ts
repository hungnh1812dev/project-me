import { z } from 'zod';

import { REQUEST_ID_PATTERN } from '../../../common/constants/Http.constants';
import { PAGINATION, queryInt } from '../../../common/validation/SharedSchemas.rules';
import {
  AUDIT_ACTIONS,
  AUDIT_AUTH_METHODS,
  AUDIT_LOG_PAGE,
  AUDIT_ORIGINS,
} from './SecurityAudit.constants';

export const AUDIT_LOG_ACTOR_TYPES = ['account', 'api_token', 'system'] as const;

/** Actions of the "reviewer activity" view: SA-4 requests, session starts and ends (SA-16, RV-16). */
export const REVIEWER_ACTIVITY_ACTIONS: readonly string[] = [
  AUDIT_ACTIONS.REVIEWER_REQUEST,
  AUDIT_ACTIONS.REVIEWER_SESSION_CREATED,
  AUDIT_ACTIONS.REVIEWER_SESSION_ENDED,
  AUDIT_ACTIONS.REVIEWER_IDLE_END,
];

/** Actions that name their reviewer session in `metadata.reviewerSessionId`. */
export const REVIEWER_SESSION_METADATA_ACTIONS: readonly string[] = [
  AUDIT_ACTIONS.REVIEWER_REQUEST,
  AUDIT_ACTIONS.REVIEWER_SESSION_ENDED,
  AUDIT_ACTIONS.REVIEWER_IDLE_END,
];

/** Actions that are failures by their name: an older row has no `failure_reason` column value (SA-11, SA-14). */
export const AUDIT_FAILURE_ACTIONS: readonly string[] = [
  AUDIT_ACTIONS.AUTH_LOGIN_FAILED,
  AUDIT_ACTIONS.TWO_FACTOR_VERIFY_FAILED,
  AUDIT_ACTIONS.TWO_FACTOR_MANAGE_FAILED,
  AUDIT_ACTIONS.AUTH_REAUTH_FAILED,
  AUDIT_ACTIONS.PASSWORD_CHANGE_FAILED,
  AUDIT_ACTIONS.OWNER_SETUP_REJECTED,
];

const IP_HASH_PATTERN = /^[0-9a-f]{64}$/;

type AuditOriginValue = (typeof AUDIT_ORIGINS)[keyof typeof AUDIT_ORIGINS];
type AuditAuthMethodValue = (typeof AUDIT_AUTH_METHODS)[keyof typeof AUDIT_AUTH_METHODS];

export interface AuditLogFilter {
  readonly from?: Date | undefined;
  readonly to?: Date | undefined;
  readonly action?: string | undefined;
  readonly actorType?: (typeof AUDIT_LOG_ACTOR_TYPES)[number] | undefined;
  readonly reviewerOnly: boolean;
  readonly reviewerSessionId?: string | undefined;
  readonly origin?: AuditOriginValue | undefined;
  readonly authMethod?: AuditAuthMethodValue | undefined;
  readonly failuresOnly: boolean;
  readonly requestId?: string | undefined;
  readonly ipHash?: string | undefined;
  /** Document id of an account: its rows as actor or target. */
  readonly accountId?: string | undefined;
  readonly page: number;
  readonly pageSize: number;
}

/** The sign-in summary (SA-12): the SA-2 range, both ends optional, and paging. */
export interface SignInSummaryFilter {
  readonly from?: Date | undefined;
  readonly to?: Date | undefined;
  readonly page: number;
  readonly pageSize: number;
}

export interface AuditLogRange {
  readonly from: Date;
  readonly to: Date;
}

const dateTimeSchema = z.iso
  .datetime({ offset: true, error: 'Must be an ISO date-time' })
  .transform((value) => new Date(value));

const BOOLEAN_QUERY = { true: true, false: false } as const;

const booleanQuerySchema = z
  .enum(['true', 'false'], { error: 'Must be true or false' })
  .transform((value) => BOOLEAN_QUERY[value]);

const KNOWN_ACTIONS = Object.values(AUDIT_ACTIONS) as [string, ...string[]];

/** Messages never carry the offending value, so a bad filter is never echoed. */
export const auditLogFilterSchema = z.strictObject({
  from: dateTimeSchema.optional(),
  to: dateTimeSchema.optional(),
  action: z.enum(KNOWN_ACTIONS, { error: 'Not a known action' }).optional(),
  actorType: z.enum(AUDIT_LOG_ACTOR_TYPES, { error: 'Not a known actor type' }).optional(),
  reviewerOnly: booleanQuerySchema.optional().transform((value) => value ?? false),
  reviewerSessionId: z.string().min(1).max(100).optional(),
  origin: z.enum(Object.values(AUDIT_ORIGINS), { error: 'Not a known origin' }).optional(),
  authMethod: z.enum(Object.values(AUDIT_AUTH_METHODS), { error: 'Not a known method' }).optional(),
  failuresOnly: booleanQuerySchema.optional().transform((value) => value ?? false),
  requestId: z.string().regex(REQUEST_ID_PATTERN, 'Not a request id').optional(),
  ipHash: z.string().regex(IP_HASH_PATTERN, 'Must be 64 hex characters').optional(),
  accountId: z.uuid({ error: 'Must be an account document id' }).optional(),
  page: queryInt(PAGINATION.FIRST_PAGE, Number.MAX_SAFE_INTEGER, PAGINATION.FIRST_PAGE),
  pageSize: queryInt(1, AUDIT_LOG_PAGE.MAX_SIZE, AUDIT_LOG_PAGE.DEFAULT_SIZE),
});

export const signInSummaryFilterSchema = z.strictObject({
  from: dateTimeSchema.optional(),
  to: dateTimeSchema.optional(),
  page: queryInt(PAGINATION.FIRST_PAGE, Number.MAX_SAFE_INTEGER, PAGINATION.FIRST_PAGE),
  pageSize: queryInt(1, AUDIT_LOG_PAGE.MAX_SIZE, AUDIT_LOG_PAGE.DEFAULT_SIZE),
});

/** The range of a purge: `from <= to <= now`; each failing field is named (SA-6). */
export function auditLogPurgeRangeSchema(now: Date) {
  return z
    .strictObject({ from: dateTimeSchema, to: dateTimeSchema })
    .superRefine((range, context) => {
      if (range.to > now) {
        context.addIssue({ code: 'custom', path: ['to'], message: 'Must not be in the future' });
      }
      if (range.from > range.to) {
        context.addIssue({ code: 'custom', path: ['from'], message: 'Must not be after to' });
      }
    });
}
