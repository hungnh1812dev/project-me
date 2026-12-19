import { render, screen } from '@testing-library/react';

import { SIGN_IN_MOCK } from '../../../apis/server/graphql/mocks/SignIn.mock';
import { SITE_HEADER_MOCK } from '../../../apis/server/graphql/mocks/SiteHeader.mock';
import { LAST_RESORT_TEXT, SITE_CONTROL_TEXT } from '../../../config/fallback/LastResort.constants';
import { APP_ICON_PATHS } from '../../../config/http/Api.endpoints';
import { CLOUDINARY_IMAGE_ORIGIN } from '../../../config/security/Security.constants';
import { loadSignInText } from '../../../features/auth/sign-in/SignIn.server';
import { loadSiteHeader } from '../../../features/site-header/SiteHeader.server';
import { SITE_HOME_LINK_ID } from './SiteBrand';
import { SiteHeader } from './SiteHeader';

vi.mock('../../../features/site-header/SiteHeader.server', async (importActual) => ({
  ...(await importActual<typeof import('../../../features/site-header/SiteHeader.server')>()),
  loadSiteHeader: vi.fn<typeof loadSiteHeader>(),
}));
vi.mock('../../../features/auth/sign-in/SignIn.server', () => ({
  loadSignInText: vi.fn<typeof loadSignInText>(),
}));
vi.mock('../account/AccountMenu', () => ({
  AccountMenu: ({ signInText }: { signInText: unknown }) => (
    <div>{signInText === null ? 'menu without sign-in' : 'menu'}</div>
  ),
}));
vi.mock('./SiteNav', () => ({
  SiteNav: ({ navs }: { navs: { title: string | null }[] | null }) => (
    <span>{navs?.map((nav) => nav.title).join(',')}</span>
  ),
}));

/** `SiteHeader` is an async server component: its function is awaited, then its result rendered. */
async function renderHeader() {
  return render(await SiteHeader());
}

beforeEach(() => {
  vi.mocked(loadSiteHeader).mockResolvedValue({
    header: {
      appName: SITE_HEADER_MOCK.header.appName,
      appIcon: null,
      navs: [{ title: 'CV', link: '/status', subNavs: [] }],
      author: SITE_HEADER_MOCK.header.author,
    },
  });
  vi.mocked(loadSignInText).mockResolvedValue(SIGN_IN_MOCK.signInText);
});

vi.mock('./MobileNavDrawer', () => ({
  MobileNavDrawer: ({ navs, appName }: { navs: { title: string | null }[]; appName: string }) => (
    <button type="button">{`drawer ${appName}: ${navs.map((nav) => nav.title).join(',')}`}</button>
  ),
}));

