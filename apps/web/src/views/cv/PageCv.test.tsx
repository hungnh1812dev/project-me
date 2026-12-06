import { notFound } from 'next/navigation';
import { render, screen } from '@testing-library/react';

import { PAGE_CV_MOCK } from '@/apis/server/graphql/mocks/PageCv.mock';
import { isOwnerViewingCv, loadCvPageText } from '@/features/cv/Cv.server';
import { fakeApi, Wrapper } from '@/features/session/Session.fixture';

import PageCv from './PageCv';

vi.mock('server-only', () => ({}));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ refresh: vi.fn<() => void>() }),
  notFound: vi.fn<() => never>(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
}));
vi.mock('@/features/cv/Cv.server', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/cv/Cv.server')>()),
  isOwnerViewingCv: vi.fn<typeof isOwnerViewingCv>(),
  loadCvPageText: vi.fn<typeof loadCvPageText>(),
}));

const DOCUMENT_ID = '3f6c1a52-9d4e-4b7a-8c21-5e0a7d9b1f34';
const routeOf = (documentId: string) => ({ params: Promise.resolve({ documentId }) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(isOwnerViewingCv).mockResolvedValue(true);
  vi.mocked(loadCvPageText).mockResolvedValue({
    text: PAGE_CV_MOCK.cvCommonText.text,
    notFoundText: null,
  });
});

describe('PageCv for the owner', () => {
  it('renders the shell with the labels and no CV data in the HTML', async () => {
    const { container } = render(
      <Wrapper api={fakeApi()}>{await PageCv(routeOf(DOCUMENT_ID))}</Wrapper>,
    );
    expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'true');
    expect(container).not.toHaveTextContent(PAGE_CV_MOCK.pageCvA.name ?? 'no-name');
    expect(notFound).not.toHaveBeenCalled();
  });
});

describe('PageCv not-found', () => {
  it('is the not-found page for a session that is not the owner, with no text read', async () => {
    vi.mocked(isOwnerViewingCv).mockResolvedValue(false);
    await expect(PageCv(routeOf(DOCUMENT_ID))).rejects.toThrow('NEXT_NOT_FOUND');
    expect(loadCvPageText).not.toHaveBeenCalled();
  });

  it('is the not-found page for a malformed id, with no session read', async () => {
    await expect(PageCv(routeOf('x'))).rejects.toThrow('NEXT_NOT_FOUND');
    expect(isOwnerViewingCv).not.toHaveBeenCalled();
    expect(loadCvPageText).not.toHaveBeenCalled();
  });
});
