import { DOMAIN_ERROR_KINDS, DomainError } from '../../../common/errors/Domain.errors';
import type { AccountActor } from '../../access';
import type { ReauthenticationService } from '../../identity';
import { REAUTH_PURPOSES, type AuditLogsService } from '../../security-audit';
import { AuditLogPurgeService, type AuditLogPurgeCaller } from './AuditLogPurge.service';

const NOW = Date.UTC(2026, 10, 20, 12, 0, 0);
const META = { userAgent: undefined, ip: '203.0.113.9' };
const CALLER: AuditLogPurgeCaller = {
  actor: { kind: 'account', accountId: 7 } as AccountActor,
  accountDocumentId: 'doc-7',
};
const INPUT = {
  from: '2026-11-01T00:00:00.000Z',
  to: '2026-11-10T00:00:00.000Z',
  password: 'pw',
  code: '123456',
};

function setup(options: { reauthFails?: boolean } = {}) {
  const calls: string[] = [];
  const confirm = jest.fn((..._args: unknown[]) => {
    calls.push('confirm');
    return options.reauthFails === true
      ? Promise.reject(new DomainError({ kind: DOMAIN_ERROR_KINDS.FORBIDDEN }))
      : Promise.resolve();
  });
  const purgeRange = jest.fn((..._args: unknown[]) => {
    calls.push('purge');
    return Promise.resolve({ deletedCount: 4 });
  });
  const service = new AuditLogPurgeService(
    { confirm } as unknown as ReauthenticationService,
    { purgeRange } as unknown as AuditLogsService,
    { now: () => NOW },
  );
  return { service, confirm, purgeRange, calls };
}

describe('AuditLogPurgeService', () => {
  it('re-authenticates before it deletes and returns the count', async () => {
    const { service, confirm, purgeRange, calls } = setup();
    await expect(service.purge(CALLER, INPUT, META)).resolves.toEqual({ deletedCount: 4 });
    expect(calls).toEqual(['confirm', 'purge']);
    expect(confirm).toHaveBeenCalledWith(
      'doc-7',
      { password: 'pw', code: '123456' },
      REAUTH_PURPOSES.AUDIT_LOG_PURGE,
      META,
    );
    expect(purgeRange).toHaveBeenCalledWith(
      { type: 'account', accountId: 7 },
      { from: new Date(INPUT.from), to: new Date(INPUT.to) },
      { ip: META.ip },
    );
  });

  it('never purges when the re-authentication fails', async () => {
    const { service, purgeRange } = setup({ reauthFails: true });
    await expect(service.purge(CALLER, INPUT, META)).rejects.toBeInstanceOf(DomainError);
    expect(purgeRange).not.toHaveBeenCalled();
  });

  it.each([
    ['to in the future', { to: '2026-11-21T00:00:00.000Z' }, 'to'],
    ['from after to', { from: '2026-11-11T00:00:00.000Z' }, 'from'],
    ['from missing', { from: undefined }, 'from'],
    ['to not a date', { to: 'yesterday' }, 'to'],
  ])(
    'answers 400 naming the field for %s, after the re-authentication',
    async (_name, patch, field) => {
      const { service, purgeRange, calls } = setup();
      const error: unknown = await service
        .purge(CALLER, { ...INPUT, ...patch }, META)
        .catch((e: unknown) => e);
      const body = JSON.stringify((error as DomainError).details);
      expect(body).toContain(`"path":["${field}"]`);
      expect(body).not.toContain('yesterday');
      expect(calls).toEqual(['confirm']);
      expect(purgeRange).not.toHaveBeenCalled();
    },
  );
});
