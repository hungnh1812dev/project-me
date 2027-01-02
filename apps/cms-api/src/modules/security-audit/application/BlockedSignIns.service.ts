import { Injectable } from '@nestjs/common';

import { AUDIT_ACTIONS, type SignInBlockReason } from '../domain/SecurityAudit.constants';
import { SecurityAuditService } from './SecurityAudit.service';

/**
 * SA-22: counts sign-in requests refused before a password or code was looked
 * at. A refused request only adds to a number in memory, so a flood costs no
 * database write; the job stores one row per reason and run.
 */
@Injectable()
export class BlockedSignInsService {
  private pending = new Map<SignInBlockReason, number>();

  constructor(private readonly audit: SecurityAuditService) {}

  count(reason: SignInBlockReason, attempts = 1): void {
    this.pending.set(reason, (this.pending.get(reason) ?? 0) + attempts);
  }

  /** Writes one row per reason counted since the last call. A count whose write fails waits for the next call. */
  async store(): Promise<void> {
    const taken = [...this.pending];
    this.pending = new Map();
    const writes = await Promise.allSettled(
      taken.map(([failureReason, count]) =>
        this.audit.recordStandalone({
          actor: { type: 'system' },
          action: AUDIT_ACTIONS.AUTH_SIGN_IN_BLOCKED,
          failureReason,
          metadata: { count },
        }),
      ),
    );
    const errors: unknown[] = [];
    writes.forEach((write, index) => {
      const entry = taken[index];
      if (write.status === 'fulfilled' || entry === undefined) return;
      this.count(...entry);
      errors.push(write.reason);
    });
    if (errors.length > 0) throw new AggregateError(errors, 'Blocked sign-ins were not stored');
  }

  /** Forgets what was counted (test stacks, after a database restore). */
  discard(): void {
    this.pending.clear();
  }
}
