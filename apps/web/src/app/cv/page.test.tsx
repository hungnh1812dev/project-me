import { notFound } from 'next/navigation';
import { render, screen } from '@testing-library/react';

import { CV_ROBOTS_METADATA } from '@/features/cv/Cv.server';
import PageCvView from '@/views/cv/PageCv';

import CvRoute from './[documentId]/page';
import CvLayout, { metadata as layoutMetadata } from './layout';
import CvIndexPage from './page';

vi.mock('next/navigation', () => ({
  notFound: vi.fn<() => never>(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
}));

vi.mock('@/views/cv/PageCv', () => ({
  default: function PageCv() {
    return null;
  },
}));

vi.mock('@/features/cv', () => ({ CvSessionReload: () => null }));

vi.mock('@/features/cv/Cv.server', () => ({
  isOwnerViewingCv: vi.fn<() => Promise<boolean>>().mockResolvedValue(true),
  CV_ROBOTS_METADATA: {
    robots: { index: false, follow: false, noarchive: true, nosnippet: true },
  },
}));

describe('/cv/[documentId] route', () => {
  it('renders only the page view', () => {
    expect(CvRoute).toBe(PageCvView);
  });

  it('has no generateMetadata, so the title stays the app default (PS-10)', async () => {
    const route: Record<string, unknown> = await import('./[documentId]/page');
    expect(route).not.toHaveProperty('generateMetadata');
  });
});

describe('/cv route', () => {
  it('is the not-found page, so no CV is listed', () => {
    expect(() => CvIndexPage()).toThrow('NEXT_NOT_FOUND');
    expect(notFound).toHaveBeenCalled();
  });
});

describe('/cv layout', () => {
  it('carries the robots meta tag of every render under /cv', () => {
    expect(layoutMetadata).toBe(CV_ROBOTS_METADATA);
  });

  it('renders the session reload next to the children', async () => {
    render(await CvLayout({ children: <p>child</p> }));
    expect(screen.getByText('child')).toBeInTheDocument();
  });
});
