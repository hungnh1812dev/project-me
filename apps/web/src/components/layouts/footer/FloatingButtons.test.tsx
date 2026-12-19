import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { vi } from 'vitest';

import { SITE_CONTROL_TEXT } from '../../../config/fallback/LastResort.constants';
import type { ShownFooterLink } from '../../../features/site-footer/Footer.graphql';
import { scrollPageToTop } from '../../../lib/page/PageScroll';
import { FloatingButtons } from './FloatingButtons';

vi.mock('../../../lib/page/PageScroll', () => ({
  scrollPageToTop: vi.fn<typeof scrollPageToTop>(),
}));

const LINKS: ShownFooterLink[] = [
  { label: 'Email', url: 'mailto:hello@example.com', isMail: true, isExternal: false },
  { label: 'Project', url: 'https://example.com', isMail: false, isExternal: true },
  { label: 'Notes', url: '/notes', isMail: false, isExternal: false },
];

const resizeObservers: {
  observe: ReturnType<typeof vi.fn>;
  disconnect: ReturnType<typeof vi.fn>;
}[] = [];

beforeEach(() => {
  resizeObservers.length = 0;
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe = vi.fn<(target: Element) => void>();
      unobserve = vi.fn<(target: Element) => void>();
      disconnect = vi.fn<() => void>();
      constructor() {
        resizeObservers.push(this);
      }
    },
  );
  vi.mocked(scrollPageToTop).mockReset().mockResolvedValue();
  window.scrollY = 0;
});

afterEach(() => {
  vi.unstubAllGlobals();
  document.querySelectorAll('[data-consent-banner], #site-home-link').forEach((el) => el.remove());
});

const backToTop = () =>
  screen.getByRole('button', { name: SITE_CONTROL_TEXT.backToTop, hidden: true });

async function scrollTo(y: number) {
  window.scrollY = y;
  await act(async () => {
    window.dispatchEvent(new Event('scroll'));
    await new Promise((resolve) => requestAnimationFrame(resolve));
  });
}

