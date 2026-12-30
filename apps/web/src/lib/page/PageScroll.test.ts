import { beforeEach, describe, expect, it, vi } from 'vitest';

import { easeOutCubic, SCROLL_TO_TOP_DURATION_S } from './PageScroll';

type PageScrollModule = typeof import('./PageScroll');

type ScrollToOptions = { duration: number; easing: unknown; onComplete?: () => void };

const lenis = {
  construct: vi.fn<(options: unknown) => void>(),
  scrollTo: vi.fn<(target: number | HTMLElement, options: ScrollToOptions) => void>(),
  destroy: vi.fn<() => void>(),
  loaded: vi.fn<() => void>(),
};
const scrollToWindow = vi.fn<(options: unknown) => void>();

function setReducedMotion(isReduced: boolean) {
  window.matchMedia = vi
    .fn<() => { matches: boolean }>()
    .mockReturnValue({ matches: isReduced }) as unknown as typeof window.matchMedia;
}

function mockLenisModule() {
  vi.doMock('lenis', () => {
    lenis.loaded();
    return {
      default: class {
        constructor(options: unknown) {
          lenis.construct(options);
        }
        scrollTo = lenis.scrollTo;
        destroy = lenis.destroy;
      },
    };
  });
}

async function loadScrollPageToTop() {
  return (await import('./PageScroll')).scrollPageToTop;
}

describe('scrollPageToTop', () => {
  beforeEach(() => {
    vi.resetModules();
    vi.resetAllMocks();
    vi.doUnmock('lenis');
    window.scrollTo = scrollToWindow;
  });

  it('scrolls instantly and never loads lenis under reduced motion', async () => {
    setReducedMotion(true);
    mockLenisModule();

    await (
      await loadScrollPageToTop()
    )();

    expect(scrollToWindow).toHaveBeenCalledWith({ top: 0, behavior: 'instant' });
    expect(lenis.loaded).not.toHaveBeenCalled();
  });

  it('scrolls with one lenis instance, the duration and the easing, then destroys it', async () => {
    setReducedMotion(false);
    mockLenisModule();
    lenis.scrollTo.mockImplementation((_target, options) => options.onComplete?.());

    await (
      await loadScrollPageToTop()
    )();

    expect(lenis.construct).toHaveBeenCalledTimes(1);
    expect(lenis.construct).toHaveBeenCalledWith({ smoothWheel: false, autoRaf: true });
    expect(lenis.scrollTo).toHaveBeenCalledWith(
      0,
      expect.objectContaining({
        duration: SCROLL_TO_TOP_DURATION_S,
        easing: expect.any(Function) as unknown,
      }),
    );
    expect(lenis.destroy).toHaveBeenCalledTimes(1);
    expect(scrollToWindow).not.toHaveBeenCalled();
  });

  it('resolves only after the scroll completes', async () => {
    setReducedMotion(false);
    mockLenisModule();
    let complete = () => {};
    lenis.scrollTo.mockImplementation((_target, options) => {
      complete = options.onComplete ?? complete;
    });
    const onResolved = vi.fn<() => void>();

    const promise = (await loadScrollPageToTop())().then(onResolved);
    await vi.waitFor(() => expect(lenis.scrollTo).toHaveBeenCalled());
    expect(onResolved).not.toHaveBeenCalled();
    expect(lenis.destroy).not.toHaveBeenCalled();

    complete();
    await promise;

    expect(onResolved).toHaveBeenCalled();
    expect(lenis.destroy).toHaveBeenCalledTimes(1);
  });

  it('falls back to the instant scroll when the import fails', async () => {
    setReducedMotion(false);
    vi.doMock('lenis', () => {
      throw new Error('chunk failed');
    });

    await (
      await loadScrollPageToTop()
    )();

    expect(scrollToWindow).toHaveBeenCalledWith({ top: 0, behavior: 'instant' });
    expect(lenis.construct).not.toHaveBeenCalled();
  });
});

