import { render, screen } from '@testing-library/react';

import { LAST_RESORT_NOT_FOUND_TEXT, NotFoundMessage } from './NotFoundMessage';

describe('NotFoundMessage', () => {
  it('renders the description as html', () => {
    render(
      <NotFoundMessage
        text={{ title: 'Gone', description: '<p>Try the <strong>home</strong>.</p>' }}
      />,
    );
    expect(screen.getByRole('heading', { name: 'Gone' })).toBeVisible();
    expect(screen.getByText('home', { selector: 'strong' })).toBeVisible();
  });

  it('shows the last-resort text as plain text', () => {
    render(
      <NotFoundMessage text={{ ...LAST_RESORT_NOT_FOUND_TEXT, description: 'a <b>b</b> & c' }} />,
    );
    expect(screen.getByText('a <b>b</b> & c')).toBeVisible();
  });
});
