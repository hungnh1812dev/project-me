import { render, screen } from '@testing-library/react';

import { LAST_RESORT_TEXT } from '@/config/fallback/LastResort.constants';

import CvNotFound from './not-found';

describe('/cv not-found', () => {
  it('shows the last-resort not-found text', () => {
    render(<CvNotFound />);
    expect(
      screen.getByRole('heading', { level: 1, name: LAST_RESORT_TEXT.notFoundTitle }),
    ).toBeInTheDocument();
    expect(screen.getByText(LAST_RESORT_TEXT.notFoundDescription)).toBeInTheDocument();
  });
});
