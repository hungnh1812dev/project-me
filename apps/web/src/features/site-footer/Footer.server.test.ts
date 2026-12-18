import { executeGraphql } from '@/apis/server/graphql/Graphql.server';
import { FOOTER_MOCK } from '@/apis/server/graphql/mocks/Footer.mock';
import { API_ERROR_CODES, API_ERROR_SOURCES, WebApiError } from '@/apis/WebApi.errors';

import { FOOTER_QUERY } from './Footer.graphql';
import { loadFooter } from './Footer.server';

vi.mock('../../apis/server/graphql/Graphql.server', () => ({
  executeGraphql: vi.fn<typeof executeGraphql>(),
  requireRootField: () => (data: unknown) => data,
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe('loadFooter', () => {
  it('asks its query with its mock key', async () => {
    vi.mocked(executeGraphql).mockResolvedValue(FOOTER_MOCK);
    await loadFooter();
    expect(executeGraphql).toHaveBeenCalledWith(
      FOOTER_QUERY,
      expect.objectContaining({ mock: 'footer' }),
    );
  });

  it('returns the text', async () => {
    vi.mocked(executeGraphql).mockResolvedValue(FOOTER_MOCK);
    await expect(loadFooter()).resolves.toEqual(FOOTER_MOCK.footerText);
  });

  it('passes the stored description on unchanged', async () => {
    const description = '<p>Hi <strong>there</strong></p><script>alert(1)</script>';
    vi.mocked(executeGraphql).mockResolvedValue({
      footerText: { ...FOOTER_MOCK.footerText, description },
    });
    expect((await loadFooter())?.description).toBe(description);
  });

  it.each(['', '   ', '<script>alert(1)</script>'])(
    'counts the description %j as no text',
    async (description) => {
      vi.mocked(executeGraphql).mockResolvedValue({
        footerText: { ...FOOTER_MOCK.footerText, description },
      });
      expect((await loadFooter())?.description).toBeNull();
    },
  );

  it('returns null when the read failed', async () => {
    vi.mocked(executeGraphql).mockRejectedValue(
      new WebApiError({
        source: API_ERROR_SOURCES.CMS_API_GRAPHQL,
        errorCode: API_ERROR_CODES.GRAPHQL.NO_DATA,
      }),
    );
    await expect(loadFooter()).resolves.toBeNull();
  });

  it('does not hide an unexpected error', async () => {
    vi.mocked(executeGraphql).mockRejectedValue(new TypeError('bug'));
    await expect(loadFooter()).rejects.toThrow(TypeError);
  });
});
