import { API_ENDPOINTS } from '@config/Api.endpoints';
import { APP_ROUTES } from '@config/App.routes';
import { EN_TEXT } from '@config/locales/en';
import type { Role } from '@features/access/api/Access.api';
import type { CurrentUser } from '@features/auth/session/store/Auth.slice';
import type { DefinitionValidation } from '@features/content-types';
import type { FakeHandler } from '@test/FakeApi.fixture';
import { createTestServices, renderApp, TEST_USER } from '@test/RenderApp.fixture';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

export const { REFRESH, ME } = API_ENDPOINTS.AUTH;
export const VALIDATE = `POST ${API_ENDPOINTS.CONTENT_TYPES.VALIDATE}`;
export const copy = EN_TEXT.schemaBuilder;
export const SLUG_ERROR = 'Slug must not be empty';

export const adminRole: Role = {
  id: 'role_admin',
  slug: 'admin',
  name: 'Admin',
  rank: 80,
  isSystem: true,
  accountCount: 1,
  manageable: true,
  permissions: [],
};
export const admin: CurrentUser = { ...TEST_USER, id: 'acc_a', role: 'admin' };

export const VALID: DefinitionValidation = { valid: true, errors: [] };
export const SLUG_INVALID: DefinitionValidation = {
  valid: false,
  errors: [{ path: ['slug'], rule: 'slug-format', message: SLUG_ERROR }],
};

export async function open(
  user: CurrentUser,
  validate: FakeHandler = () => ({ status: 200, data: VALID }),
  extra: Record<string, FakeHandler> = {},
) {
  const { api, services } = createTestServices({
    [`POST ${REFRESH}`]: () => ({ status: 200, data: { accessToken: 't1' } }),
    [`GET ${ME}`]: () => ({ status: 200, data: user }),
    [`GET ${API_ENDPOINTS.ROLES.LIST}`]: () => ({ status: 200, data: { data: [adminRole] } }),
    [VALIDATE]: validate,
    ...extra,
  });
  await services.session.restore();
  renderApp(services, APP_ROUTES.SCHEMA_BUILDER);
  return { api };
}

export const startNew = async () =>
  userEvent.click(await screen.findByRole('button', { name: copy.start.newType }));

export const lastRequest = (api: Awaited<ReturnType<typeof open>>['api']) =>
  JSON.parse(String(api.callsTo(VALIDATE).at(-1)?.data)) as {
    definition: Record<string, unknown>;
    mode: string;
  };
