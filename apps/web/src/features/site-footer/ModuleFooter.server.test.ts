import { executeGraphql } from '@/apis/server/graphql/Graphql.server';
import { MODULE_FOOTER_MOCK } from '@/apis/server/graphql/mocks/ModuleFooter.mock';
import { API_ERROR_CODES, API_ERROR_SOURCES, WebApiError } from '@/apis/WebApi.errors';

import { MODULE_FOOTER_QUERY } from './ModuleFooter.graphql';
import { loadModuleFooter } from './ModuleFooter.server';

vi.mock('../../apis/server/graphql/Graphql.server', () => ({
  executeGraphql: vi.fn<typeof executeGraphql>(),
  requireRootField: () => (data: unknown) => data,
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe('loadModuleFooter', () => {
  it('asks its query with its mock key', async () => {
    vi.mocked(executeGraphql).mockResolvedValue(MODULE_FOOTER_MOCK);
    await loadModuleFooter();
    expect(executeGraphql).toHaveBeenCalledWith(
      MODULE_FOOTER_QUERY,
      expect.objectContaining({ mock: 'module-footer' }),
    );
  });

  it('returns the text', async () => {
    vi.mocked(executeGraphql).mockResolvedValue(MODULE_FOOTER_MOCK);
    await expect(loadModuleFooter()).resolves.toEqual(MODULE_FOOTER_MOCK.footerText);
  });

  it('returns null when the read failed', async () => {
    vi.mocked(executeGraphql).mockRejectedValue(
      new WebApiError({
        source: API_ERROR_SOURCES.CMS_API_GRAPHQL,
        errorCode: API_ERROR_CODES.GRAPHQL.NO_DATA,
      }),
    );
    await expect(loadModuleFooter()).resolves.toBeNull();
  });

  it('does not hide an unexpected error', async () => {
    vi.mocked(executeGraphql).mockRejectedValue(new TypeError('bug'));
    await expect(loadModuleFooter()).rejects.toThrow(TypeError);
  });
});
