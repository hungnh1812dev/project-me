import { notFound } from 'next/navigation';

import PageCvB from '@/views/cv-type-b/PageCvB';

import CvBRoute from './[documentId]/page';
import CvBIndexPage from './page';

vi.mock('next/navigation', () => ({
  notFound: vi.fn<() => never>(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
}));

vi.mock('@/views/cv-type-b/PageCvB', () => ({
  default: function PageCvBStub() {
    return null;
  },
}));

describe('/cv/b/[documentId] route', () => {
  it('renders only the page view', () => {
    expect(CvBRoute).toBe(PageCvB);
  });

  it('has no generateMetadata, so the title stays the app default (PS-10)', async () => {
    const route: Record<string, unknown> = await import('./[documentId]/page');
    expect(route).not.toHaveProperty('generateMetadata');
  });
});

describe('/cv/b route', () => {
  it('is the not-found page, so no CV is listed', () => {
    expect(() => CvBIndexPage()).toThrow('NEXT_NOT_FOUND');
    expect(notFound).toHaveBeenCalled();
  });
});
