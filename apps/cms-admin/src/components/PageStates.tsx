import type { ReactNode } from 'react';
import {
  Button,
  Card,
  FormAlert,
  SheetSkeleton,
  type SheetColumn,
  type SheetSkeletonProps,
} from '@abyss/form-commons';
import { COMMON_TEXT } from '@config/locales';

/** Page title block of a list page. */
export function PageHeader({
  title,
  description,
  badge,
  action,
}: {
  title: ReactNode;
  description?: ReactNode;
  /** Small status shown right after the title, outside the heading text. */
  badge?: ReactNode;
  action?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 pb-1">
      {/* Wraps the action below the text when both no longer fit side by side. */}
      <div className="grid min-w-0 flex-1 basis-72 gap-1">
        <div className="flex flex-wrap items-center gap-3">
          <h1
            tabIndex={-1}
            className="m-0 text-xl leading-6.5 font-medium break-words text-foreground outline-none"
          >
            {title}
          </h1>
          {badge}
        </div>
        {description === undefined ? null : <PageDescription>{description}</PageDescription>}
      </div>
      {action === undefined ? null : <div className="max-w-full">{action}</div>}
    </div>
  );
}

/** The one-line explanation under a page title. */
export function PageDescription({ children }: { children: ReactNode }) {
  return (
    <p className="m-0 max-w-prose text-sm leading-relaxed text-muted-foreground">{children}</p>
  );
}

/** Stands in for a page title that is not known yet; announces `label` to screen readers. */
export function TitleSkeleton({ label }: { label: string }) {
  return (
    <>
      <span aria-hidden="true" className="block h-8 w-48 animate-pulse rounded-item bg-muted" />
      <span className="sr-only">{label}</span>
    </>
  );
}

/**
 * The card of a list's table and its pagination. It clips instead of scrolling, so the table
 * header can stick to the page and only a table wider than the card scrolls (ADM-17, ADM-20).
 */
export function TableCard({ children }: { children: ReactNode }) {
  return (
    <Card padding="flush" className="relative min-w-0 overflow-clip">
      {children}
    </Card>
  );
}

const BLANK_COLUMNS: readonly SheetColumn<never>[] = ['first', 'second', 'third'].map((key) => ({
  key,
  header: null,
  renderCell: () => null,
}));

/** Placeholder rows of the table that is loading, under its real headers when the columns are known. */
export function TableSkeleton<TRow>({
  label,
  columns,
  isSelectable,
  rowLines,
}: {
  label: string;
} & Partial<Pick<SheetSkeletonProps<TRow>, 'columns' | 'isSelectable' | 'rowLines'>>) {
  const look = { isSelectable, rowLines, className: 'rounded-none border-0' };
  return (
    <div aria-busy="true" aria-live="polite" className="min-w-0">
      <span className="sr-only">{label}</span>
      <TableCard>
        {columns === undefined ? (
          <SheetSkeleton columns={BLANK_COLUMNS} {...look} />
        ) : (
          <SheetSkeleton columns={columns} {...look} />
        )}
      </TableCard>
    </div>
  );
}

/** Nothing to show yet, or a feature not configured: a title, an optional hint and icon in a card. */
export function EmptyState({
  title,
  hint,
  icon,
  action,
}: {
  title: ReactNode;
  hint?: ReactNode;
  /** What the user can do next, such as clearing a filter. */
  action?: ReactNode;
  /** Decorative icon above the title; the caller sets `aria-hidden`. */
  icon?: ReactNode;
}) {
  return (
    <Card className="flex flex-col items-center justify-center gap-2 py-12 text-center">
      {icon ? <div className="text-muted-foreground/60">{icon}</div> : null}
      <p className="m-0 text-sm font-medium text-foreground">{title}</p>
      {hint === undefined ? null : (
        <p className="m-0 max-w-sm text-xs text-muted-foreground">{hint}</p>
      )}
      {action === undefined ? null : <div className="mt-2">{action}</div>}
    </Card>
  );
}

/** Failed load with a retry. */
export function LoadError({
  message,
  onRetry,
  isRetrying,
}: {
  message: string;
  onRetry: () => void;
  isRetrying: boolean;
}) {
  return (
    <div className="grid justify-items-start gap-3">
      <FormAlert tone="error">{message}</FormAlert>
      <Button type="button" loading={isRetrying} onClick={onRetry}>
        {COMMON_TEXT.common.retry}
      </Button>
    </div>
  );
}
