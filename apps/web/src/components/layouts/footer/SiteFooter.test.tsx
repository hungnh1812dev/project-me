import type { ReactNode } from 'react';
import { render, screen } from '@testing-library/react';

import { FOOTER_MOCK } from '../../../apis/server/graphql/mocks/Footer.mock';
import { SITE_HEADER_MOCK } from '../../../apis/server/graphql/mocks/SiteHeader.mock';
import { LAST_RESORT_TEXT } from '../../../config/fallback/LastResort.constants';
import { APP_ICON_PATHS } from '../../../config/http/Api.endpoints';
import type { Footer } from '../../../features/site-footer/Footer.graphql';
import { loadFooter } from '../../../features/site-footer/Footer.server';
import { loadSiteHeader } from '../../../features/site-header/SiteHeader.server';
import { SiteFooter } from './SiteFooter';

vi.mock('../../../features/site-footer/Footer.server', () => ({
  loadFooter: vi.fn<typeof loadFooter>(),
}));
vi.mock('../../../features/site-header/SiteHeader.server', async (importActual) => ({
  ...(await importActual<typeof import('../../../features/site-header/SiteHeader.server')>()),
  loadSiteHeader: vi.fn<typeof loadSiteHeader>(),
}));

const FULL_TEXT: Footer = {
  description: 'About the site',
  linksTitle: 'Get in touch',
  copyright: '© {year} Sample',
  links: [
    { label: 'Email', url: 'mailto:hello@example.com' },
    { label: 'Project', url: 'https://example.com' },
    { label: 'Notes', url: '/notes' },
  ],
};

async function renderFooter(
  text: Footer | null = FULL_TEXT,
  isCvPage = false,
  bottomLineEnd?: ReactNode,
) {
  vi.mocked(loadFooter).mockResolvedValue(text);
  return render(await SiteFooter({ isCvPage, bottomLineEnd }));
}

beforeEach(() => {
  vi.mocked(loadSiteHeader).mockResolvedValue({
    header: { ...SITE_HEADER_MOCK.header, appIcon: null, navs: [] },
  });
});

describe('SiteFooter', () => {
  it('is the contentinfo landmark, hidden in print, with the card fill and top border', async () => {
    await renderFooter();
    const footer = screen.getByRole('contentinfo');
    expect(footer).toHaveClass('bg-card', 'border-t', 'border-border', 'print:hidden');
    expect(footer.firstElementChild).toHaveClass('max-w-5xl');
  });

  it('shows the brand, description, links title, links and the copyright with the year', async () => {
    await renderFooter();
    expect(screen.getByRole('link', { name: SITE_HEADER_MOCK.header.appName })).toHaveAttribute(
      'href',
      '/',
    );
    expect(screen.getByText('About the site')).toBeVisible();
    expect(screen.getByRole('heading', { name: 'Get in touch' })).toBeVisible();
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
    expect(screen.getByText(`© ${new Date().getFullYear()} Sample`)).toBeVisible();
  });

  it('shows the links title as a plain label, not a heading, on a CV page (Q-WDS9)', async () => {
    await renderFooter(FULL_TEXT, true);
    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.getByText('Get in touch').tagName).toBe('P');
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });

  it('gives the brand link no id', async () => {
    await renderFooter();
    expect(screen.getByRole('link', { name: SITE_HEADER_MOCK.header.appName })).not.toHaveAttribute(
      'id',
    );
  });

  it('sets rel on external links only, in the same tab', async () => {
    await renderFooter();
    const external = screen.getByRole('link', { name: 'Project' });
    expect(external).toHaveAttribute('rel', 'noopener noreferrer');
    expect(external).not.toHaveAttribute('target');
    expect(screen.getByRole('link', { name: 'Email' })).not.toHaveAttribute('rel');
    expect(screen.getByRole('link', { name: 'Notes' })).not.toHaveAttribute('rel');
  });

  it('renders the description as html', async () => {
    await renderFooter({ ...FULL_TEXT, description: '<p>About <strong>the</strong> site</p>' });
    expect(screen.getByText('the', { selector: 'strong' })).toBeVisible();
    expect(screen.queryByText(/<strong>/)).toBeNull();
  });

  it.each([
    ['description', { description: null }, 'About the site'],
    ['copyright', { copyright: '' }, /Sample/],
  ])('leaves out the %s when it is empty', async (_name, patch, text) => {
    await renderFooter({ ...FULL_TEXT, ...patch });
    expect(screen.queryByText(text)).toBeNull();
  });

  describe('bottom line', () => {
    const SLOT = <button type="button">Settings</button>;

    it('shows the copyright and the slot in one line', async () => {
      await renderFooter(FULL_TEXT, false, SLOT);
      const slot = screen.getByRole('button', { name: 'Settings' });
      const line = slot.closest('.border-t');
      expect(line).toContainElement(screen.getByText(/Sample/));
    });

    it('shows the slot alone, and the copyright alone', async () => {
      const alone = await renderFooter({ ...FULL_TEXT, copyright: '' }, false, SLOT);
      expect(screen.getByRole('button', { name: 'Settings' })).toBeVisible();
      alone.unmount();
      await renderFooter(FULL_TEXT);
      expect(screen.queryByRole('button')).toBeNull();
      expect(screen.getByText(/Sample/)).toBeVisible();
    });

    it('shows no bottom line with neither', async () => {
      const { container } = await renderFooter({ ...FULL_TEXT, copyright: '' });
      expect(container.querySelector('.mt-8.border-t')).toBeNull();
    });
  });

  it('leaves out the links column when no link is shown', async () => {
    await renderFooter({
      ...FULL_TEXT,
      links: [{ label: 'Bad', url: 'javascript:alert(1)' }],
    });
    expect(screen.queryByRole('heading', { name: 'Get in touch' })).toBeNull();
    expect(screen.queryByRole('list')).toBeNull();
  });

  it('leaves out the links title when it is empty but keeps the links', async () => {
    await renderFooter({ ...FULL_TEXT, linksTitle: null });
    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.getAllByRole('listitem')).toHaveLength(3);
  });

  it('keeps only the brand when the footer text did not load', async () => {
    await renderFooter(null);
    const footer = screen.getByRole('contentinfo');
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(footer.querySelector('p')).toBeNull();
    expect(footer.querySelector('h2')).toBeNull();
  });

  it('falls back to the last-resort name and the static icon when the header did not load', async () => {
    vi.mocked(loadSiteHeader).mockResolvedValue(null);
    await renderFooter(null);
    expect(screen.getByRole('link', { name: LAST_RESORT_TEXT.appName })).toBeVisible();
    expect(screen.getByRole('contentinfo').querySelector('img')).toHaveAttribute(
      'src',
      APP_ICON_PATHS.ICON,
    );
  });

  it('renders the mock footer text', async () => {
    await renderFooter(FOOTER_MOCK.footerText as unknown as Footer);
    expect(screen.getByText(FOOTER_MOCK.footerText.description)).toBeVisible();
  });
});
