import { API_ENDPOINTS } from '@config/Api.endpoints';
import { APP_ROUTES } from '@config/App.routes';
import { EN_TEXT } from '@config/locales/en';
import type { DocumentStats } from '@features/content/api/Content.api';
import type { FakeHandler } from '@test/FakeApi.fixture';
import {
  createTestServices,
  renderApp,
  reviewerPassHandlers,
  startReviewerSession,
} from '@test/RenderApp.fixture';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

const copy = EN_TEXT.status.documents;
const FAILURE_WAIT_MS = 8_000;

const statsOf = (draft: number, modified: number, published: number): DocumentStats => ({
  counts: { draft, modified, published },
  countedAt: new Date().toISOString(),
});
const answer = (stats: DocumentStats) => vi.fn<FakeHandler>(() => ({ status: 200, data: stats }));

function openAsReviewer(subjects: string[], stats: FakeHandler) {
  const { services } = createTestServices({
    ...reviewerPassHandlers(subjects),
    [`GET ${API_ENDPOINTS.DOCUMENT_STATS}`]: stats,
  });
  startReviewerSession(services, subjects);
  renderApp(services, APP_ROUTES.HOME);
}

describe('DocumentStatusSection (CE-25)', () => {
  it('writes the share and the number of each state', async () => {
    openAsReviewer(['activity_stats'], answer(statsOf(1, 2, 5)));
    const list = await screen.findByRole('list', { name: copy.title });
    const rows = within(list)
      .getAllByRole('listitem')
      .map((row) => row.textContent);
    expect(rows).toEqual([
      expect.stringMatching(/^Published.*62\.5% \(5\)$/),
      expect.stringMatching(/^Modified.*25% \(2\)$/),
      expect.stringMatching(/^Draft.*12\.5% \(1\)$/),
    ]);
  });

  it('says so when there is no document', async () => {
    openAsReviewer(['activity_stats'], answer(statsOf(0, 0, 0)));
    expect(await screen.findByText(copy.empty)).toBeVisible();
  });

  it('shows a caller without the grant nothing and sends no request', async () => {
    const stats = answer(statsOf(1, 1, 1));
    openAsReviewer(['media'], stats);
    await screen.findByRole('heading', { name: EN_TEXT.status.cardTitle });
    expect(screen.queryByText(copy.title)).not.toBeInTheDocument();
    expect(stats).not.toHaveBeenCalled();
  });

  it('keeps the rest of the page on an error, and retries', async () => {
    let isDown = true;
    openAsReviewer(['activity_stats'], () =>
      isDown ? { status: 500, data: {} } : { status: 200, data: statsOf(1, 0, 0) },
    );
    expect(await screen.findByText(copy.error, {}, { timeout: FAILURE_WAIT_MS })).toBeVisible();
    isDown = false;
    await userEvent.click(
      within(screen.getByRole('region', { name: copy.title })).getByRole('button'),
    );
    expect(await screen.findByRole('list', { name: copy.title })).toBeInTheDocument();
  }, 15_000);
});
