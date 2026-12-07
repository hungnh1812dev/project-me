import { readFileSync } from 'node:fs';
import path from 'node:path';

import { render, screen } from '@testing-library/react';

import { SITE_HEADER_MOCK } from '../apis/server/graphql/mocks/SiteHeader.mock';
import { LAST_RESORT_TEXT } from '../configs/LastResort.constants';
import { loadSiteHeader } from '../features/site-header/SiteHeader.server';
import RootLayout, { generateMetadata } from './layout';

const requestHeaders = vi.hoisted(() => ({ current: new Headers() }));
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(requestHeaders.current) }));
vi.mock('next/server', () => ({ connection: () => Promise.resolve() }));
vi.mock('../features/site-header/SiteHeader.server', () => ({
  loadSiteHeader: vi.fn<typeof loadSiteHeader>(),
}));
vi.mock('../components/layouts/SiteHeader', () => ({ SiteHeader: () => <header>header</header> }));
const providersRendered = vi.fn<() => void>();
vi.mock('../components/layouts/AppProviders', () => ({
  Providers: ({ children }: { children: React.ReactNode }) => {
    providersRendered();
    return <>{children}</>;
  },
}));
vi.mock('../components/layouts/CspNonce', () => ({ CspNonce: () => null }));

describe('RootLayout', () => {
  beforeEach(() => {
    requestHeaders.current = new Headers();
  });

  it.each([
    ['no tag manager header', new Headers()],
    ['a tag manager header', new Headers({ 'x-tag-manager-id': 'GTM-WQG2FLQK' })],
  ])('renders no tag manager script with %s', async (_name, headers) => {
    requestHeaders.current = headers;
    render(await RootLayout({ children: <p>page</p> }), { container: document.documentElement });
    expect(document.documentElement.innerHTML).not.toMatch(/googletagmanager|GTM-/);
  });

  it('holds no container ID literal in its source', () => {
    expect(readFileSync(path.join(import.meta.dirname, 'layout.tsx'), 'utf8')).not.toMatch(
      /GTM-|googletagmanager|third-parties/i,
    );
  });

  it('renders the header and the page inside the providers', async () => {
    render(await RootLayout({ children: <p>page</p> }), { container: document.documentElement });
    expect(screen.getByText('header')).toBeVisible();
    expect(screen.getByRole('main')).toHaveTextContent('page');
    expect(providersRendered).toHaveBeenCalled();
  });

  it('widens main only for a page marked wide, and never in print', async () => {
    render(await RootLayout({ children: <p>page</p> }), { container: document.documentElement });
    const main = screen.getByRole('main');
    expect(main).toHaveClass('max-w-3xl', 'not-print:has-[[data-wide-page]]:max-w-5xl');
    expect(main).toHaveClass('print:max-w-none');
  });

  it('titles the page with the brand', async () => {
    vi.mocked(loadSiteHeader).mockResolvedValue({
      header: { ...SITE_HEADER_MOCK.header, navs: [] },
    });
    expect(await generateMetadata()).toMatchObject({ title: SITE_HEADER_MOCK.header.appName });
  });

  it('titles the page with the last-resort brand when the header did not load', async () => {
    vi.mocked(loadSiteHeader).mockResolvedValue(null);
    expect(await generateMetadata()).toMatchObject({ title: LAST_RESORT_TEXT.appName });
  });

  describe('icon links', () => {
    const expectedIcons = {
      icon: [
        { url: '/favicon.ico', sizes: '16x16 32x32 48x48' },
        { url: '/icon.png', type: 'image/png', sizes: '128x128' },
      ],
      apple: [{ url: '/apple-touch-icon.png', sizes: '180x180' }],
    };

    it('links the three icons with their sizes', async () => {
      vi.mocked(loadSiteHeader).mockResolvedValue({
        header: { ...SITE_HEADER_MOCK.header, navs: [] },
      });
      expect((await generateMetadata()).icons).toEqual(expectedIcons);
    });

    it('links the three icons when the header read fails', async () => {
      vi.mocked(loadSiteHeader).mockResolvedValue(null);
      expect((await generateMetadata()).icons).toEqual(expectedIcons);
    });
  });
});
