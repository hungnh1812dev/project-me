import type Lenis from 'lenis';

export const SCROLL_TO_TOP_DURATION_S = 0.8;
export const SECTION_SCROLL_DURATION_S = 1;

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

export function easeOutCubic(progress: number): number {
  return 1 - (1 - progress) ** 3;
}

/** Dialogs and marked lists scroll by themselves while the page scroll runs (AM-17). */
const OWN_SCROLL_SELECTOR = '[role="dialog"], [role="alertdialog"], [data-lenis-prevent]';

/** The one running instance of the About me pages; `null` anywhere else. */
let runningLenis: Lenis | null = null;
let isScrollWanted = false;
let isScrollLoading = false;

function isReducedMotion(): boolean {
  return window.matchMedia(REDUCED_MOTION_QUERY).matches;
}

/** Starts the smooth wheel scroll of the About me pages; at most one instance, none under reduced motion. */
export async function startPageScroll(): Promise<void> {
  isScrollWanted = true;
  if (runningLenis !== null || isScrollLoading || isReducedMotion()) return;
  isScrollLoading = true;
  try {
    const LenisClass = (await import('lenis')).default;
    if (!isScrollWanted || runningLenis !== null) return;
    runningLenis = new LenisClass({
      autoRaf: true,
      prevent: (node) => node.closest(OWN_SCROLL_SELECTOR) !== null,
    });
  } catch {
    // The chunk failed: the page keeps its native scroll.
  } finally {
    isScrollLoading = false;
  }
}

/** Ends the smooth wheel scroll and gives the page its native scroll back. */
export function stopPageScroll(): void {
  isScrollWanted = false;
  runningLenis?.destroy();
  runningLenis = null;
}

/** Moves the focus to an element without scrolling; it shows no ring when it only receives the focus. */
export function focusWithoutScroll(element: HTMLElement | null): void {
  if (element === null) return;
  if (!element.hasAttribute('tabindex')) element.setAttribute('tabindex', '-1');
  element.focus({ preventScroll: true });
}

/** A section link: scrolls to the section (smoothly while the page scroll runs), moves the focus there, sets the address. */
export function jumpToSection(anchor: string): void {
  const section = document.getElementById(anchor);
  if (section === null) return;
  if (runningLenis !== null) {
    runningLenis.scrollTo(section, {
      duration: SECTION_SCROLL_DURATION_S,
      easing: easeOutCubic,
    });
  } else {
    section.scrollIntoView({ behavior: 'instant' });
  }
  focusWithoutScroll(section);
  window.history.replaceState(null, '', `#${anchor}`);
}

function scrollToTopInstantly(): void {
  window.scrollTo({ top: 0, behavior: 'instant' });
}

/** Smooth scroll to the top of the page; resolves when the scroll ends. Lenis loads only here, on demand. */
export async function scrollPageToTop(): Promise<void> {
  if (isReducedMotion()) {
    scrollToTopInstantly();
    return;
  }

  if (runningLenis !== null) {
    const lenis = runningLenis;
    await new Promise<void>((resolve) => {
      lenis.scrollTo(0, {
        duration: SCROLL_TO_TOP_DURATION_S,
        easing: easeOutCubic,
        onComplete: () => resolve(),
      });
    });
    return;
  }

  let LenisClass: typeof import('lenis').default;
  try {
    LenisClass = (await import('lenis')).default;
  } catch {
    scrollToTopInstantly();
    return;
  }

  await new Promise<void>((resolve) => {
    const lenis = new LenisClass({ smoothWheel: false, autoRaf: true });
    lenis.scrollTo(0, {
      duration: SCROLL_TO_TOP_DURATION_S,
      easing: easeOutCubic,
      onComplete: () => {
        lenis.destroy();
        resolve();
      },
    });
  });
}
