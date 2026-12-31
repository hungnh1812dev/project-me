import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';

import { MODULE_STATUS_MOCK } from '@/apis/server/graphql/mocks/ModuleStatus.mock';
import { SITE_HEADER_MOCK } from '@/apis/server/graphql/mocks/SiteHeader.mock';
import { LAST_RESORT_TEXT } from '@/config/fallback/LastResort.constants';
import { pageMetadataOf } from '@/features/page-metadata/PageMetadata.server';
import { loadSiteHeader } from '@/features/site-header/SiteHeader.server';
import { fetchLiveHealth } from '@/features/status/Health.api';
import { loadModuleStatusText } from '@/features/status/ModuleStatus.server';

import PageHome, { generateMetadata, livePathsOfHome } from './PageHome';

vi.mock('@/features/status/Health.api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/status/Health.api')>()),
  fetchLiveHealth: vi.fn<typeof fetchLiveHealth>().mockResolvedValue({ status: 'ok' }),
}));
vi.mock('@/features/page-metadata/PageMetadata.server', () => ({
  pageMetadataOf: vi.fn<typeof pageMetadataOf>(),
}));
vi.mock('@/features/site-header/SiteHeader.server', () => ({
  loadSiteHeader: vi.fn<typeof loadSiteHeader>(),
}));
vi.mock('@/features/status/ModuleStatus.server', () => ({
  loadModuleStatusText: vi.fn<typeof loadModuleStatusText>(),
}));

const TEXT = MODULE_STATUS_MOCK.statusText;

async function renderPage() {
  const page = await PageHome();
  return render(<QueryClientProvider client={new QueryClient()}>{page}</QueryClientProvider>);
}

describe('PageHome', () => {
  it('renders the module status text and card with no CV content or link', async () => {
    vi.mocked(loadModuleStatusText).mockResolvedValue(TEXT);
    await renderPage();
    expect(screen.getByRole('heading', { name: TEXT.title })).toBeInTheDocument();
    expect(await screen.findByText(TEXT.stateOk)).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'CV' })).not.toBeInTheDocument();
  });

  it('still renders the card when the text failed (criterion 25)', async () => {
    vi.mocked(loadModuleStatusText).mockResolvedValue(null);
    await renderPage();
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
    expect(await screen.findByText(LAST_RESORT_TEXT.statusOperational)).toBeInTheDocument();
  });

  describe('generateMetadata', () => {
    it('takes header.metadata as the stored value, with no share picture of its own', async () => {
      const metadata = { title: 'Home title' };
      vi.mocked(loadSiteHeader).mockResolvedValue({
        header: { ...SITE_HEADER_MOCK.header, navs: [], metadata, hideSearchEngine: true },
      });
      await generateMetadata();
      expect(pageMetadataOf).toHaveBeenCalledWith({
        path: '/',
        title: null,
        description: null,
        stored: metadata,
        hideSearchEngine: true,
        hasOwnShareImage: false,
      });
    });

    it('passes no stored value when the header did not load', async () => {
      vi.mocked(loadSiteHeader).mockResolvedValue(null);
      await generateMetadata();
      expect(pageMetadataOf).toHaveBeenCalledWith(
        expect.objectContaining({ path: '/', stored: undefined }),
      );
    });
  });

  describe('livePathsOfHome', () => {
    function answerWith(hideSearchEngine: boolean | null) {
      vi.mocked(loadSiteHeader).mockResolvedValue({
        header: { ...SITE_HEADER_MOCK.header, navs: [], hideSearchEngine },
      });
    }

    it('lists / with hideSearchEngine null or off', async () => {
      answerWith(null);
      expect(await livePathsOfHome()).toEqual(['/']);
      answerWith(false);
      expect(await livePathsOfHome()).toEqual(['/']);
    });

    it('leaves / out while header.hideSearchEngine is on, and lists it again after', async () => {
      answerWith(true);
      expect(await livePathsOfHome()).toEqual([]);
      answerWith(false);
      expect(await livePathsOfHome()).toEqual(['/']);
    });

    it('keeps / listed when the header did not load', async () => {
      vi.mocked(loadSiteHeader).mockResolvedValue(null);
      expect(await livePathsOfHome()).toEqual(['/']);
    });
  });
});
