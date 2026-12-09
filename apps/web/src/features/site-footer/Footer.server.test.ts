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

  it('sanitizes the description and keeps the allowed markup', async () => {
    vi.mocked(executeGraphql).mockResolvedValue({
      footerText: {
        ...FOOTER_MOCK.footerText,
        description:
          '<p>Hi <strong>there</strong> <a href="https://example.com">link</a></p><script>alert(1)</script><img src=x onerror=alert(1)>',
      },
    });
    const text = await loadFooter();
    expect(text?.description).toContain('<strong>there</strong>');
    expect(text?.description).toContain('<a href="https://example.com"');
    expect(text?.description).not.toMatch(/script|onerror|alert/);
  });

  it('keeps a plain-text description', async () => {
    vi.mocked(executeGraphql).mockResolvedValue(FOOTER_MOCK);
    expect((await loadFooter())?.description).toBe(FOOTER_MOCK.footerText.description);
  });

  it('counts a description with nothing left after sanitizing as no text', async () => {
    vi.mocked(executeGraphql).mockResolvedValue({
      footerText: { ...FOOTER_MOCK.footerText, description: '<script>alert(1)</script>' },
    });
    expect((await loadFooter())?.description).toBeNull();
  });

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
