import { Inject, Injectable } from '@nestjs/common';

import { APP_LOGGER, type AppLogger } from '../../../infrastructure/logging/AppLogger.port';
import { VersionCache } from '../../access';
import { AUDIT_ACTIONS, SecurityAuditService, selfActor } from '../../security-audit';
import { ReviewerAccessService } from './ReviewerAccess.service';

const LOGGER_CONTEXT = 'ReviewerActivity';

/** The reviewer a request belongs to: its session id (an account `document_id`, RV-14) and, when known, its account. */
export interface ReviewerRef {
  readonly sessionId: string;
  readonly accountId: number | null;
}

export interface ReviewerRequestRecord {
  readonly reviewer: ReviewerRef;
  readonly method: string;
  /** The matched route pattern, or the fixed value `unmatched`; never the raw path or query. */
  readonly routePattern: string;
  readonly status: number;
  readonly subject: string | null;
  readonly clientIp: string | undefined;
}

/**
 * Writes the `reviewer.request` rows (SA-4) outside the request's transaction. A failed
 * write is logged without the row's content and never thrown: the answer is already sent.
 */
@Injectable()
export class ReviewerActivityService {
  constructor(
    private readonly audit: SecurityAuditService,
    private readonly reviewer: ReviewerAccessService,
    private readonly versions: VersionCache,
    @Inject(APP_LOGGER) private readonly logger: AppLogger,
  ) {}

  async recordRequest(record: ReviewerRequestRecord): Promise<void> {
    try {
      await this.audit.recordStandalone({
        actor: selfActor(await this.accountIdOf(record.reviewer)),
        action: AUDIT_ACTIONS.REVIEWER_REQUEST,
        subject: record.subject,
        metadata: {
          reviewerSessionId: record.reviewer.sessionId,
          method: record.method,
          routePattern: record.routePattern,
          status: record.status,
        },
        // The keyed HMAC (RV-4), never the raw IP.
        ip: this.reviewer.ipHmacOf(record.clientIp),
      });
    } catch {
      this.logger.warn('Reviewer activity row not written', LOGGER_CONTEXT);
    }
  }

  /**
   * The one place that resolves the row's actor (SA-2): a ref without an account id (a token
   * the guard refused, or a request no guard ran for) is looked up by its verified session id,
   * so a live reviewer never reads as a deleted account. A failed lookup leaves the actor null.
   */
  private async accountIdOf(reviewer: ReviewerRef): Promise<number | null> {
    if (reviewer.accountId !== null) return reviewer.accountId;
    try {
      const account = await this.versions.getAccountVersions(reviewer.sessionId);
      return account?.id ?? null;
    } catch {
      this.logger.warn('Reviewer account not resolved for the activity row', LOGGER_CONTEXT);
      return null;
    }
  }
}
