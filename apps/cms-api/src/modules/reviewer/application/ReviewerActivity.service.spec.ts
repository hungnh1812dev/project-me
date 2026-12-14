import type { AppLogger } from '../../../infrastructure/logging/AppLogger.port';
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

function build(recordStandalone: jest.Mock) {
  const warn = jest.fn();
  const service = new ReviewerActivityService(
    { recordStandalone } as unknown as SecurityAuditService,
    { ipHmacOf: (ip: string | undefined) => `hmac(${ip})` } as unknown as ReviewerAccessService,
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
});
