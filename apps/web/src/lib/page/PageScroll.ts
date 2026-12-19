export const SCROLL_TO_TOP_DURATION_S = 0.8;

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

export function easeOutCubic(progress: number): number {
  return 1 - (1 - progress) ** 3;
}

function scrollToTopInstantly(): void {
  window.scrollTo({ top: 0, behavior: 'instant' });
}

/** Smooth scroll to the top of the page; resolves when the scroll ends. Lenis loads only here, on demand. */
export async function scrollPageToTop(): Promise<void> {
  if (window.matchMedia(REDUCED_MOTION_QUERY).matches) {
    scrollToTopInstantly();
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
