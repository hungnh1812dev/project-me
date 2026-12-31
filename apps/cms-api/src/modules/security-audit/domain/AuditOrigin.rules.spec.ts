import type { AuditActor, AuditRequestSnapshot } from './AuditActor.rules';
import { auditOriginOf, auditRowContextOf, SYSTEM_AUDIT_ROW_CONTEXT } from './AuditOrigin.rules';

const NO_FLAGS: AuditRequestSnapshot = {
  requestId: 'req-1',
  userAgent: 'Mozilla/5.0',
  ipHash: 'a'.repeat(64),
  hasWebBffProof: false,
  isAdminOriginHeader: false,
};
const ACCOUNT: AuditActor = { type: 'account', accountId: 1 };
const TOKEN: AuditActor = { type: 'api_token', accountId: 1, tokenId: 2 };

describe('auditOriginOf (SA-9)', () => {
  it.each([
    [
      'proof wins over an API token and an admin origin',
      { hasWebBffProof: true, isAdminOriginHeader: true },
      TOKEN,
      'web',
    ],
    ['proof on an account', { hasWebBffProof: true }, ACCOUNT, 'web'],
    ['API token wins over an admin origin', { isAdminOriginHeader: true }, TOKEN, 'api'],
    ['admin origin on an account', { isAdminOriginHeader: true }, ACCOUNT, 'admin'],
    [
      'admin origin on an anonymous attempt',
      { isAdminOriginHeader: true },
      { type: 'account', accountId: null },
      'admin',
    ],
    ['no proof (wrong or unset key), no admin origin (unset ADMIN_ORIGIN)', {}, ACCOUNT, 'api'],
  ] as const)('%s', (_name, flags, actor, origin) => {
    expect(auditOriginOf({ ...NO_FLAGS, ...flags }, actor)).toBe(origin);
  });
});

describe('auditRowContextOf (SA-8)', () => {
  it('gives the system context for no snapshot', () => {
    expect(auditRowContextOf(undefined, ACCOUNT)).toBe(SYSTEM_AUDIT_ROW_CONTEXT);
    expect(SYSTEM_AUDIT_ROW_CONTEXT).toEqual({
      requestId: null,
      origin: 'system',
      userAgent: null,
      ipHash: null,
    });
  });

  it('copies the snapshot fields and decides the origin', () => {
    expect(auditRowContextOf({ ...NO_FLAGS, isAdminOriginHeader: true }, ACCOUNT)).toEqual({
      requestId: 'req-1',
      origin: 'admin',
      userAgent: 'Mozilla/5.0',
      ipHash: 'a'.repeat(64),
    });
  });
});
