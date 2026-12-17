import { Inject, Injectable } from '@nestjs/common';

import { Clock } from '../../../common/time/Clock.service';
import {
  CORE_TRANSACTION_RUNNER,
  type TransactionRunner,
} from '../../../infrastructure/database/TransactionRunner.port';
import { VersionCache } from '../../access';
import type { ReviewerRequestVerdict, ReviewerSessionGate } from '../../identity';
import { AUDIT_ACTIONS, SecurityAuditService } from '../../security-audit';
import {
  REVIEWER_IDLE_ENDED_BY,
  REVIEWER_IDLE_SWEEP_BATCH_SIZE,
  REVIEWER_IDLE_TIMEOUT_SECONDS,
  type ReviewerIdleEndedBy,
} from '../domain/Reviewer.constants';
import {
  REVIEWER_ACCOUNT_GATEWAY,
  REVIEWER_REPOSITORY,
  type ReviewerAccountGateway,
  type ReviewerRepository,
} from './Reviewer.port';

/**
 * Ends reviewer sessions that sat idle (RV-16, D32): one conditional update, the account's
 * token version bump and the `reviewer.idle_end` row in one transaction, so a request and the
 * job (or two replicas) racing on one session leave exactly one row. The seat frees at the
 * idle moment because `ended_at` is set to it (`seatReleaseAtOf`).
 */
@Injectable()
export class ReviewerIdleService implements ReviewerSessionGate {
  private isSweeping = false;

  constructor(
    @Inject(REVIEWER_REPOSITORY) private readonly reviewers: ReviewerRepository,
    @Inject(REVIEWER_ACCOUNT_GATEWAY) private readonly accounts: ReviewerAccountGateway,
    @Inject(CORE_TRANSACTION_RUNNER) private readonly transactions: TransactionRunner,
    private readonly audit: SecurityAuditService,
    private readonly clock: Clock,
    private readonly versions: VersionCache,
  ) {}

  /**
   * The gate `identity` asks on every valid reviewer token (RV-16): an open session counts the
   * request as activity; one past its idle moment is ended here (`endedBy` request) and the
   * caller answers `REVIEWER_SESSION_IDLE`; any other session is closed.
   */
  async admitRequest(sessionId: number): Promise<ReviewerRequestVerdict> {
    if (await this.reviewers.touchOpenSession(sessionId, this.clock.now())) return 'open';
    return (await this.endIfIdle(sessionId, REVIEWER_IDLE_ENDED_BY.REQUEST)) ? 'idle' : 'closed';
  }

  /** True when this call ended the session; false when it was not idle or another caller ended it first. */
  async endIfIdle(sessionId: number, endedBy: ReviewerIdleEndedBy): Promise<boolean> {
    return this.transactions.run(async (unit) => {
      const ended = await this.reviewers.endSessionIfIdle(unit, sessionId, this.clock.now());
      if (ended === null) return false;
      await this.accounts.revokeAccountSessions(unit, ended.accountId);
      await this.audit.record(unit, {
        actor: { type: 'system' },
        action: AUDIT_ACTIONS.REVIEWER_IDLE_END,
        metadata: {
          reviewerSessionId: ended.accountDocumentId,
          idleTimeoutSeconds: REVIEWER_IDLE_TIMEOUT_SECONDS,
          endedBy,
        },
      });
      unit.afterCommit(() => this.versions.invalidateAccount(ended.accountId));
      return true;
    });
  }

  /** The job: ends every open session past its idle moment, one batch per run. Returns how many it ended. */
  async sweep(): Promise<number> {
    if (this.isSweeping) return 0;
    this.isSweeping = true;
    try {
      const ids = await this.reviewers.findIdleSessionIds(
        this.clock.now(),
        REVIEWER_IDLE_SWEEP_BATCH_SIZE,
      );
      let ended = 0;
      for (const id of ids) {
        if (await this.endIfIdle(id, REVIEWER_IDLE_ENDED_BY.JOB)) ended += 1;
      }
      return ended;
    } finally {
      this.isSweeping = false;
    }
  }
}
