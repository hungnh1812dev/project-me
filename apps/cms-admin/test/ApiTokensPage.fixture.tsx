import { API_ENDPOINTS } from '@config/Api.endpoints';
import { APP_ROUTES } from '@config/App.routes';
import { EN_TEXT } from '@config/locales/en';
import type { ApiToken, PermissionRow, Role } from '@features/access/api/Access.api';
import type { CurrentUser } from '@features/auth/session/store/Auth.slice';
import type { ContentType } from '@features/content-types';
import type { FakeHandler } from '@test/FakeApi.fixture';
import { createTestServices, renderApp, TEST_USER } from '@test/RenderApp.fixture';

export const { REFRESH, ME } = API_ENDPOINTS.AUTH;
export const { API_TOKENS, ROLES, CONTENT_TYPES } = API_ENDPOINTS;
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
  ...ownerRole,
  id: 'role_admin',
  slug: 'admin',
  name: 'Admin',
  rank: 80,
  manageable: true,
  permissions: rows(
    ['api_tokens', 'read'],
    ['api_tokens', 'create'],
    ['api_tokens', 'update'],
    ['article', 'read'],
    ['article', 'update'],
  ),
};
export const readOnlyRole: Role = {
  ...adminRole,
  id: 'role_viewer',
  slug: 'viewer',
  name: 'Viewer',
  rank: 40,
  permissions: rows(['api_tokens', 'read']),
};

export const field = (path: string) => ({
  path,
  type: 'text',
  system: false,
  component: false,
  repeatable: false,
  rootScalar: true,
  conditionKind: 'string',
  sensitive: false,
});
export const article: ContentType = {
  slug: 'article',
  displayName: 'Article',
  kind: 'collection',
  draftAndPublish: true,
  fields: [field('title'), field('body')],
};
export const page: ContentType = { ...article, slug: 'page' };

export const RAW_TOKEN = `ak_live_${'A'.repeat(43)}`;

export function token(overrides: Partial<ApiToken>): ApiToken {
  return {
    id: 'tok_build',
    name: 'Website build',
    tokenPrefix: 'ak_live_AAAA',
    scope: {
      permissions: [{ subject: 'article', action: 'read', readableFields: ['title'] }],
    },
    status: 'active',
    expiresAt: null,
    lastUsedAt: null,
    revokedAt: null,
    createdAt: '2026-10-01T00:00:00.000Z',
    createdBy: { id: 'acc_admin', displayName: 'Admin Person' },
    ...overrides,
  };
}

export const build = token({});
export const adminUser: CurrentUser = { ...TEST_USER, id: 'acc_admin', role: 'admin' };
export const viewerUser: CurrentUser = { ...TEST_USER, id: 'acc_v', role: 'viewer' };

export function listBody(list: ApiToken[], pageNo = 1, total = list.length) {
  return { data: list, meta: { page: pageNo, pageSize: 20, total } };
}

const roles = [ownerRole, adminRole, readOnlyRole];

export async function open(user: CurrentUser, handlers: Record<string, FakeHandler> = {}) {
  const { api, services } = createTestServices({
    [`POST ${REFRESH}`]: () => ({ status: 200, data: { accessToken: 't1' } }),
    [`GET ${ME}`]: () => ({
      status: 200,
      data: {
        ...user,
        rolePermissions: roles.find((role) => role.slug === user.role)?.permissions ?? [],
      },
    }),
    [`GET ${ROLES.LIST}`]: () => ({
      status: 200,
      data: { data: roles },
    }),
    [`GET ${CONTENT_TYPES.LIST}`]: () => ({
      status: 200,
      data: { data: [article, page] },
    }),
    ...handlers,
  });
  await services.session.restore();
  renderApp(services, APP_ROUTES.API_TOKENS);
  return { api };
}

export const listHandler: FakeHandler = () => ({
  status: 200,
  data: listBody([build]),
});