describe('SiteHeader', () => {
  const brandImage = () => screen.getByRole('link', { name: /./ }).querySelector('img');

  it('shows the CMS icon before the app name', async () => {
    const src = `${CLOUDINARY_IMAGE_ORIGIN}/demo/image/upload/thumb.png`;
    vi.mocked(loadSiteHeader).mockResolvedValue({
      header: { ...SITE_HEADER_MOCK.header, appIcon: { url: null, thumbnailUrl: src }, navs: [] },
    });
    await renderHeader();
    expect(brandImage()).toHaveAttribute('src', src);
    expect(brandImage()).toHaveAttribute('alt', '');
    expect(brandImage()).toHaveAttribute('width', '36');
    expect(brandImage()).toHaveAttribute('height', '36');
  });

  it('is a sticky bar with a wide container that stays out of print', async () => {
    const { container } = await renderHeader();
    const header = container.querySelector('header');
    expect(header).toHaveClass('sticky', 'top-0', 'z-40', 'print:hidden');
    expect(header).toHaveClass('border-b', 'border-border');
    expect(header?.firstElementChild).toHaveClass('h-16', 'max-w-5xl');
  });

  it('lists the main sections in the mock header (PS-12)', () => {
    expect(SITE_HEADER_MOCK.header.navs.map((nav) => [nav.title, nav.link])).toEqual([
      ['Home', '/'],
      ['Portfolio', '/portfolio'],
      ['Blog', '/blog'],
      ['Knowledge', '/knowledge'],
      ['Status', '/status'],
    ]);
  });

  it('shows the static icon when the header has no icon', async () => {
    await renderHeader();
    expect(brandImage()).toHaveAttribute('src', APP_ICON_PATHS.ICON);
  });

  it('shows the static icon next to the last-resort name when the header did not load', async () => {
    vi.mocked(loadSiteHeader).mockResolvedValue(null);
    await renderHeader();
    expect(brandImage()).toHaveAttribute('src', APP_ICON_PATHS.ICON);
    expect(brandImage()).toHaveAttribute('alt', '');
  });

  it('shows the brand, the nav and the account menu from the loaded text', async () => {
    await renderHeader();
    expect(screen.getByRole('link', { name: SITE_HEADER_MOCK.header.appName })).toHaveAttribute(
      'href',
      '/',
    );
    expect(screen.getByRole('navigation')).not.toHaveAttribute('aria-label');
    expect(screen.getByText('CV')).toBeVisible();
    expect(screen.getByText('menu')).toBeVisible();
  });

  it('centres the nav between two equal side groups from md', async () => {
    await renderHeader();
    const nav = screen.getByRole('navigation');
    const brandGroup = nav.previousElementSibling;
    expect(nav).toHaveClass('hidden', 'md:flex');
    expect(brandGroup).toHaveClass('flex-1');
    expect(nav.nextElementSibling).toHaveClass('md:flex-1');
  });

  it('holds only the last-resort brand when the header did not load', async () => {
    vi.mocked(loadSiteHeader).mockResolvedValue(null);
    await renderHeader();
    expect(screen.getByRole('link', { name: LAST_RESORT_TEXT.appName })).toHaveAttribute(
      'href',
      '/',
    );
    expect(screen.queryByRole('navigation')).toBeNull();
  });

  it('hands the account menu no sign-in text when it did not load', async () => {
    vi.mocked(loadSignInText).mockResolvedValue(null);
    await renderHeader();
    expect(screen.getByText('menu without sign-in')).toBeVisible();
    expect(screen.getByRole('navigation')).toBeVisible();
  });

  it('still loads the sign-in text when the header did not', async () => {
    vi.mocked(loadSiteHeader).mockResolvedValue(null);
    await renderHeader();
    expect(loadSignInText).toHaveBeenCalled();
  });

  it('gives the drawer the same entries and app name, one wrapper per width', async () => {
    await renderHeader();
    const drawer = screen.getByRole('button', {
      name: `drawer ${SITE_HEADER_MOCK.header.appName}: CV`,
    });
    expect(drawer.parentElement).toHaveClass('md:hidden');
    expect(screen.getByText('CV').parentElement).toHaveClass('hidden', 'md:flex');
  });

  it('has only the theme button when the header did not load', async () => {
    vi.mocked(loadSiteHeader).mockResolvedValue(null);
    await renderHeader();
    expect(
      screen.getAllByRole('button').map((button) => button.getAttribute('aria-label')),
    ).toEqual([SITE_CONTROL_TEXT.darkTheme]);
  });

  it('puts the brand link first and gives it the home link id', async () => {
    await renderHeader();
    const brand = screen.getByRole('link', { name: SITE_HEADER_MOCK.header.appName });
    expect(brand).toHaveAttribute('id', SITE_HOME_LINK_ID);
    expect(brand.compareDocumentPosition(screen.getByText('CV'))).toBe(
      Node.DOCUMENT_POSITION_FOLLOWING,
    );
  });

  it('orders the actions: theme button, account menu, then the drawer', async () => {
    await renderHeader();
    const order = [
      screen.getByRole('button', { name: SITE_CONTROL_TEXT.darkTheme }),
      screen.getByText('menu'),
      screen.getByRole('button', { name: /^drawer/ }),
    ];
    order.slice(1).forEach((node, index) => {
      expect(order[index]?.compareDocumentPosition(node)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    });
  });

  it('keeps the theme button outside the width-switched wrappers', async () => {
    await renderHeader();
    const button = screen.getByRole('button', { name: SITE_CONTROL_TEXT.darkTheme });
    expect(button.closest('.hidden, .md\\:hidden')).toBeNull();
  });
});
