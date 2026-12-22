import { API_ENDPOINTS } from '@config/Api.endpoints';
import { rolePermissionsPath } from '@config/App.routes';
import type { Role } from '@features/access/api/Access.api';
import { createTestServices, renderApp, TEST_USER } from '@test/RenderApp.fixture';
import { screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const ROLE_ID = 'role_editor';

const editorRole: Role = {
  id: ROLE_ID,
  slug: 'editor',
  name: 'Editor',
  rank: 40,
  isSystem: false,
  accountCount: 1,
  manageable: true,
  permissions: [],
};

const editorUser = {
  ...TEST_USER,
  id: 'acc_editor',
  role: 'editor',
  permissions: ['roles:read', 'roles:update'],
  rolePermissions: [
    { subject: 'roles', action: 'read', writableFields: null },
    { subject: 'roles', action: 'update', writableFields: null },
    { subject: 'accounts', action: 'read', writableFields: null },
  ],
};

function build() {
  let meCalls = 0;
  const built = createTestServices({
    [`POST ${API_ENDPOINTS.AUTH.REFRESH}`]: () => ({ status: 200, data: { accessToken: 't1' } }),
    [`GET ${API_ENDPOINTS.AUTH.ME}`]: () => {
      meCalls += 1;
      return { status: 200, data: editorUser };
    },
    [`GET ${API_ENDPOINTS.ROLES.LIST}`]: () => ({ status: 200, data: { data: [editorRole] } }),
    [`GET ${API_ENDPOINTS.CONTENT_TYPES.LIST}`]: () => ({ status: 200, data: { data: [] } }),
    [`PUT ${API_ENDPOINTS.ROLES.PERMISSIONS(ROLE_ID)}`]: () => ({
      status: 200,
      data: editorRole,
    }),
  });
  return { ...built, meCalls: () => meCalls };
}

describe('RolePermissionsPage', () => {
  it('re-reads the session user after the caller saves its own role', async () => {
    const { services, meCalls } = build();
    await services.session.restore();
    expect(meCalls()).toBe(1);
    renderApp(services, rolePermissionsPath(ROLE_ID));

    await userEvent.click(await screen.findByRole('checkbox', { name: /read.*accounts/i }));
    await userEvent.click(screen.getByRole('button', { name: 'Save permissions' }));

    await waitFor(() => {
      expect(meCalls()).toBe(2);
    });
  });
});
