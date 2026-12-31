import { TEST_SECRET_32_BYTES } from '../../../../test/fixtures/Env.fixture';
import { type IAppConfig } from '../../../config/AppConfig.setup';
import type { AuditRequestSnapshot } from '../domain/AuditActor.rules';
import { SYSTEM_AUDIT_ROW_CONTEXT } from '../domain/AuditOrigin.rules';
import {
  SecurityAuditService,
  type AuditLogWriter,
  type AuditRequestContext,
} from './SecurityAudit.service';

function fakeContext(snapshot?: AuditRequestSnapshot): AuditRequestContext {
  return {
    run: (_snapshot, next) => next(),
    current: () => snapshot,
    bind: (fn) => fn,
  };
}

function serviceWith(
  otpPepper: string | undefined,
  writer: AuditLogWriter = {} as AuditLogWriter,
  snapshot?: AuditRequestSnapshot,
): SecurityAuditService {
  const config = { secrets: { otpPepper } } as unknown as IAppConfig;
  return new SecurityAuditService(writer, config, fakeContext(snapshot));
}

describe('SecurityAuditService.emailHmac (T17 Q4)', () => {
  const service = serviceWith(TEST_SECRET_32_BYTES);

  it('is a keyed hex digest of the normalized email, never the email', () => {
    const digest = service.emailHmac(' Someone@Example.test ');
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(digest).toBe(service.emailHmac('someone@example.test'));
    expect(digest).not.toBe(service.emailHmac('other@example.test'));
    expect(digest).not.toBe(
      serviceWith(`${TEST_SECRET_32_BYTES}x`).emailHmac('someone@example.test'),
    );
  });

  it('is null without OTP_PEPPER (development only)', () => {
    expect(serviceWith(undefined).emailHmac('someone@example.test')).toBeNull();
  });

  it('matches the known digest for a fixed pepper and email (byte-identical key derivation)', () => {
    expect(service.emailHmac('someone@example.test')).toBe(
      'e05ec55ad74b1063091c7f37a8cb64b6855a70046ea82450366ddb45c533b619',
    );
  });
});

describe('SecurityAuditService writing', () => {
  const entry = {
    actor: { type: 'system' },
    action: 'account.seeded',
  } as const;

  const snapshot: AuditRequestSnapshot = {
    requestId: 'req-1',
    userAgent: 'Mozilla/5.0',
    ipHash: 'b'.repeat(64),
    hasWebBffProof: false,
    isAdminOriginHeader: true,
  };

  function writerMock() {
    return {
      write: jest.fn().mockResolvedValue(undefined),
      writeStandalone: jest.fn().mockResolvedValue(undefined),
    };
  }

  it('hands the writer the unit, the entry and the current request context', async () => {
    const writer = writerMock();
    const service = serviceWith(undefined, writer, snapshot);
    const unit = { afterCommit: jest.fn() };
    const context = {
      requestId: 'req-1',
      origin: 'admin',
      userAgent: 'Mozilla/5.0',
      ipHash: 'b'.repeat(64),
    };
    await service.record(unit, entry);
    await service.recordStandalone(entry);
    expect(writer.write).toHaveBeenCalledWith(unit, entry, context);
    expect(writer.writeStandalone).toHaveBeenCalledWith(entry, context);
  });

  it('writes the system context outside a request', async () => {
    const writer = writerMock();
    const service = serviceWith(undefined, writer);
    await service.recordStandalone(entry);
    expect(writer.writeStandalone).toHaveBeenCalledWith(entry, SYSTEM_AUDIT_ROW_CONTEXT);
  });
});

describe('SecurityAuditService.ipHashOf (SA-10)', () => {
  const service = serviceWith(TEST_SECRET_32_BYTES);

  it('is a keyed hex digest, stable per ip and different from the email key', () => {
    const digest = service.ipHashOf('203.0.113.9');
    expect(digest).toMatch(/^[0-9a-f]{64}$/);
    expect(digest).toBe(service.ipHashOf('203.0.113.9'));
    expect(digest).not.toBe(service.ipHashOf('203.0.113.10'));
    expect(digest).not.toBe(serviceWith(`${TEST_SECRET_32_BYTES}x`).ipHashOf('203.0.113.9'));
    expect(digest).not.toContain('203.0.113.9');
    expect(service.emailHmac('203.0.113.9')).not.toBe(digest);
  });

  it('is null without OTP_PEPPER', () => {
    expect(serviceWith(undefined).ipHashOf('203.0.113.9')).toBeNull();
  });
});
