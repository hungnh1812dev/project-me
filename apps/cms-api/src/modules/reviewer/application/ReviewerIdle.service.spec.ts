import type { UnitOfWork } from '../../../infrastructure/database/TransactionRunner.port';
import type { VersionCache } from '../../access';
import type { SecurityAuditService } from '../../security-audit';
import {
  REVIEWER_IDLE_ENDED_BY,
  REVIEWER_IDLE_TIMEOUT_SECONDS,
} from '../domain/Reviewer.constants';
import type { ReviewerAccountGateway, ReviewerRepository } from './Reviewer.port';
import { ReviewerIdleService } from './ReviewerIdle.service';

const NOW_MS = 9_000_000;

function idleServiceOver(options: {
  ended?: { accountDocumentId: string; accountId: number } | null;
  idleIds?: number[];
  touched?: boolean;
}) {
  const afterCommit: (() => void)[] = [];
  const unit: UnitOfWork = { afterCommit: (callback) => afterCommit.push(callback) };
  const endSessionIfIdle = jest.fn(() => Promise.resolve(options.ended ?? null));
  const touchOpenSession = jest.fn(() => Promise.resolve(options.touched ?? false));
  const findIdleSessionIds = jest.fn(() => Promise.resolve(options.idleIds ?? []));
  const revokeAccountSessions = jest.fn(() => Promise.resolve());
  const record = jest.fn(() => Promise.resolve());
  const invalidateAccount = jest.fn();
  const service = new ReviewerIdleService(
    { endSessionIfIdle, findIdleSessionIds, touchOpenSession } as unknown as ReviewerRepository,
    { revokeAccountSessions } as unknown as ReviewerAccountGateway,
    {
      run: async (work) => {
        const result = await work(unit);
        afterCommit.forEach((callback) => callback());
        return result;
      },
    },
    { record } as unknown as SecurityAuditService,
    { now: () => NOW_MS },
    { invalidateAccount } as unknown as VersionCache,
  );
  return {
    service,
    endSessionIfIdle,
    findIdleSessionIds,
    touchOpenSession,
    revokeAccountSessions,
    record,
    invalidateAccount,
  };
}

describe('ReviewerIdleService (RV-16, D32)', () => {
  it('ends an idle session: revokes its account, writes one system row without an IP, drops the cache entry', async () => {
    const t = idleServiceOver({ ended: { accountDocumentId: 'doc-7', accountId: 3 } });

    await expect(t.service.endIfIdle(7, REVIEWER_IDLE_ENDED_BY.REQUEST)).resolves.toBe(true);

    expect(t.endSessionIfIdle).toHaveBeenCalledWith(expect.anything(), 7, NOW_MS);
    expect(t.revokeAccountSessions).toHaveBeenCalledWith(expect.anything(), 3);
    expect(t.record).toHaveBeenCalledTimes(1);
    expect(t.record).toHaveBeenCalledWith(expect.anything(), {
      actor: { type: 'system' },
      action: 'reviewer.idle_end',
      metadata: {
        reviewerSessionId: 'doc-7',
        idleTimeoutSeconds: REVIEWER_IDLE_TIMEOUT_SECONDS,
        endedBy: 'request',
      },
    });
    expect(t.invalidateAccount).toHaveBeenCalledWith(3);
  });

  it('writes no row and revokes nothing when the session is not idle or another caller ended it first', async () => {
    const t = idleServiceOver({ ended: null });

    await expect(t.service.endIfIdle(7, REVIEWER_IDLE_ENDED_BY.JOB)).resolves.toBe(false);

    expect(t.record).not.toHaveBeenCalled();
    expect(t.revokeAccountSessions).not.toHaveBeenCalled();
    expect(t.invalidateAccount).not.toHaveBeenCalled();
  });

  it('the job sweep ends each idle session as `job` and counts only those it ended', async () => {
    const t = idleServiceOver({
      ended: { accountDocumentId: 'doc-1', accountId: 1 },
      idleIds: [1, 2],
    });
    t.endSessionIfIdle
      .mockResolvedValueOnce({ accountDocumentId: 'doc-1', accountId: 1 })
      .mockResolvedValueOnce(null);

    await expect(t.service.sweep()).resolves.toBe(1);

    expect(t.record).toHaveBeenCalledTimes(1);
    const [, entry] = t.record.mock.calls[0] as unknown as [
      unknown,
      { metadata: { endedBy: string } },
    ];
    expect(entry.metadata.endedBy).toBe('job');
  });

  it('a sweep that finds nothing ends nothing', async () => {
    const t = idleServiceOver({ idleIds: [] });

    await expect(t.service.sweep()).resolves.toBe(0);
    expect(t.endSessionIfIdle).not.toHaveBeenCalled();
  });

  describe('admitRequest (the gate identity asks on each reviewer token)', () => {
    it('counts a request on an open session as activity and ends nothing', async () => {
      const t = idleServiceOver({ touched: true });

      await expect(t.service.admitRequest(7)).resolves.toBe('open');

      expect(t.touchOpenSession).toHaveBeenCalledWith(7, NOW_MS);
      expect(t.endSessionIfIdle).not.toHaveBeenCalled();
      expect(t.record).not.toHaveBeenCalled();
    });

    it('ends a session past its idle moment as `request` and says idle', async () => {
      const t = idleServiceOver({
        touched: false,
        ended: { accountDocumentId: 'doc-7', accountId: 3 },
      });

      await expect(t.service.admitRequest(7)).resolves.toBe('idle');

      expect(t.record).toHaveBeenCalledTimes(1);
      const [, entry] = t.record.mock.calls[0] as unknown as [
        unknown,
        { metadata: { endedBy: string } },
      ];
      expect(entry.metadata.endedBy).toBe('request');
    });

    it('says closed, with no row, for a session that already ended', async () => {
      const t = idleServiceOver({ touched: false, ended: null });

      await expect(t.service.admitRequest(7)).resolves.toBe('closed');
      expect(t.record).not.toHaveBeenCalled();
    });
  });
});
