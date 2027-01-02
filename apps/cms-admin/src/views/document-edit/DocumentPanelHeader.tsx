import { useLayoutEffect, useRef, type ReactNode } from 'react';
import { TOAST_TOP_VARIABLE } from '@abyss/form-commons';

/** Space kept between the header and a toast shown below it. */
const TOAST_GAP = '0.5rem';

/**
 * Pushes the toasts below this header while it is mounted. The offset is the header's own
 * bottom edge: it sits lower in the page flow until it sticks under the top bar.
 */
function useToastBelowHeader() {
  const headerRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const header = headerRef.current;
    if (!header) return undefined;
    const root = document.documentElement;
    const update = () =>
      root.style.setProperty(
        TOAST_TOP_VARIABLE,
        `calc(${Math.round(header.getBoundingClientRect().bottom)}px + ${TOAST_GAP})`,
      );
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(update);
    observer?.observe(header);
    return () => {
      observer?.disconnect();
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
      root.style.removeProperty(TOAST_TOP_VARIABLE);
    };
  }, []);
  return headerRef;
}

/**
 * The edit page's sticky header (CE-18): the type name, cut to one line, then its status
 * badge at the left, the actions at the right. It holds just under the top bar.
 */
export function DocumentPanelHeader({
  title,
  badge,
  actions,
}: {
  title: ReactNode;
  /** Publish state shown right after the name, or under it on a phone; never cut. */
  badge?: ReactNode;
  actions?: ReactNode;
}) {
  const headerRef = useToastBelowHeader();
  return (
    <div
      ref={headerRef}
      className="sticky top-(--top-bar-height) z-10 flex min-w-0 items-center justify-between gap-3 rounded-surface border border-border bg-card/90 px-4 py-3 shadow-card backdrop-blur-md sm:px-6 forced-colors:border"
    >
      <div className="flex min-w-0 flex-1 flex-col items-start gap-1 sm:flex-row sm:items-center sm:gap-3">
        <h1
          tabIndex={-1}
          className="m-0 max-w-full min-w-0 truncate text-xl leading-6.5 font-medium text-foreground outline-none"
        >
          {title}
        </h1>
        {badge === undefined ? null : <span className="shrink-0">{badge}</span>}
      </div>
      {actions === undefined ? null : <div className="shrink-0">{actions}</div>}
    </div>
  );
}
