import { API_ENDPOINTS } from '@configs/Api.endpoints';
import { EN_TEXT } from '@configs/locales/en';
import {
  createTestServices,
  renderInApp,
  reviewerPassHandlers,
  startReviewerSession,
} from '@test/RenderApp.fixture';
import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { ReviewerBanner } from './ReviewerBanner';

function openBanner() {
  const { services, api } = createTestServices({
    ...reviewerPassHandlers(['media']),
    [`DELETE ${API_ENDPOINTS.REVIEWER.PASS}`]: () => ({ status: 204 }),
  });
  startReviewerSession(services, ['media']);
  renderInApp(services, <ReviewerBanner />);
  return { api, services };
}

describe('ReviewerBanner', () => {
  it('tells the reviewer the session is read-only', async () => {
    openBanner();
    const banner = await screen.findByRole('status');
    expect(banner).toHaveTextContent(EN_TEXT.reviewer.banner.title);
    expect(banner).toHaveTextContent(EN_TEXT.reviewer.banner.message);
  });

  it('ends the review: leaves the pass and drops the session', async () => {
    const { api, services } = openBanner();
    await userEvent.click(await screen.findByRole('button', { name: EN_TEXT.session.endReview }));

    await vi.waitFor(() =>
      expect(api.callsTo(`DELETE ${API_ENDPOINTS.REVIEWER.PASS}`)).toHaveLength(1),
    );
    await vi.waitFor(() => expect(services.store.getState().auth.sessionKind).not.toBe('reviewer'));
  });
});
