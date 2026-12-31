import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, screen } from '@testing-library/react';

import { MODULE_STATUS_MOCK } from '@/apis/server/graphql/mocks/ModuleStatus.mock';
import { LAST_RESORT_TEXT } from '@/config/fallback/LastResort.constants';
import { pageMetadataOf } from '@/features/page-metadata/PageMetadata.server';
import { fetchLiveHealth } from '@/features/status/Health.api';
import {
  loadModuleStatusMetadata,
  loadModuleStatusText,
} from '@/features/status/ModuleStatus.server';

import PageStatus, { generateMetadata, livePathsOfStatus } from './PageStatus';

vi.mock('@/features/status/Health.api', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/features/status/Health.api')>()),
  fetchLiveHealth: vi.fn<typeof fetchLiveHealth>().mockResolvedValue({ status: 'ok' }),
}));
vi.mock('@/features/page-metadata/PageMetadata.server', () => ({
  pageMetadataOf: vi.fn<typeof pageMetadataOf>(),
}));
vi.mock('@/features/status/ModuleStatus.server', () => ({
  loadModuleStatusText: vi.fn<typeof loadModuleStatusText>(),
  loadModuleStatusMetadata: vi.fn<typeof loadModuleStatusMetadata>(),
}));

const TEXT = MODULE_STATUS_MOCK.statusText;

async function renderPage() {
  const page = await PageStatus();
  return render(<QueryClientProvider client={new QueryClient()}>{page}</QueryClientProvider>);
}

describe('PageStatus', () => {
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
    it('takes page-status.metadata as the stored value, with no share picture of its own', async () => {
      const metadata = { title: 'Status title' };
      vi.mocked(loadModuleStatusMetadata).mockResolvedValue({ metadata, hideSearchEngine: true });
      await generateMetadata();
      expect(pageMetadataOf).toHaveBeenCalledWith({
        path: '/status',
        title: null,
        description: null,
        stored: metadata,
        hideSearchEngine: true,
        hasOwnShareImage: false,
      });
    });
  });

  describe('livePathsOfStatus', () => {
    it('lists /status with no stored read or hideSearchEngine off', async () => {
      vi.mocked(loadModuleStatusMetadata).mockResolvedValue(undefined);
      expect(await livePathsOfStatus()).toEqual(['/status']);
      vi.mocked(loadModuleStatusMetadata).mockResolvedValue({
        metadata: null,
        hideSearchEngine: false,
      });
      expect(await livePathsOfStatus()).toEqual(['/status']);
    });

    it('leaves /status out while page-status.hideSearchEngine is on, and lists it again after', async () => {
      vi.mocked(loadModuleStatusMetadata).mockResolvedValue({
        metadata: null,
        hideSearchEngine: true,
      });
      expect(await livePathsOfStatus()).toEqual([]);
      vi.mocked(loadModuleStatusMetadata).mockResolvedValue({
        metadata: null,
        hideSearchEngine: null,
      });
      expect(await livePathsOfStatus()).toEqual(['/status']);
    });
  });
});
