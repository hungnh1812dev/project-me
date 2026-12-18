import { API_ENDPOINTS } from '@config/Api.endpoints';
import { EN_TEXT } from '@config/locales/en';
import type { Account, PermissionRow, Role } from '@features/access/api/Access.api';
import type { CurrentUser } from '@features/auth/session/store/Auth.slice';
import type { ContentType } from '@features/content-types';
import type { FakeHandler } from '@test/FakeApi.fixture';
import { createTestServices, renderApp, TEST_USER } from '@test/RenderApp.fixture';

export const { REFRESH, ME } = API_ENDPOINTS.AUTH;
export const { ACCOUNTS, ROLES, CONTENT_TYPES } = API_ENDPOINTS;
export const copy = EN_TEXT.access;

export function rows(...specs: [string, PermissionRow['action']][]): PermissionRow[] {
  return specs.map(([subject, action]) => ({
    subject,
    action,
    readableFields: null,
    writableFields: null,
    conditions: null,
  }));
}

export const ownerRole: Role = {
  id: 'role_owner',
  slug: 'owner',
  name: 'Owner',
  rank: 100,
  isSystem: true,
  accountCount: 1,
  manageable: false,
  permissions: [],
};
export const adminRole: Role = {
  id: 'role_admin',
  slug: 'admin',
  name: 'Admin',
  rank: 80,
  isSystem: true,
  accountCount: 1,
  manageable: true,
  permissions: rows(['accounts', 'read'], ['roles', 'read'], ['article', 'read']),
};
export const editorRole: Role = {
  id: 'role_editor',
  slug: 'editor',
  name: 'Editor',
  rank: 50,
  isSystem: true,
  accountCount: 2,
  manageable: true,
  permissions: rows(['article', 'read']),
};
export const reviewerRole: Role = {
  id: 'role_reviewer',
  slug: 'reviewer',
  name: 'Reviewer',
  rank: 20,
  isSystem: true,
  accountCount: 0,
  manageable: true,
  permissions: [],
};

export const article: ContentType = {
  slug: 'article',
  displayName: 'Article',
  kind: 'collection',
  draftAndPublish: true,
  fields: [
    {
      path: 'title',
      type: 'text',
      system: false,
      component: false,
      repeatable: false,
      rootScalar: true,
      conditionKind: 'string',
      sensitive: false,
    },
    {
      path: 'email',
      type: 'text',
      system: false,
      component: false,
      repeatable: false,
      rootScalar: true,
      conditionKind: 'string',
      sensitive: true,
    },
  ],
};

export function account(overrides: Partial<Account>): Account {
  return {
    id: 'acc_x',
    email: 'x@domain.localhost',
    displayName: 'X',
    status: 'active',
    twoFactorEnabled: false,
    twoFactorMethod: null,
    role: { id: editorRole.id, slug: 'editor', name: 'Editor', rank: 50 },
    createdAt: '2026-10-01T00:00:00.000Z',
    manageable: true,
    ...overrides,
  };
}

export const linh = account({
  id: 'acc_linh',
  email: 'linh@domain.localhost',
  displayName: 'Linh Pham',
});

export async function open(
  route: string,
  user: CurrentUser,
  handlers: Record<string, FakeHandler> = {},
) {
  const { api, services } = createTestServices({
    [`POST ${REFRESH}`]: () => ({ status: 200, data: { accessToken: 't1' } }),
    [`GET ${ME}`]: () => ({ status: 200, data: user }),
    [`GET ${ROLES.LIST}`]: () => ({
      status: 200,
      data: { data: [ownerRole, adminRole, editorRole, reviewerRole] },
    }),
    [`GET ${CONTENT_TYPES.LIST}`]: () => ({
      status: 200,
      data: { data: [article] },
    }),
    ...handlers,
  });
  await services.session.restore();
  renderApp(services, route);
  return { api, services };
}

export function accountsBody(list: Account[], page = 1, total = list.length) {
  return { data: list, meta: { page, pageSize: 20, total } };
}

export const adminUser: CurrentUser = { ...TEST_USER, id: 'acc_admin', role: 'admin' };
