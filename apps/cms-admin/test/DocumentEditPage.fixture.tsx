import { API_ENDPOINTS } from '@config/Api.endpoints';
import { EN_TEXT } from '@config/locales/en';
import { CV_PAGE_TYPE } from '@test/CvPage.fixture';
import type { FakeHandler } from '@test/FakeApi.fixture';
import { createTestServices, renderApp, TEST_USER } from '@test/RenderApp.fixture';

export const { REFRESH, ME } = API_ENDPOINTS.AUTH;
export const { CONTENT_TYPES, DOCUMENTS, ROLES } = API_ENDPOINTS;
export const copy = EN_TEXT.content;
export const SLUG = 'cv-page';
export const DOC_ID = 'doc_1';
export const UID_SKILL = '00000000-0000-4000-8000-00000000000a';

export const typeHandler: FakeHandler = () => ({ status: 200, data: CV_PAGE_TYPE });

export function draft(overrides: Record<string, unknown> = {}) {
  return {
    documentId: DOC_ID,
    version: 3,
    values: {
      position: 'Engineer',
      isMain: false,
      name: 'Acme',
      summary: '<p>Hi</p>',
    },
    components: {
      skills: [
        {
          componentUid: UID_SKILL,
          values: { level: 'Senior', skill: 'React' },
          components: {},
        },
      ],
    },
    _maskedFields: [] as string[],
    ...overrides,
  };
}

export async function open(route: string, handlers: Record<string, FakeHandler> = {}) {
  const { api, services } = createTestServices({
    [`POST ${REFRESH}`]: () => ({ status: 200, data: { accessToken: 't1' } }),
    [`GET ${ME}`]: () => ({ status: 200, data: TEST_USER }),
    [`GET ${ROLES.LIST}`]: () => ({ status: 200, data: { data: [] } }),
    [`GET ${CONTENT_TYPES.ONE(SLUG)}`]: typeHandler,
    ...handlers,
  });
  await services.session.restore();
  renderApp(services, route);
  return { api, services };
}

export function bodyOf(call: { data?: unknown } | undefined): Record<string, unknown> {
  return JSON.parse(String(call?.data)) as Record<string, unknown>;
}
