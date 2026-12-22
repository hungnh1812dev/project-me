import { API_ENDPOINTS } from '@config/Api.endpoints';
import { createTestServices, renderInApp, TEST_USER } from '@test/RenderApp.fixture';
import { screen } from '@testing-library/react';

import type { OwnRolePermission } from '../auth';
import { callerAccessOf, reviewerAccessOf, useCallerAccess } from './useCallerAccess';

const admin: OwnRolePermission[] = [{ subject: 'accounts', action: 'read', writableFields: null }];

describe('callerAccessOf', () => {
  it('lets the owner do everything', () => {
    expect(callerAccessOf('owner', []).can('roles', 'delete')).toBe(true);
  });
  it('derives actions from the own role rows', () => {
    const access = callerAccessOf('admin', admin);
    expect(access.can('accounts', 'read')).toBe(true);
    expect(access.can('accounts', 'create')).toBe(false);
    expect(access.can('roles', 'read')).toBe(false);
  });
  it('allows nothing without rows', () => {
    expect(callerAccessOf('admin', []).can('accounts', 'read')).toBe(false);
  });
});

describe('callerAccessOf canWriteEveryField', () => {
  const rowsWith = (
    ...rows: { subject: string; action?: 'update' | 'read'; fields: string[] | null }[]
  ): OwnRolePermission[] =>
    rows.map((row) => ({
      subject: row.subject,
      action: row.action ?? 'update',
      writableFields: row.fields,
    }));
  const check = (rows: OwnRolePermission[], names: string[]) =>
    callerAccessOf('editor', rows).canWriteEveryField('article', names);

  it('is true for the owner', () => {
    expect(callerAccessOf('owner', []).canWriteEveryField('article', ['a'])).toBe(true);
  });
  it('is true when writableFields is null', () => {
    expect(check(rowsWith({ subject: 'article', fields: null }), ['a', 'b'])).toBe(true);
  });
  it('is true when the list names every field', () => {
    expect(check(rowsWith({ subject: 'article', fields: ['a', 'b', 'c'] }), ['a', 'b'])).toBe(true);
  });
  it('is false when the list misses a field', () => {
    expect(check(rowsWith({ subject: 'article', fields: ['a'] }), ['a', 'b'])).toBe(false);
  });
  it('is false when the list holds only nested paths', () => {
    expect(check(rowsWith({ subject: 'article', fields: ['a.title'] }), ['a'])).toBe(false);
  });
  it('uses a content wildcard row', () => {
    expect(check(rowsWith({ subject: '*', fields: null }), ['a'])).toBe(true);
    expect(check(rowsWith({ subject: '*', fields: ['a'] }), ['a'])).toBe(true);
  });
  it('combines the type row and the wildcard row', () => {
    const rows = rowsWith({ subject: 'article', fields: ['a'] }, { subject: '*', fields: ['b'] });
    expect(check(rows, ['a', 'b'])).toBe(true);
  });
  it('is false without an update row', () => {
    expect(check(rowsWith({ subject: 'article', action: 'read', fields: null }), ['a'])).toBe(
      false,
    );
    expect(check(rowsWith({ subject: 'other', fields: null }), ['a'])).toBe(false);
  });
});

describe('reviewerAccessOf', () => {
  const access = reviewerAccessOf(['media', 'roles']);
  it('reads only the subjects the grant names', () => {
    expect(access.can('media', 'read')).toBe(true);
    expect(access.can('accounts', 'read')).toBe(false);
  });
  it('never allows another action, even on a readable subject', () => {
    for (const action of ['create', 'update', 'delete'] as const) {
      expect(access.can('media', action)).toBe(false);
    }
    expect(access.canWriteEveryField('media', ['a'])).toBe(false);
    expect(access.isOwner).toBe(false);
  });
});

describe('useCallerAccess', () => {
  function Probe() {
    const access = useCallerAccess();
    return <p>{access.isReady ? `ready ${String(access.can('accounts', 'read'))}` : 'loading'}</p>;
  }

  it('reads the own rights from the session user and sends no GET /roles', async () => {
    const { services, api } = createTestServices({
      [`POST ${API_ENDPOINTS.AUTH.REFRESH}`]: () => ({ status: 200, data: { accessToken: 't1' } }),
      [`GET ${API_ENDPOINTS.AUTH.ME}`]: () => ({
        status: 200,
        data: { ...TEST_USER, role: 'editor', rolePermissions: admin },
      }),
    });
    await services.session.restore();
    renderInApp(services, <Probe />);

    expect(await screen.findByText('ready true')).toBeInTheDocument();
    expect(api.callsTo(`GET ${API_ENDPOINTS.ROLES.LIST}`)).toHaveLength(0);
  });
});
