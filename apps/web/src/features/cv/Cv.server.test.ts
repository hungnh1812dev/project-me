import { executeGraphql } from '@/apis/server/graphql/Graphql.server';
import { PAGE_CV_MOCK } from '@/apis/server/graphql/mocks/PageCv.mock';

import { CV_COMMON_TEXT_QUERY } from './Cv.graphql';
import { CV_ROBOTS_METADATA, loadCvPageText, parseCvDocumentId } from './Cv.server';

vi.mock('server-only', () => ({}));
vi.mock('react', async (importOriginal) => ({
  ...(await importOriginal<typeof import('react')>()),
  cache: <T>(fn: T) => fn,
}));
vi.mock('@/apis/server/graphql/Graphql.server', () => ({
  executeGraphql: vi.fn<() => Promise<unknown>>(),
  requireRootField: vi.fn<() => undefined>(),
}));

const DOCUMENT_ID = '3f6c1a52-9d4e-4b7a-8c21-5e0a7d9b1f34';

describe('parseCvDocumentId', () => {
  it('returns a UUID as is and anything else as null', () => {
    expect(parseCvDocumentId(DOCUMENT_ID)).toBe(DOCUMENT_ID);
    expect(parseCvDocumentId('mock-page-cv')).toBeNull();
    expect(parseCvDocumentId(`${DOCUMENT_ID} `)).toBeNull();
    expect(parseCvDocumentId(undefined)).toBeNull();
  });
});

describe('CV_ROBOTS_METADATA', () => {
  it('keeps crawlers and archives out', () => {
    expect(CV_ROBOTS_METADATA).toEqual({
      robots: { index: false, follow: false, noarchive: true, nosnippet: true },
    });
  });
});

describe('loadCvPageText', () => {
  it('reads the labels with their mock key and sanitizes noCvText', async () => {
    vi.mocked(executeGraphql).mockResolvedValue({
      cvCommonText: { ...PAGE_CV_MOCK.cvCommonText, noCvText: '<p>none</p><script>x()</script>' },
    });
    const { text } = await loadCvPageText();
    expect(vi.mocked(executeGraphql).mock.lastCall).toMatchObject([
      CV_COMMON_TEXT_QUERY,
      { mock: 'cv-common-text' },
    ]);
    expect(text?.noCvText).toBe('<p>none</p>');
    expect(text?.print).toBe(PAGE_CV_MOCK.cvCommonText.print);
  });

  it('leaves noCvText null when the field is missing', async () => {
    vi.mocked(executeGraphql).mockResolvedValue({
      cvCommonText: { ...PAGE_CV_MOCK.cvCommonText, noCvText: null },
    });
    expect((await loadCvPageText()).text?.noCvText).toBeNull();
  });

  it('answers null text when the read fails', async () => {
    vi.mocked(executeGraphql).mockRejectedValue(new Error('down'));
    expect(await loadCvPageText()).toEqual({ text: null });
  });
});
