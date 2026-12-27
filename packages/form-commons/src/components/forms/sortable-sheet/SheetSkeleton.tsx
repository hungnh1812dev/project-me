import { cn } from 'cn';

import { SHEET_CELL_CLASSES, SHEET_HEADER_CELL_CLASSES, SheetFrame } from './SheetFrame';
import type { SheetColumn } from './SortableSheet';

const DEFAULT_ROW_COUNT = 5;

export interface SheetSkeletonProps<TRow> {
  /** The columns of the sheet that is loading. */
  columns: readonly SheetColumn<TRow>[];
  /** Leaves room for the checkbox column. */
  isSelectable?: boolean | undefined;
  /** Bars per cell of the first column: 2 when its rows show a second line. */
  rowLines?: 1 | 2 | undefined;
  rowCount?: number | undefined;
  className?: string | undefined;
}

function CheckboxPlace() {
  return <span className="border-input/40 block size-4 rounded-sm border" />;
}

/** Stands in for a `SortableSheet` while it loads. Hidden from assistive tech: announce the loading next to it. */
function SheetSkeleton<TRow>({
  columns,
  isSelectable = false,
  rowLines = 1,
  rowCount = DEFAULT_ROW_COUNT,
  className,
}: SheetSkeletonProps<TRow>) {
  return (
    <SheetFrame aria-hidden="true" data-slot="sheet-skeleton" className={className}>
      <table className="w-full border-separate border-spacing-0 text-sm">
        <thead>
          <tr>
            {isSelectable ? (
              <th className={cn(SHEET_HEADER_CELL_CLASSES, 'w-10')}>
                <CheckboxPlace />
              </th>
            ) : null}
            {columns.map((column) => (
              <th
                key={column.key}
                className={cn(SHEET_HEADER_CELL_CLASSES, column.align === 'right' && 'text-right')}
              >
                {column.header}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {Array.from({ length: rowCount }, (_, row) => (
            <tr key={row} className="group/row">
              {isSelectable ? (
                <td className={cn(SHEET_CELL_CLASSES, 'w-10')}>
                  <CheckboxPlace />
                </td>
              ) : null}
              {columns.map((column, index) => (
                <td key={column.key} className={SHEET_CELL_CLASSES}>
                  <span
                    className={cn(
                      'rounded-item bg-accent-pressed block h-4 w-2/3 max-w-40 animate-pulse',
                      column.align === 'right' && 'ml-auto',
                    )}
                  />
                  {index === 0 && rowLines === 2 ? (
                    <span className="rounded-item bg-accent-pressed mt-1.5 block h-3 w-1/2 max-w-32 animate-pulse" />
                  ) : null}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </SheetFrame>
  );
}

export { SheetSkeleton };