describe('FloatingButtons', () => {
  it('shows no quick-links button without links', () => {
    render(<FloatingButtons links={[]} />);
    expect(screen.queryByRole('button', { name: SITE_CONTROL_TEXT.quickLinks })).toBeNull();
    expect(backToTop()).toBeInTheDocument();
  });

  it('is hidden in print', () => {
    const { container } = render(<FloatingButtons links={LINKS} />);
    expect(container.firstElementChild).toHaveClass('print:hidden', 'fixed', 'z-30');
  });

  describe('quick links menu', () => {
    it('says it opens a menu and whether it is open', async () => {
      const user = userEvent.setup();
      render(<FloatingButtons links={LINKS} />);
      const trigger = screen.getByRole('button', { name: SITE_CONTROL_TEXT.quickLinks });
      expect(trigger).toHaveAttribute('aria-haspopup', 'menu');
      expect(trigger).toHaveAttribute('aria-expanded', 'false');
      await user.click(trigger);
      expect(trigger).toHaveAttribute('aria-expanded', 'true');
      expect(screen.getAllByRole('menuitem').map((item) => item.textContent)).toEqual([
        'Email',
        'Project',
        'Notes',
      ]);
    });

    it('gives external links a safe rel and plain links none', async () => {
      const user = userEvent.setup();
      render(<FloatingButtons links={LINKS} />);
      await user.click(screen.getByRole('button', { name: SITE_CONTROL_TEXT.quickLinks }));
      expect(screen.getByRole('menuitem', { name: 'Project' })).toHaveAttribute(
        'rel',
        'noopener noreferrer',
      );
      expect(screen.getByRole('menuitem', { name: 'Notes' })).not.toHaveAttribute('rel');
    });

    it('closes on Escape and returns the focus to the button', async () => {
      const user = userEvent.setup();
      render(<FloatingButtons links={LINKS} />);
      const trigger = screen.getByRole('button', { name: SITE_CONTROL_TEXT.quickLinks });
      await user.click(trigger);
      await user.keyboard('{Escape}');
      await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
      expect(trigger).toHaveFocus();
    });

    it('closes on an outside click', async () => {
      const user = userEvent.setup();
      render(<FloatingButtons links={LINKS} />);
      await user.click(screen.getByRole('button', { name: SITE_CONTROL_TEXT.quickLinks }));
      await user.click(document.body);
      await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    });

    it('closes when a link is clicked', async () => {
      const user = userEvent.setup();
      render(<FloatingButtons links={LINKS} />);
      await user.click(screen.getByRole('button', { name: SITE_CONTROL_TEXT.quickLinks }));
      const notes = screen.getByRole('menuitem', { name: 'Notes' });
      // Runs after React's handler, which closes the menu; stops jsdom from navigating.
      const stopNavigation = (event: Event) => event.preventDefault();
      document.addEventListener('click', stopNavigation);
      await user.click(notes);
      document.removeEventListener('click', stopNavigation);
      await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    });
  });

  describe('back to top', () => {
    it('leaves the flex column while hidden so the quick links sit 24px from the bottom, and returns once shown', async () => {
      render(<FloatingButtons links={[]} />);
      expect(backToTop()).toHaveClass('absolute');
      await scrollTo(window.innerHeight + 1);
      expect(backToTop()).not.toHaveClass('absolute');
    });

    it('is inert (out of the tab order and the accessibility tree) until scrolled past one viewport', async () => {
      render(<FloatingButtons links={[]} />);
      expect(backToTop()).toHaveAttribute('inert');
      await scrollTo(window.innerHeight);
      expect(backToTop()).toHaveAttribute('inert');
      await scrollTo(window.innerHeight + 1);
      expect(screen.getByRole('button', { name: SITE_CONTROL_TEXT.backToTop })).not.toHaveAttribute(
        'inert',
      );
      await scrollTo(0);
      expect(backToTop()).toHaveAttribute('inert');
    });

    it('scrolls to the top, then focuses the home link', async () => {
      const home = document.createElement('a');
      home.id = 'site-home-link';
      home.href = '/';
      document.body.append(home);
      render(<FloatingButtons links={[]} />);
      await scrollTo(window.innerHeight + 10);
      fireEvent.click(screen.getByRole('button', { name: SITE_CONTROL_TEXT.backToTop }));
      await waitFor(() => expect(home).toHaveFocus());
      expect(scrollPageToTop).toHaveBeenCalledOnce();
    });
  });

  describe('consent banner', () => {
    const addBanner = (box: Partial<DOMRect>) => {
      const banner = document.createElement('section');
      banner.setAttribute('data-consent-banner', '');
      banner.getBoundingClientRect = () => ({ left: 0, right: 0, top: 0, ...box }) as DOMRect;
      document.body.append(banner);
      return banner;
    };
    const stack = (container: HTMLElement) => container.firstElementChild as HTMLElement;
    const stubStackBox = (el: HTMLElement) => {
      el.getBoundingClientRect = () => ({ left: 900, right: 944 }) as DOMRect;
    };

    it('lifts the stack above a banner that overlaps it, and drops back when it goes', async () => {
      const { container } = render(<FloatingButtons links={LINKS} />);
      stubStackBox(stack(container));
      const banner = addBanner({ left: 0, right: 1000, top: window.innerHeight - 100 });
      await waitFor(() => expect(stack(container).style.bottom).toBe('124px'));
      banner.remove();
      await waitFor(() => expect(stack(container).style.bottom).toBe(''));
    });

    it('stays put for a banner that does not reach the stack horizontally', async () => {
      const { container } = render(<FloatingButtons links={LINKS} />);
      stubStackBox(stack(container));
      addBanner({ left: 0, right: 500, top: window.innerHeight - 100 });
      await act(async () => {
        await Promise.resolve();
      });
      expect(stack(container).style.bottom).toBe('');
    });

    it('disconnects both observers on unmount', () => {
      const disconnect = vi.spyOn(MutationObserver.prototype, 'disconnect');
      const { unmount } = render(<FloatingButtons links={LINKS} />);
      unmount();
      expect(disconnect).toHaveBeenCalled();
      expect(resizeObservers[0]?.disconnect).toHaveBeenCalled();
    });
  });
});
