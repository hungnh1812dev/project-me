import { Injectable } from '@nestjs/common';

import { INVALID_REQUEST_ERROR } from '../../../common/constants/Error.constants';
import { DOMAIN_ERROR_KINDS, DomainError } from '../../../common/errors/Domain.errors';
import { Clock } from '../../../common/time/Clock.service';
import type { ClientMeta } from '../../../common/types/ClientMeta.entity';
import type { AccountActor } from '../../access';
import { ReauthenticationService } from '../../identity';
import {
  auditLogPurgeRangeSchema,
  AuditLogsService,
  REAUTH_PURPOSES,
  type AuditLogRange,
} from '../../security-audit';

export interface AuditLogPurgeCaller {
  readonly actor: AccountActor;
  readonly accountDocumentId: string;
}

/** `from` and `to` stay unparsed: the range is checked only after re-authentication. */
export interface AuditLogPurgeInput {
  readonly from?: unknown;
  readonly to?: unknown;
  readonly password: string;
  readonly code: string;
}

/**
 * SA-6 owner purge. Order is fixed: re-authentication (403, nothing deleted),
 * then the range (400), then the delete and its `audit_log.purged` row.
 */
@Injectable()
export class AuditLogPurgeService {
  constructor(
    private readonly reauthentication: ReauthenticationService,
    private readonly auditLogs: AuditLogsService,
    private readonly clock: Clock,
  ) {}

  async purge(
    caller: AuditLogPurgeCaller,
    input: AuditLogPurgeInput,
    meta: ClientMeta,
  ): Promise<{ deletedCount: number }> {
    await this.reauthentication.confirm(
      caller.accountDocumentId,
      { password: input.password, code: input.code },
      REAUTH_PURPOSES.AUDIT_LOG_PURGE,
      meta,
    );
    const range = this.parseRange(input);
    return this.auditLogs.purgeRange(
      { type: 'account', accountId: caller.actor.accountId },
      range,
      {
        ip: meta.ip,
      },
    );
  }

  /** 400 naming each failing field; a message never carries the value (D28). */
  private parseRange(input: AuditLogPurgeInput): AuditLogRange {
    const parsed = auditLogPurgeRangeSchema(new Date(this.clock.now())).safeParse({
      from: input.from,
      to: input.to,
    });
    if (parsed.success) return parsed.data;
    throw new DomainError({
      kind: DOMAIN_ERROR_KINDS.INVALID_INPUT,
      errorCode: INVALID_REQUEST_ERROR.CODE,
      message: INVALID_REQUEST_ERROR.MESSAGE,
      details: {
        issues: parsed.error.issues.map((issue) => ({
          path: issue.path.map(String),
          message: issue.message,
        })),
      },
    });
  }
}
