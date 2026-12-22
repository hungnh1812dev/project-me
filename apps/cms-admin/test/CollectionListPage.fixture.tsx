import { API_ENDPOINTS } from '@config/Api.endpoints';
import { contentListPath } from '@config/App.routes';
import { EN_TEXT } from '@config/locales/en';
import type { ContentType } from '@features/content-types';
import type { DocumentListItem } from '@features/content/api/Content.api';
import type { FakeHandler } from '@test/FakeApi.fixture';
import { createTestServices, renderApp, TEST_USER } from '@test/RenderApp.fixture';

export const { REFRESH, ME } = API_ENDPOINTS.AUTH;
export const { CONTENT_TYPES, DOCUMENTS, ROLES } = API_ENDPOINTS;
export const copy = EN_TEXT.content.collection;
export const bulk = EN_TEXT.content.bulk;
export const SLUG = 'post';

export function field(path: string, type: string, system = false) {
  return {
    path,
    type,
    system,
    component: false,
    repeatable: false,
    rootScalar: true,
    conditionKind: null,
    sensitive: false,
  };
}

export const POST_TYPE: ContentType = {
  slug: SLUG,
  displayName: 'Blog Post',
  kind: 'collection',
  draftAndPublish: true,
  fields: [
    field('title', 'string'),
    field('views', 'integer'),
    field('featured', 'boolean'),
    field('updatedAt', 'datetime', true),
  ],
};

export function row(n: number, overrides: Partial<DocumentListItem> = {}) {
  return {
    id: n,
    documentId: `doc_${n}`,
    version: n,
    updatedAt: '2026-10-01T10:00:00.000Z',
    values: { title: `Post ${n}`, views: n * 100, featured: n % 2 === 0 },
    ...overrides,
  };
}

export function page(rows: DocumentListItem[], pageNo = 1, total = rows.length) {
  return { data: rows, meta: { page: pageNo, pageSize: 20, total } };
}

export const typeHandler =
  (type: ContentType = POST_TYPE): FakeHandler =>
  () => ({ status: 200, data: type });

export async function open(
  handlers: Record<string, FakeHandler> = {},
  options: { role?: string; rolePermissions?: unknown[] } = {},
) {
  const user = { ...TEST_USER, role: options.role ?? 'owner' };
  const { api, services } = createTestServices({
    [`POST ${REFRESH}`]: () => ({ status: 200, data: { accessToken: 't1' } }),
    [`GET ${ME}`]: () => ({ status: 200, data: user }),
    [`GET ${ROLES.LIST}`]: () => ({
      status: 200,
      data: {
        data:
          options.role === undefined
            ? []
            : [
                {
                  id: 'r1',
                  slug: options.role,
                  name: options.role,
                  isSystem: false,
                  accountCount: 1,
                  manageable: false,
                  permissions: options.rolePermissions ?? [],
                },
              ],
      },
    }),
    [`GET ${CONTENT_TYPES.ONE(SLUG)}`]: typeHandler(),
    ...handlers,
  });
  await services.session.restore();
  renderApp(services, contentListPath(SLUG));
  return { api };
}

export function bodyOf(call: { data?: unknown } | undefined): {
  atomic: boolean;
  items: Record<string, unknown>[];
} {
  return JSON.parse(String(call?.data)) as {
    atomic: boolean;
    items: Record<string, unknown>[];
  };
}

export const LIST_KEY = `GET ${DOCUMENTS.COLLECTION.BY_SLUG(SLUG)}`;
export const rows5 = [1, 2, 3, 4, 5].map((n) => row(n));
