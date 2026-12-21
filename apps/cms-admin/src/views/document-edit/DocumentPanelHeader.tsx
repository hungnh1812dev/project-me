import type { ReactNode } from 'react';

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
  /** Publish state shown right after the name; never cut. */
  badge?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <div className="sticky top-(--top-bar-height) z-10 flex items-center justify-between gap-3 rounded-surface border border-border bg-card/85 px-4 py-3 shadow-card backdrop-blur-md sm:px-6 forced-colors:border">
      <div className="flex min-w-0 items-center gap-3">
        <h1
          tabIndex={-1}
          className="m-0 min-w-0 truncate text-xl font-bold tracking-tight text-foreground outline-none sm:text-2xl"
        >
          {title}
        </h1>
        {badge === undefined ? null : <span className="shrink-0">{badge}</span>}
      </div>
      {actions === undefined ? null : <div className="shrink-0">{actions}</div>}
    </div>
  );
}
