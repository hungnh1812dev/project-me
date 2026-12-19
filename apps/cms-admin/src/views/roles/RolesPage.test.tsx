import { API_ENDPOINTS } from '@config/Api.endpoints';
import { APP_ROUTES } from '@config/App.routes';
import type { Role } from '@features/access/api/Access.api';
import {
  createTestServices,
  renderApp,
  reviewerPassHandlers,
  startReviewerSession,
  TEST_USER,
} from '@test/RenderApp.fixture';
import { screen } from '@testing-library/react';

const adminRole: Role = {
  id: 'role_admin',
  slug: 'admin',
  name: 'Admin',
  rank: 80,
  isSystem: true,
  accountCount: 2,
  manageable: true,
  permissions: [],
};

function listRoles() {
  return {
    [`GET ${API_ENDPOINTS.ROLES.LIST}`]: () => ({ status: 200, data: { data: [adminRole] } }),
  };
}

describe('RolesPage', () => {
  it('links a role row to its matrix for an account', async () => {
    const { services } = createTestServices({
      ...listRoles(),
      [`POST ${API_ENDPOINTS.AUTH.REFRESH}`]: () => ({ status: 200, data: { accessToken: 't1' } }),
      [`GET ${API_ENDPOINTS.AUTH.ME}`]: () => ({ status: 200, data: TEST_USER }),
    });
    await services.session.restore();
    renderApp(services, APP_ROUTES.ROLES);

    expect(await screen.findByRole('link', { name: 'Permissions of Admin' })).toHaveAttribute(
      'href',
      '/roles/role_admin',
    );
  });

  it('shows a reviewer the roles without a link or action, and asks nothing for its own rights', async () => {
    const { services, api } = createTestServices({
      ...listRoles(),
      ...reviewerPassHandlers(['roles']),
    });
    startReviewerSession(services, ['roles']);
    renderApp(services, APP_ROUTES.ROLES);

    expect(await screen.findByText('Admin')).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Permissions of Admin' })).not.toBeInTheDocument();
    expect(api.callsTo(`GET ${API_ENDPOINTS.ROLES.LIST}`)).toHaveLength(1);
    expect(screen.queryByRole('columnheader', { name: 'Accounts' })).not.toBeInTheDocument();
  });
});
