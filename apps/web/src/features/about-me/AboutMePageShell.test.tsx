import { render, screen } from '@testing-library/react';

import { AboutMePageScroll, PAGE_MAIN_ID, SkipToContent } from './AboutMePageShell';

const pathname = vi.hoisted(() => ({ current: '/about-me' }));
vi.mock('next/navigation', () => ({ usePathname: () => pathname.current }));

const pageScroll = vi.hoisted(() => ({
  start: vi.fn<() => Promise<void>>(),
  stop: vi.fn<() => void>(),
}));
vi.mock('@/lib/page/PageScroll', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/page/PageScroll')>()),
  startPageScroll: pageScroll.start,
  stopPageScroll: pageScroll.stop,
}));

beforeEach(() => {
  pathname.current = '/about-me';
  pageScroll.start.mockReset().mockResolvedValue();
  pageScroll.stop.mockReset();
  document.body.replaceChildren();
});

describe('SkipToContent', () => {
  it.each(['/about-me', '/about-me/projects', '/about-me/personal', '/about-me/projects/abc'])(
    'is a link to the main of %s',
    (path) => {
      pathname.current = path;
      render(<SkipToContent text="Skip to content" />);
      expect(screen.getByRole('link', { name: 'Skip to content' })).toHaveAttribute(
        'href',
        `#${PAGE_MAIN_ID}`,
      );
    },
  );

  it.each(['/', '/status', '/about-meow'])('is not on %s', (path) => {
    pathname.current = path;
    render(<SkipToContent text="Skip to content" />);
    expect(screen.queryByRole('link')).toBeNull();
  });
});

describe('AboutMePageScroll', () => {
  function addMain() {
    const main = document.createElement('main');
    main.id = PAGE_MAIN_ID;
    document.body.append(main);
    return main;
  }

  it('starts the page scroll on mount and stops it on leaving', () => {
    addMain();
    const { unmount } = render(<AboutMePageScroll />);
    expect(pageScroll.start).toHaveBeenCalledTimes(1);
    expect(pageScroll.stop).not.toHaveBeenCalled();
    unmount();
    expect(pageScroll.stop).toHaveBeenCalledTimes(1);
  });

  it('keeps the focus on the first load and moves it to main on a new page', async () => {
    // A fresh module: nothing was opened in this visit yet.
    vi.resetModules();
    const { AboutMePageScroll } = await import('./AboutMePageShell');
    const main = addMain();
    const { rerender } = render(<AboutMePageScroll />);
    expect(document.activeElement).not.toBe(main);

    pathname.current = '/about-me/projects';
    rerender(<AboutMePageScroll />);
    expect(document.activeElement).toBe(main);
  });

  it('moves the focus to main when coming from another section of the site', () => {
    const main = addMain();
    render(<AboutMePageScroll />).unmount();
    // The browser loaded one page already, so this mount is a move inside the site.
    render(<AboutMePageScroll />);
    expect(document.activeElement).toBe(main);
  });
});
