import { executeGraphql } from '@/apis/server/graphql/Graphql.server';
import { NOT_FOUND_PAGE_MOCK } from '@/apis/server/graphql/mocks/NotFoundPage.mock';
import { API_ERROR_CODES, API_ERROR_SOURCES, WebApiError } from '@/apis/WebApi.errors';

import { NOT_FOUND_PAGE_QUERY } from './NotFoundPage.graphql';
import { loadNotFoundText } from './NotFoundPage.server';

vi.mock('../../apis/server/graphql/Graphql.server', () => ({
  executeGraphql: vi.fn<typeof executeGraphql>(),
  requireRootField: () => (data: unknown) => data,
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe('loadNotFoundText', () => {
  it('asks its query with its mock key', async () => {
    vi.mocked(executeGraphql).mockResolvedValue(NOT_FOUND_PAGE_MOCK);
    await loadNotFoundText();
    expect(executeGraphql).toHaveBeenCalledWith(
      NOT_FOUND_PAGE_QUERY,
      expect.objectContaining({ mock: 'not-found-page' }),
    );
  });

  it('returns the text', async () => {
    vi.mocked(executeGraphql).mockResolvedValue(NOT_FOUND_PAGE_MOCK);
    await expect(loadNotFoundText()).resolves.toEqual(NOT_FOUND_PAGE_MOCK.notFoundText);
  });

  it('sanitizes the description and keeps the allowed markup', async () => {
    vi.mocked(executeGraphql).mockResolvedValue({
      notFoundText: {
        title: 'Gone',
        description:
          '<p>Hi <strong>there</strong> <a href="https://example.com">link</a></p><script>alert(1)</script><img src=x onerror=alert(1)>',
      },
    });
    const text = await loadNotFoundText();
    expect(text?.title).toBe('Gone');
    expect(text?.description).toContain('<strong>there</strong>');
    expect(text?.description).not.toMatch(/script|onerror|alert/);
  });

  it('returns null when nothing is left of the description', async () => {
    vi.mocked(executeGraphql).mockResolvedValue({
      notFoundText: { title: 'Gone', description: '<script>alert(1)</script>' },
    });
    await expect(loadNotFoundText()).resolves.toBeNull();
  });

  it('returns null when the read failed', async () => {
    vi.mocked(executeGraphql).mockRejectedValue(
      new WebApiError({
        source: API_ERROR_SOURCES.CMS_API_GRAPHQL,
        errorCode: API_ERROR_CODES.GRAPHQL.NO_DATA,
      }),
    );
    await expect(loadNotFoundText()).resolves.toBeNull();
  });

  it('does not hide an unexpected error', async () => {
    vi.mocked(executeGraphql).mockRejectedValue(new TypeError('bug'));
    await expect(loadNotFoundText()).rejects.toThrow(TypeError);
  });
});
