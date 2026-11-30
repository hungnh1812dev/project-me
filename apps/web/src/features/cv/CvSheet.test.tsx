import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import {
  contactLinkTargetOf,
  CvPrintButton,
  ExternalLink,
  hasProfilePhoto,
  hasText,
  ProfilePhoto,
  Richtext,
  teamSizeText,
  techNamesOf,
} from './CvSheet';

describe('ExternalLink', () => {
  it('opens a safe target in a new tab without an opener', () => {
    render(<ExternalLink href="https://example.com">site</ExternalLink>);
    expect(screen.getByRole('link', { name: 'site' })).toHaveAttribute(
      'rel',
      'noopener noreferrer',
    );
  });

  it('takes the class it is given in place of the CV-A one', () => {
    render(
      <ExternalLink href="https://example.com" className="cv-b-link">
        site
      </ExternalLink>,
    );
    const link = screen.getByRole('link', { name: 'site' });
    expect(link).toHaveClass('cv-b-link');
    expect(link).not.toHaveClass('text-cv-ink');
  });

  it('renders an unsafe target as text', () => {
    render(<ExternalLink href="javascript:alert(1)">site</ExternalLink>);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.getByText('site')).toBeInTheDocument();
  });
});

describe('Richtext', () => {
  it('renders the html it is given', () => {
    render(<Richtext html="<p>Builds <strong>calm</strong> systems.</p>" />);
    expect(screen.getByText('calm')).toBeInTheDocument();
  });

  it('takes the class it is given in place of the CV-A one', () => {
    const { container } = render(<Richtext html="<p>x</p>" className="cv-b-richtext" />);
    expect(container.firstElementChild).toHaveClass('cv-b-richtext');
    expect(container.firstElementChild).not.toHaveClass('leading-6');
  });
});

describe('hasProfilePhoto', () => {
  it('is true only for a safe photo URL', () => {
    expect(hasProfilePhoto({ url: 'https://example.com/a.png', alt: null })).toBe(true);
    expect(hasProfilePhoto({ url: 'javascript:alert(1)', alt: null })).toBe(false);
    expect(hasProfilePhoto({ url: null, alt: null })).toBe(false);
    expect(hasProfilePhoto(null)).toBe(false);
    expect(hasProfilePhoto(undefined)).toBe(false);
  });
});

describe('text helpers', () => {
  it('hasText is false for non-strings and blank strings', () => {
    expect(hasText('a')).toBe(true);
    expect(hasText('  ')).toBe(false);
    expect(hasText(null)).toBe(false);
  });

  it('teamSizeText needs both the label and the size', () => {
    expect(teamSizeText('Team of', 6)).toBe('Team of 6');
    expect(teamSizeText(null, 6)).toBeNull();
    expect(teamSizeText('Team of', null)).toBeNull();
  });

  it('techNamesOf keeps the non-blank strings of an array', () => {
    expect(techNamesOf(['React', ' ', 3, 'Vite'])).toEqual(['React', 'Vite']);
    expect(techNamesOf('React')).toEqual([]);
    expect(techNamesOf(null)).toEqual([]);
  });
});

describe('contactLinkTargetOf', () => {
  it('links an email, a phone and a safe address, and leaves the rest as text', () => {
    expect(contactLinkTargetOf('email', 'mai@example.com')).toBe('mailto:mai@example.com');
    expect(contactLinkTargetOf('email', 'not an email')).toBeNull();
    expect(contactLinkTargetOf('phone', '+84 90 123')).toBe('tel:+8490123');
    expect(contactLinkTargetOf('phone', 'n/a')).toBeNull();
    expect(contactLinkTargetOf('address', '1 Main St')).toBeNull();
    expect(contactLinkTargetOf('github', 'https://github.com/mai')).toBe('https://github.com/mai');
    expect(contactLinkTargetOf('linkedin', 'javascript:alert(1)')).toBeNull();
  });
});

describe('ProfilePhoto', () => {
  it('shows a safe photo with its alt text', () => {
    render(<ProfilePhoto avatar={{ url: 'https://example.com/a.png', alt: 'Mai' }} />);
    expect(screen.getByRole('img', { name: 'Mai' })).toHaveAttribute(
      'src',
      'https://example.com/a.png',
    );
  });

  it('shows the fallback, never the image, for an unsafe or missing URL', () => {
    const { rerender } = render(
      <ProfilePhoto avatar={{ url: 'javascript:alert(1)', alt: null }} fallback="MT" />,
    );
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.getByText('MT')).toBeInTheDocument();
    rerender(<ProfilePhoto avatar={null} />);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });
});

describe('CvPrintButton', () => {
  const text = { print: 'Print CV' } as Parameters<typeof CvPrintButton>[0]['text'];

  it('prints on a press, is hidden in print and takes the placement class', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined);
    render(<CvPrintButton text={text} className="absolute top-4" />);
    const button = screen.getByRole('button', { name: 'Print CV' });
    expect(button).toHaveClass('print:hidden', 'absolute');
    await userEvent.click(button);
    expect(print).toHaveBeenCalledTimes(1);
  });

  it('is the secondary button by default and takes the variant and the icon it is given', () => {
    const { rerender } = render(<CvPrintButton text={text} />);
    expect(screen.getByRole('button', { name: 'Print CV' })).toHaveAttribute(
      'data-variant',
      'secondary',
    );
    rerender(<CvPrintButton text={text} variant="primary" icon={<svg data-testid="icon" />} />);
    const button = screen.getByRole('button', { name: 'Print CV' });
    expect(button).toHaveAttribute('data-variant', 'primary');
    expect(button).toContainElement(screen.getByTestId('icon'));
  });

  it('renders nothing without text or with a blank label', () => {
    const { container, rerender } = render(<CvPrintButton text={null} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<CvPrintButton text={{ print: '  ' } as NonNullable<typeof text>} />);
    expect(container).toBeEmptyDOMElement();
  });
});
