import { render, screen } from '@testing-library/react';

import { Avatar, initialsOf } from './Avatar';

describe('initialsOf', () => {
  it.each([
    ['Mai Tran', 'MT'],
    ['mai', 'M'],
    ['  mai   van   tran ', 'MT'],
    ['', 'O'],
    ['   ', 'O'],
    ['😀 Mai', '😀M'],
    ['😀', '😀'],
    ['Mai Tran Nguyen Van Anh Thu Minh Quang Long Hai Duong', 'MD'],
  ])('reads %j as %j', (name, expected) => {
    expect(initialsOf(name, 'owner@domain.localhost')).toBe(expected);
  });
});

describe('Avatar', () => {
  it('shows the initials when there is no image', () => {
    render(<Avatar name="Mai Tran" email="mai@domain.localhost" />);
    expect(screen.getByText('MT')).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('falls back to the email letter when the name is blank', () => {
    render(<Avatar name=" " email="owner@domain.localhost" />);
    expect(screen.getByText('O')).toBeInTheDocument();
  });

  it('shows the initials while the image has not loaded, and the image stays decorative', () => {
    const { container } = render(<Avatar src="/a.png" name="Mai Tran" />);
    expect(screen.getByText('MT')).toBeInTheDocument();
    expect(container.querySelector('img')).toBeNull();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('merges the caller class over the default size', () => {
    const { container } = render(<Avatar name="Mai" className="size-16" />);
    const root = container.firstElementChild;
    expect(root).toHaveClass('size-16');
    expect(root).not.toHaveClass('size-9');
  });
});
