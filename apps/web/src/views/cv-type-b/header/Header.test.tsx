import { render, screen } from '@testing-library/react';

import { CV_COMMON_TEXT_MOCK } from '@/apis/server/graphql/mocks/CvCommonText.mock';
import { PAGE_CV_B_MOCK } from '@/apis/server/graphql/mocks/PageCvB.mock';
import type { CvProfile } from '@/features/cv';

import type { PageCvB } from '../PageCvB.graphql';
import { HeaderStyle } from '../toolbar/Toolbar';
import { Header } from './Header';

const TEXT = CV_COMMON_TEXT_MOCK.cvCommonText.text;

const cvOf = (overrides: Partial<PageCvB> = {}): PageCvB => ({
  ...PAGE_CV_B_MOCK.pageCvB,
  name: 'Alex Morgan',
  position: 'Senior Frontend Developer',
  ...overrides,
});
const profileOf = (overrides: Partial<CvProfile> = {}): CvProfile => ({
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

const renderHeader = (
  props: {
    cv?: PageCvB;
    profile?: CvProfile | null;
    isPhotoShown?: boolean;
    headerStyle?: HeaderStyle;
  } = {},
) =>
  render(
    <Header
      text={TEXT}
      cv={props.cv ?? cvOf()}
      profile={props.profile === undefined ? profileOf() : props.profile}
      isPhotoShown={props.isPhotoShown ?? true}
      headerStyle={props.headerStyle ?? 'light'}
    />,
  );

describe('CvBHeader', () => {
  it('prints no label and keeps the icon of a contact when `cvCommonText` has no label', () => {
    const { container } = render(
      <Header cv={cvOf()} profile={profileOf()} text={null} isPhotoShown headerStyle="light" />,
    );
    expect(screen.getAllByRole('listitem')[0]).toHaveTextContent(/^alex@example\.com$/);
    expect(container.querySelector('li svg')).not.toHaveClass('print:hidden');
  });

  it('has the name as the one h1 and the headline', () => {
    renderHeader();
    expect(screen.getByRole('heading', { level: 1, name: 'Alex Morgan' })).toBeInTheDocument();
    expect(screen.getByText('Senior Frontend Developer')).toBeInTheDocument();
  });

  it('lists the contacts in order, each after a decorative icon, with full-address links', () => {
    renderHeader();
    const items = screen.getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      'Email: alex@example.com',
      'Phone: +1 555 0100',
      'Location: Springfield',
      'LinkedIn: https://linkedin.com/in/alex',
      'GitHub: https://github.com/alex',
    ]);
    for (const item of items) {
      expect(item.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    }
    expect(screen.getByRole('link', { name: 'alex@example.com' })).toHaveAttribute(
      'href',
      'mailto:alex@example.com',
    );
    expect(screen.getByRole('link', { name: 'https://github.com/alex' })).toHaveAttribute(
      'rel',
      'noopener noreferrer',
    );
    expect(screen.queryByText('|', { exact: false })).not.toBeInTheDocument();
  });

  it('leaves out an absent contact', () => {
    renderHeader({ profile: profileOf({ phone: null, address: '  ' }) });
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });

  it('writes an unsafe link as plain text', () => {
    renderHeader({ profile: profileOf({ github: 'javascript:alert(1)' }) });
    expect(screen.queryByRole('link', { name: 'javascript:alert(1)' })).not.toBeInTheDocument();
    expect(screen.getByText('javascript:alert(1)')).toBeInTheDocument();
  });

  it('keeps the same DOM order in both styles and changes only the look', () => {
    const light = renderHeader({ headerStyle: 'light' });
    const lightText = light.container.textContent;
    expect(light.container.firstElementChild).toHaveClass('bg-cv-b-fill', 'border-t-cv-b-primary');
    light.unmount();
    const dark = renderHeader({ headerStyle: 'dark' });
    expect(dark.container.textContent).toBe(lightText);
    expect(dark.container.firstElementChild).toHaveClass('bg-cv-b-header-dark');
    expect(screen.getByRole('heading', { level: 1 })).toHaveClass('text-cv-b-on-dark');
  });

  it('shows the photo with the name as alt only when it is switched on and safe', () => {
    const { rerender } = renderHeader();
    expect(screen.getByRole('img', { name: 'Alex Morgan' })).toBeInTheDocument();
    rerender(
      <Header
        text={TEXT}
        cv={cvOf()}
        profile={profileOf()}
        isPhotoShown={false}
        headerStyle="light"
      />,
    );
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    rerender(
      <Header
        text={TEXT}
        cv={cvOf()}
        profile={profileOf({ avatar: { url: 'javascript:alert(1)', alt: null } })}
        isPhotoShown
        headerStyle="light"
      />,
    );
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('shows no photo when the profile has none', () => {
    renderHeader({ profile: profileOf({ avatar: null }) });
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('has no contacts without a profile', () => {
    renderHeader({ profile: null });
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });
});
