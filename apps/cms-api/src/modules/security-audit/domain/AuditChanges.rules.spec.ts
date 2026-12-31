import { AUDIT_CHANGE_VALUE_FIELDS, auditChangesOf } from './AuditChanges.rules';
import { AUDIT_ACTIONS, AUDIT_REDACTED } from './SecurityAudit.constants';

const NEVER_STORED_FIELDS = [
  'password',
  'code',
  'token',
  'secret',
  'email',
  'displayName',
  'name',
  'description',
];

describe('AUDIT_CHANGE_VALUE_FIELDS (SA-13)', () => {
  it('never allows a secret, email, name or description field on any action', () => {
    const allowed = Object.values(AUDIT_CHANGE_VALUE_FIELDS).flat();
    for (const field of NEVER_STORED_FIELDS) expect(allowed).not.toContain(field);
  });

  it.each([
    [AUDIT_ACTIONS.ACCOUNT_INVITED, ['role', 'status']],
    [AUDIT_ACTIONS.ACCOUNT_UPDATED, ['role', 'status']],
    [AUDIT_ACTIONS.ACCOUNT_ROLE_CHANGED, ['role', 'status']],
    [AUDIT_ACTIONS.ACCOUNT_DISABLED, ['role', 'status']],
    [AUDIT_ACTIONS.ACCOUNT_ENABLED, ['role', 'status']],
    [AUDIT_ACTIONS.ROLE_CREATED, ['slug', 'rank']],
    [AUDIT_ACTIONS.ROLE_UPDATED, ['slug', 'rank']],
    [AUDIT_ACTIONS.ROLE_DELETED, ['slug', 'rank']],
    [AUDIT_ACTIONS.ROLE_PERMISSIONS_REPLACED, ['permissions']],
    [AUDIT_ACTIONS.API_TOKEN_CREATED, ['scopes', 'expiresAt']],
    [AUDIT_ACTIONS.API_TOKEN_UPDATED, ['scopes', 'expiresAt']],
    [AUDIT_ACTIONS.API_TOKEN_REVOKED, ['scopes', 'expiresAt']],
    [AUDIT_ACTIONS.TWO_FACTOR_ENABLED, ['twoFactorMethod']],
    [AUDIT_ACTIONS.TWO_FACTOR_DISABLED, ['twoFactorMethod']],
    [AUDIT_ACTIONS.TWO_FACTOR_RESET_BY_OPERATOR, ['twoFactorMethod']],
    [AUDIT_ACTIONS.PASSWORD_SET, []],
    [AUDIT_ACTIONS.PASSWORD_CHANGED, []],
    [AUDIT_ACTIONS.PASSWORD_RESET, []],
    [AUDIT_ACTIONS.REVIEWER_SETTINGS_CHANGED, ['enabled']],
    [AUDIT_ACTIONS.MEDIA_DELETED, []],
    [AUDIT_ACTIONS.MEDIA_REPLACED, []],
  ])('%s stores %j', (action, fields) => {
    expect(AUDIT_CHANGE_VALUE_FIELDS[action]).toEqual(fields);
  });
});