describe('the page scroll of the About me pages', () => {
  const instances: { options: { prevent: (node: HTMLElement) => boolean } }[] = [];

  beforeEach(() => {
    vi.resetModules();
    vi.resetAllMocks();
    instances.length = 0;
    document.body.replaceChildren();
    window.scrollTo = scrollToWindow;
    vi.doMock('lenis', () => ({
      default: class {
        constructor(options: { prevent: (node: HTMLElement) => boolean }) {
          lenis.construct(options);
          instances.push({ options });
        }
        scrollTo = lenis.scrollTo;
        destroy = lenis.destroy;
      },
    }));
  });

  async function loadPageScroll(): Promise<PageScrollModule> {
    return import('./PageScroll');
  }

  it('starts one instance however often it is started, and stops it on leaving', async () => {
    setReducedMotion(false);
    const pageScroll = await loadPageScroll();

    await Promise.all([pageScroll.startPageScroll(), pageScroll.startPageScroll()]);
    await pageScroll.startPageScroll();
    expect(lenis.construct).toHaveBeenCalledTimes(1);
    expect(lenis.construct).toHaveBeenCalledWith(expect.objectContaining({ autoRaf: true }));

    pageScroll.stopPageScroll();
    expect(lenis.destroy).toHaveBeenCalledTimes(1);

    await pageScroll.startPageScroll();
    expect(lenis.construct).toHaveBeenCalledTimes(2);
  });

  it('starts nothing when it is stopped before the chunk arrives', async () => {
    setReducedMotion(false);
    const pageScroll = await loadPageScroll();

    const starting = pageScroll.startPageScroll();
    pageScroll.stopPageScroll();
    await starting;

    expect(lenis.construct).not.toHaveBeenCalled();
  });

  it('never loads lenis under reduced motion and jumps to a section at once', async () => {
    setReducedMotion(true);
    const pageScroll = await loadPageScroll();
    const section = document.createElement('section');
    section.id = 'overview';
    const scrollIntoView = vi.fn<typeof section.scrollIntoView>();
    section.scrollIntoView = scrollIntoView;
    document.body.append(section);

    await pageScroll.startPageScroll();
    pageScroll.jumpToSection('overview');

    expect(lenis.construct).not.toHaveBeenCalled();
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'instant' });
    expect(document.activeElement).toBe(section);
    expect(window.location.hash).toBe('#overview');
  });

  it('uses the running instance for a section link and for back to top', async () => {
    setReducedMotion(false);
    lenis.scrollTo.mockImplementation((_target, options) => options.onComplete?.());
    const pageScroll = await loadPageScroll();
    const section = document.createElement('section');
    section.id = 'how-it-works';
    document.body.append(section);

    await pageScroll.startPageScroll();
    pageScroll.jumpToSection('how-it-works');
    await pageScroll.scrollPageToTop();

    expect(lenis.scrollTo).toHaveBeenCalledWith(section, expect.any(Object));
    expect(lenis.scrollTo).toHaveBeenCalledWith(0, expect.any(Object));
    expect(lenis.construct).toHaveBeenCalledTimes(1);
    expect(lenis.destroy).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(section);
  });

  it('leaves dialogs and marked lists to their own scroll', async () => {
    setReducedMotion(false);
    const pageScroll = await loadPageScroll();
    await pageScroll.startPageScroll();
    const { prevent } = instances[0]!.options;
    const dialog = document.createElement('div');
    dialog.setAttribute('role', 'dialog');
    const list = document.createElement('nav');
    list.dataset['lenisPrevent'] = '';
    const plain = document.createElement('p');
    document.body.append(dialog, list, plain);

    expect(prevent(dialog)).toBe(true);
    expect(prevent(list)).toBe(true);
    expect(prevent(plain)).toBe(false);
  });
});

describe('easeOutCubic', () => {
  it('runs from 0 to 1 and decelerates', () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(0.5)).toBeGreaterThan(0.5);
  });
});
