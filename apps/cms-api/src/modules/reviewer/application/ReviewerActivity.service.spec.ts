import type { AppLogger } from '../../../infrastructure/logging/AppLogger.port';
import type { VersionCache } from '../../access';
import type { SecurityAuditService } from '../../security-audit';
import type { ReviewerAccessService } from './ReviewerAccess.service';
import { ReviewerActivityService } from './ReviewerActivity.service';

const RECORD = {
  reviewer: { sessionId: 'session-1', accountId: 5 },
  method: 'GET',
  routePattern: '/documents/:slug',
  status: 200,
  subject: 'article',
  clientIp: '203.0.113.9',
};

function build(recordStandalone: jest.Mock, getAccountVersions: jest.Mock = jest.fn()) {
  const warn = jest.fn();
  const service = new ReviewerActivityService(
    { recordStandalone } as unknown as SecurityAuditService,
    { ipHmacOf: (ip: string | undefined) => `hmac(${ip})` } as unknown as ReviewerAccessService,
    { getAccountVersions } as unknown as VersionCache,
    { warn } as unknown as AppLogger,
  );
  return { service, warn };
}

describe('ReviewerActivityService', () => {
  it('writes one standalone row with the IP HMAC and no raw IP', async () => {
    const recordStandalone = jest.fn().mockResolvedValue(undefined);
    await build(recordStandalone).service.recordRequest(RECORD);
    expect(recordStandalone).toHaveBeenCalledWith({
      actor: { type: 'account', accountId: 5 },
      action: 'reviewer.request',
      subject: 'article',
      metadata: {
        reviewerSessionId: 'session-1',
        method: 'GET',
        routePattern: '/documents/:slug',
        status: 200,
      },
      ip: 'hmac(203.0.113.9)',
    });
    expect(JSON.stringify(recordStandalone.mock.calls)).not.toContain('"203.0.113.9"');
  });

  it('logs a failed write without the row content and does not throw', async () => {
    const recordStandalone = jest.fn().mockRejectedValue(new Error('secret row content'));
    const { service, warn } = build(recordStandalone);
    await expect(service.recordRequest(RECORD)).resolves.toBeUndefined();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(warn.mock.calls)).not.toContain('secret row content');
  });

  describe('a ref without an account id', () => {
    const UNRESOLVED = { ...RECORD, reviewer: { sessionId: 'session-1', accountId: null } };

    it('is resolved from its session id to the account id while the account exists', async () => {
      const recordStandalone = jest.fn().mockResolvedValue(undefined);
      const getAccountVersions = jest.fn().mockResolvedValue({ id: 26 });
      await build(recordStandalone, getAccountVersions).service.recordRequest(UNRESOLVED);
      expect(getAccountVersions).toHaveBeenCalledWith('session-1');
      expect(recordStandalone).toHaveBeenCalledWith(
        expect.objectContaining({ actor: { type: 'account', accountId: 26 } }),
      );
    });

    it('stays null when the account is gone', async () => {
      const recordStandalone = jest.fn().mockResolvedValue(undefined);
      const getAccountVersions = jest.fn().mockResolvedValue(null);
      await build(recordStandalone, getAccountVersions).service.recordRequest(UNRESOLVED);
      expect(recordStandalone).toHaveBeenCalledWith(
        expect.objectContaining({ actor: { type: 'account', accountId: null } }),
      );
    });

    it('stays null and logs no content when the lookup throws, and the row is still written', async () => {
      const recordStandalone = jest.fn().mockResolvedValue(undefined);
      const getAccountVersions = jest.fn().mockRejectedValue(new Error('secret lookup content'));
      const { service, warn } = build(recordStandalone, getAccountVersions);
      await service.recordRequest(UNRESOLVED);
      expect(recordStandalone).toHaveBeenCalledWith(
        expect.objectContaining({ actor: { type: 'account', accountId: null } }),
      );
      expect(JSON.stringify(warn.mock.calls)).not.toContain('secret lookup content');
    });
  });

  it('does not look the account up when the ref already has one', async () => {
    const getAccountVersions = jest.fn();
    await build(jest.fn().mockResolvedValue(undefined), getAccountVersions).service.recordRequest(
      RECORD,
    );
    expect(getAccountVersions).not.toHaveBeenCalled();
  });
});
