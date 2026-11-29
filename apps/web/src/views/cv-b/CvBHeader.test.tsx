import { render, screen } from '@testing-library/react';

import { PAGE_CV_B_MOCK } from '@/apis/server/graphql/mocks/PageCvB.mock';
import type { Profile } from '@/features/cv';

import { CvBHeader } from './CvBHeader';
import type { PageCvB } from './PageCvB.graphql';

const cvOf = (overrides: Partial<PageCvB> = {}): PageCvB => ({
  ...PAGE_CV_B_MOCK.pageCvB,
  name: 'Alex Morgan',
  headline: 'Senior Frontend Developer',
  showAvatar: true,
  ...overrides,
});
const profileOf = (overrides: Partial<Profile> = {}): Profile => ({
  name: 'Alex Morgan',
  address: 'Springfield',
  phone: '+1 555 0100',
  email: 'alex@example.com',
  linkedin: 'https://linkedin.com/in/alex',
  github: 'https://github.com/alex',
  avatar: { url: 'https://res.cloudinary.com/x/a.jpg', alt: 'ignored' },
  _maskedFields: [],
  ...overrides,
});

describe('CvBHeader', () => {
  it('has the name as the one h1 and the headline', () => {
    render(<CvBHeader cv={cvOf()} profile={profileOf()} />);
    expect(screen.getByRole('heading', { level: 1, name: 'Alex Morgan' })).toBeInTheDocument();
    expect(screen.getByText('Senior Frontend Developer')).toBeInTheDocument();
  });

  it('writes the contact line as separated text with full-address links and no icon', () => {
    const { container } = render(<CvBHeader cv={cvOf()} profile={profileOf()} />);
    expect(container.querySelector('svg')).toBeNull();
    expect(
      screen.getByText(
        (_, node) =>
          node?.tagName === 'P' &&
          node.textContent ===
            'alex@example.com | +1 555 0100 | Springfield | https://linkedin.com/in/alex | https://github.com/alex',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'https://github.com/alex' })).toHaveAttribute(
      'rel',
      'noopener noreferrer',
    );
  });

  it('writes an unsafe link as plain text', () => {
    render(<CvBHeader cv={cvOf()} profile={profileOf({ github: 'javascript:alert(1)' })} />);
    expect(screen.queryByRole('link', { name: 'javascript:alert(1)' })).not.toBeInTheDocument();
    expect(screen.getByText(/javascript:alert\(1\)/)).toBeInTheDocument();
  });

  it('shows the photo with the name as alt only when showAvatar is on', () => {
    const { rerender } = render(<CvBHeader cv={cvOf()} profile={profileOf()} />);
    expect(screen.getByRole('img', { name: 'Alex Morgan' })).toBeInTheDocument();
    rerender(<CvBHeader cv={cvOf({ showAvatar: false })} profile={profileOf()} />);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('shows no photo when the profile has none', () => {
    render(<CvBHeader cv={cvOf()} profile={profileOf({ avatar: null })} />);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('has no contact line without a profile', () => {
    const { container } = render(<CvBHeader cv={cvOf()} profile={null} />);
    expect(container.querySelectorAll('p')).toHaveLength(1);
  });
});
