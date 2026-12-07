import { beforeEach, describe, expect, it, vi } from 'vitest';

import { easeOutCubic, SCROLL_TO_TOP_DURATION_S } from './PageScroll';

type ScrollToOptions = { duration: number; easing: unknown; onComplete: () => void };

const lenis = {
  construct: vi.fn<(options: unknown) => void>(),
  scrollTo: vi.fn<(target: number, options: ScrollToOptions) => void>(),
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
    window.scrollTo = scrollToWindow as unknown as typeof window.scrollTo;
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
    lenis.scrollTo.mockImplementation((_target, options) => options.onComplete());

    await (
      await loadScrollPageToTop()
    )();

    expect(lenis.construct).toHaveBeenCalledTimes(1);
    expect(lenis.construct).toHaveBeenCalledWith({ smoothWheel: false, autoRaf: true });
    expect(lenis.scrollTo).toHaveBeenCalledWith(
      0,
      expect.objectContaining({ duration: SCROLL_TO_TOP_DURATION_S, easing: expect.any(Function) }),
    );
    const { easing } = lenis.scrollTo.mock.calls[0]![1];
    expect((easing as typeof easeOutCubic)(0.5)).toBe(easeOutCubic(0.5));
    expect(lenis.destroy).toHaveBeenCalledTimes(1);
    expect(scrollToWindow).not.toHaveBeenCalled();
  });

  it('resolves only after the scroll completes', async () => {
    setReducedMotion(false);
    mockLenisModule();
    let complete = () => {};
    lenis.scrollTo.mockImplementation((_target, options) => {
      complete = options.onComplete;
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

describe('easeOutCubic', () => {
  it('runs from 0 to 1 and decelerates', () => {
    expect(easeOutCubic(0)).toBe(0);
    expect(easeOutCubic(1)).toBe(1);
    expect(easeOutCubic(0.5)).toBeGreaterThan(0.5);
  });
});
