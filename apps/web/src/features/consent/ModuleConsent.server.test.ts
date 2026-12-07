import { executeGraphql } from '@/apis/server/graphql/Graphql.server';
import { MODULE_CONSENT_MOCK } from '@/apis/server/graphql/mocks/ModuleConsent.mock';
import { API_ERROR_CODES, API_ERROR_SOURCES, WebApiError } from '@/apis/WebApi.errors';

import { MODULE_CONSENT_QUERY } from './ModuleConsent.graphql';
import { loadModuleConsent } from './ModuleConsent.server';

vi.mock('../../apis/server/graphql/Graphql.server', () => ({
  executeGraphql: vi.fn<typeof executeGraphql>(),
  requireRootField: () => (data: unknown) => data,
}));

beforeEach(() => {
  vi.clearAllMocks();
});

describe('loadModuleConsent', () => {
  it('asks its query with its mock key', async () => {
    vi.mocked(executeGraphql).mockResolvedValue(MODULE_CONSENT_MOCK);
    await loadModuleConsent();
    expect(executeGraphql).toHaveBeenCalledWith(
      MODULE_CONSENT_QUERY,
      expect.objectContaining({ mock: 'module-consent' }),
    );
  });

  it('returns the text', async () => {
    vi.mocked(executeGraphql).mockResolvedValue(MODULE_CONSENT_MOCK);
    await expect(loadModuleConsent()).resolves.toEqual(MODULE_CONSENT_MOCK.consentText);
  });

  it('returns null when the read failed', async () => {
    vi.mocked(executeGraphql).mockRejectedValue(
      new WebApiError({
        source: API_ERROR_SOURCES.CMS_API_GRAPHQL,
        errorCode: API_ERROR_CODES.GRAPHQL.NO_DATA,
      }),
    );
    await expect(loadModuleConsent()).resolves.toBeNull();
  });

  it('returns null when a field is empty', async () => {
    vi.mocked(executeGraphql).mockResolvedValue({
      consentText: { ...MODULE_CONSENT_MOCK.consentText, reject: '' },
    });
    await expect(loadModuleConsent()).resolves.toBeNull();
  });

  it('does not hide an unexpected error', async () => {
    vi.mocked(executeGraphql).mockRejectedValue(new TypeError('bug'));
    await expect(loadModuleConsent()).rejects.toThrow(TypeError);
  });
});
