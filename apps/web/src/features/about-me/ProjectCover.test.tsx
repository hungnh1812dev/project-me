import { fireEvent, render, screen } from '@testing-library/react';

import { ProjectCover } from './ProjectCover';

const COVER = {
  url: 'https://example.com/c.png',
  alt: 'Shot of Harbor',
  width: 1600,
  height: 1000,
};

describe('ProjectCover', () => {
  it('shows the picture with its stored alt text and its size reserved', () => {
    render(<ProjectCover cover={COVER} name="Harbor" />);
    const image = screen.getByRole('img', { name: 'Shot of Harbor' });
    expect(image).toHaveAttribute('width', '1600');
    expect(image).toHaveAttribute('height', '1000');
    expect(screen.queryByText('Harbor')).not.toBeInTheDocument();
  });

  it.each([null, { ...COVER, url: null }, { ...COVER, url: ' ' }])(
    'shows the name on a panel for the cover %j',
    (cover) => {
      render(<ProjectCover cover={cover} name="Harbor" />);
      expect(screen.getByText('Harbor')).toBeInTheDocument();
      expect(screen.queryByRole('img')).not.toBeInTheDocument();
    },
  );

  it('shows the name on a panel when the picture fails to load', () => {
    render(<ProjectCover cover={COVER} name="Harbor" />);
    fireEvent.error(screen.getByRole('img'));
    expect(screen.getByText('Harbor')).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });
});