describe('auditChangesOf (SA-13)', () => {
  it('stores allowed values of changed fields only', () => {
    expect(
      auditChangesOf(
        AUDIT_ACTIONS.ACCOUNT_ROLE_CHANGED,
        { role: 'editor', status: 'active' },
        { role: 'admin', status: 'active' },
      ),
    ).toEqual([{ field: 'role', before: 'editor', after: 'admin' }]);
  });

  it('has before null on a create and after null on a delete', () => {
    expect(auditChangesOf(AUDIT_ACTIONS.ROLE_CREATED, null, { slug: 'qa', rank: 5 })).toEqual([
      { field: 'slug', before: null, after: 'qa' },
      { field: 'rank', before: null, after: 5 },
    ]);
    expect(auditChangesOf(AUDIT_ACTIONS.ROLE_DELETED, { slug: 'qa', rank: 5 }, null)).toEqual([
      { field: 'slug', before: 'qa', after: null },
      { field: 'rank', before: 5, after: null },
    ]);
  });

  it('redacts a field outside the action row but keeps its name', () => {
    expect(
      auditChangesOf(
        AUDIT_ACTIONS.ACCOUNT_UPDATED,
        { displayName: 'Old', email: 'a@x.test' },
        { displayName: 'New', email: 'a@x.test' },
      ),
    ).toEqual([{ field: 'displayName', before: AUDIT_REDACTED, after: AUDIT_REDACTED }]);
  });

  it('redacts a password change and never carries the value', () => {
    const result = auditChangesOf(
      AUDIT_ACTIONS.PASSWORD_CHANGED,
      { password: 'old-hash' },
      { password: 'new-hash' },
    );
    expect(result).toEqual([{ field: 'password', before: AUDIT_REDACTED, after: AUDIT_REDACTED }]);
    expect(JSON.stringify(result)).not.toContain('hash');
  });

  it('redacts every field of an action absent from the map', () => {
    expect(auditChangesOf('unknown.action', { role: 'a' }, { role: 'b' })).toEqual([
      { field: 'role', before: AUDIT_REDACTED, after: AUDIT_REDACTED },
    ]);
  });

  it('stores media changes as field names only', () => {
    expect(auditChangesOf(AUDIT_ACTIONS.MEDIA_DELETED, { filename: 'a.png' }, null)).toEqual([
      { field: 'filename', before: AUDIT_REDACTED, after: null },
    ]);
  });

  it('compares permission sets as sorted subject:action pairs', () => {
    expect(
      auditChangesOf(
        AUDIT_ACTIONS.ROLE_PERMISSIONS_REPLACED,
        { permissions: [{ subject: 'post', action: 'read' }] },
        {
          permissions: [
            { subject: 'post', action: 'update' },
            { subject: 'post', action: 'read' },
          ],
        },
      ),
    ).toEqual([
      { field: 'permissions', before: ['post:read'], after: ['post:read', 'post:update'] },
    ]);
  });

  it('writes nothing when the same set comes in another order', () => {
    expect(
      auditChangesOf(
        AUDIT_ACTIONS.API_TOKEN_UPDATED,
        { scopes: ['b:read', 'a:read'] },
        { scopes: ['a:read', 'b:read'] },
      ),
    ).toEqual([]);
  });

  it('shows a conditions or field-list change as redacted only', () => {
    expect(
      auditChangesOf(
        AUDIT_ACTIONS.ROLE_PERMISSIONS_REPLACED,
        { permissions: [{ subject: 'post', action: 'read', conditions: { own: true } }] },
        { permissions: [{ subject: 'post', action: 'read', conditions: { own: false } }] },
      ),
    ).toEqual([{ field: 'permissions.conditions', before: AUDIT_REDACTED, after: AUDIT_REDACTED }]);
  });

  it('shows a readable or writable field-list change as redacted only', () => {
    expect(
      auditChangesOf(
        AUDIT_ACTIONS.API_TOKEN_UPDATED,
        { scopes: [{ subject: 'post', action: 'read', readableFields: ['title'] }] },
        { scopes: [{ subject: 'post', action: 'read', readableFields: ['title', 'body'] }] },
      ),
    ).toEqual([{ field: 'scopes.conditions', before: AUDIT_REDACTED, after: AUDIT_REDACTED }]);
  });

  it('stores an expiry date as an ISO string', () => {
    expect(
      auditChangesOf(
        AUDIT_ACTIONS.API_TOKEN_UPDATED,
        { expiresAt: null },
        { expiresAt: new Date('2027-01-01T00:00:00.000Z') },
      ),
    ).toEqual([{ field: 'expiresAt', before: null, after: '2027-01-01T00:00:00.000Z' }]);
  });
});
