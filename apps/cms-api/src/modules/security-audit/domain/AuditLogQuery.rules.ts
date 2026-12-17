import { z } from 'zod';

import { PAGINATION, queryInt } from '../../../common/validation/SharedSchemas.rules';
import { AUDIT_ACTIONS, AUDIT_LOG_PAGE } from './SecurityAudit.constants';

export const AUDIT_LOG_ACTOR_TYPES = ['account', 'api_token', 'system'] as const;

/** Actions of the "reviewer activity" view: SA-4 requests, session starts and idle ends (RV-16). */
export const REVIEWER_ACTIVITY_ACTIONS: readonly string[] = [
  AUDIT_ACTIONS.REVIEWER_REQUEST,
  AUDIT_ACTIONS.REVIEWER_SESSION_CREATED,
  AUDIT_ACTIONS.REVIEWER_IDLE_END,
];

/** Actions that name their reviewer session in `metadata.reviewerSessionId`. */
export const REVIEWER_SESSION_METADATA_ACTIONS: readonly string[] = [
  AUDIT_ACTIONS.REVIEWER_REQUEST,
  AUDIT_ACTIONS.REVIEWER_IDLE_END,
];

export interface AuditLogFilter {
  readonly from?: Date | undefined;
  readonly to?: Date | undefined;
  readonly action?: string | undefined;
  readonly actorType?: (typeof AUDIT_LOG_ACTOR_TYPES)[number] | undefined;
  readonly reviewerOnly: boolean;
  readonly reviewerSessionId?: string | undefined;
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
