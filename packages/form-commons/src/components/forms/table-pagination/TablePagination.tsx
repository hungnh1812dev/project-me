import * as React from 'react';
import { cn } from 'cn';
import { ChevronLeft, ChevronRight } from 'lucide-react';

import { IconButton } from '@/components/ui/IconButton';
import { NativeSelect } from '@/components/ui/NativeSelect';

export interface TablePaginationLabels {
  /** Accessible name of the navigation landmark. */
  nav: string;
  previous: string;
  next: string;
  /** "21-40 of 95". */
  range: (from: number, to: number, total: number) => string;
  /** Label of the rows-per-page select; needed when `pageSizeOptions` is given. */
  rowsPerPage?: string | undefined;
  /** Label of the page select and its "of N pages" text; the select shows only when given. */
  pageSelect?: { label: string; of: (totalPages: number) => string } | undefined;
}

export interface TablePaginationProps {
  /** 1-based. */
  page: number;
  pageSize: number;
  total: number;
  /** Rows on the current page (the last page may be short). */
  count: number;
  onPageChange: (page: number) => void;
  /** With `onPageSizeChange`, shows the rows-per-page select. */
  pageSizeOptions?: readonly number[] | undefined;
  onPageSizeChange?: ((pageSize: number) => void) | undefined;
  labels: TablePaginationLabels;
  className?: string | undefined;
}

/**
 * Rows per page, "from-to of total", page select and icon previous / next; the
 * parent owns `page` and `pageSize`. Below `sm` it wraps to two rows.
 */
function TablePagination({
  page,
  pageSize,
  total,
  count,
  onPageChange,
  pageSizeOptions,
  onPageSizeChange,
  labels,
  className,
}: TablePaginationProps) {
  const navRef = React.useRef<HTMLElement>(null);
  const pressedStepLabel = React.useRef<string | null>(null);
  const rowsPerPageId = React.useId();
  const pageSelectId = React.useId();
  const from = (page - 1) * pageSize + 1;
  const to = from + count - 1;
  const hasNext = page * pageSize < total;
  const totalPages = Math.max(1, Math.ceil(total / pageSize));
  const showRowsPerPage = pageSizeOptions !== undefined && onPageSizeChange !== undefined;
  const { pageSelect } = labels;

  // A pressed step button that becomes disabled is swapped for a wrapper and drops focus to
  // the page body, so move focus to the other step button.
  React.useEffect(() => {
    const pressed = pressedStepLabel.current;
    pressedStepLabel.current = null;
    if (pressed === null || navRef.current === null) return;
    const otherLabel = pressed === labels.next ? labels.previous : labels.next;
    const isPressedDisabled = pressed === labels.next ? !hasNext : page <= 1;
    if (!isPressedDisabled) return;
    const buttons = Array.from(navRef.current.querySelectorAll('button'));
    buttons.find((button) => button.getAttribute('aria-label') === otherLabel)?.focus();
  }, [page, hasNext, labels.next, labels.previous]);

  const goToStep = (stepLabel: string, nextPage: number) => {
    pressedStepLabel.current = stepLabel;
    onPageChange(nextPage);
  };
  return (
    <nav
      ref={navRef}
      aria-label={labels.nav}
      className={cn(
        'border-border flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t px-3 py-2 text-sm sm:flex-nowrap sm:justify-start',
        className,
      )}
    >
      {showRowsPerPage ? (
        <span className="order-4 flex items-center gap-2 sm:order-1">
          <label htmlFor={rowsPerPageId} className="text-muted-foreground whitespace-nowrap">
            {labels.rowsPerPage}
          </label>
          <NativeSelect
            id={rowsPerPageId}
            className="w-auto tabular-nums"
            value={pageSize}
            onChange={(event) => onPageSizeChange(Number(event.target.value))}
          >
            {pageSizeOptions.map((size) => (
              <option key={size} value={size}>
                {size}
              </option>
            ))}
          </NativeSelect>
        </span>
      ) : null}
      <span className="text-muted-foreground order-1 tabular-nums sm:order-2">
        {count === 0 ? labels.range(0, 0, total) : labels.range(from, to, total)}
      </span>
      {pageSelect ? (
        <span className="order-5 flex items-center gap-2 sm:order-3">
          <label htmlFor={pageSelectId} className="text-muted-foreground whitespace-nowrap">
            {pageSelect.label}
          </label>
          <NativeSelect
            id={pageSelectId}
            className="w-auto tabular-nums"
            value={Math.min(page, totalPages)}
            disabled={totalPages <= 1}
            onChange={(event) => onPageChange(Number(event.target.value))}
          >
            {Array.from({ length: totalPages }, (_, index) => index + 1).map((number) => (
              <option key={number} value={number}>
                {number}
              </option>
            ))}
          </NativeSelect>
          <span className="text-muted-foreground whitespace-nowrap tabular-nums">
            {pageSelect.of(totalPages)}
          </span>
        </span>
      ) : null}
      <span aria-hidden className="order-3 basis-full sm:hidden" />
      <span className="order-2 flex gap-2 sm:order-4 sm:ml-auto">
        <IconButton
          label={labels.previous}
          disabled={page <= 1}
          onClick={() => goToStep(labels.previous, page - 1)}
        >
          <ChevronLeft />
        </IconButton>
        <IconButton
          label={labels.next}
          disabled={!hasNext}
          onClick={() => goToStep(labels.next, page + 1)}
        >
          <ChevronRight />
        </IconButton>
      </span>
    </nav>
  );
}

export { TablePagination };
