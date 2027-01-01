import type { AuditEntry } from '../domain/AuditActor.rules';
import { BlockedSignInsService } from './BlockedSignIns.service';
import type { SecurityAuditService } from './SecurityAudit.service';

function setup() {
  const recordStandalone = jest.fn<Promise<void>, [AuditEntry]>(() => Promise.resolve());
  const service = new BlockedSignInsService({
    recordStandalone,
  } as unknown as SecurityAuditService);
  const rows = () =>
    recordStandalone.mock.calls.map(([entry]) => [entry.failureReason, entry.metadata]);
  return { service, recordStandalone, rows };
}

describe('BlockedSignInsService (SA-22)', () => {
  it('writes nothing while it counts, then one row per reason', async () => {
    const { service, recordStandalone, rows } = setup();
    for (let hit = 0; hit < 5000; hit += 1) service.count('rate_limited');
    service.count('human_check_failed');
    expect(recordStandalone).not.toHaveBeenCalled();
    await service.store();
    expect(rows()).toEqual([
      ['rate_limited', { count: 5000 }],
      ['human_check_failed', { count: 1 }],
    ]);
    expect(recordStandalone.mock.calls[0]?.[0]).toMatchObject({
      actor: { type: 'system' },
      action: 'auth.sign_in_blocked',
    });
  });

  it('writes no row when nothing was blocked since the last one, or after a discard', async () => {
    const { service, recordStandalone } = setup();
    service.count('rate_limited');
    await service.store();
    await service.store();
    service.count('rate_limited');
    service.discard();
    await service.store();
    expect(recordStandalone).toHaveBeenCalledTimes(1);
  });

  it('keeps a count whose write failed, with what came in meanwhile', async () => {
    const { service, recordStandalone, rows } = setup();
    service.count('rate_limited', 3);
    service.count('human_check_failed', 2);
    recordStandalone.mockImplementationOnce(() => {
      service.count('rate_limited');
      return Promise.reject(new Error('down'));
    });
    await expect(service.store()).rejects.toThrow('Blocked sign-ins were not stored');
    await service.store();
    expect(rows().slice(2)).toEqual([['rate_limited', { count: 4 }]]);
  });
});
