import type * as React from 'react';
import { cn } from 'cn';

import { Checkbox } from '@/components/ui/Checkbox';

import { SHEET_HEADER_CELL_CLASSES, SheetFrame } from './SheetFrame';
import { SheetHeaderCell } from './SheetHeaderCell';
import { SheetRow } from './SheetRow';
import { useRowSelection } from './useRowSelection';

export type SheetSortDirection = 'asc' | 'desc';

export interface SheetSort {
  key: string;
  direction: SheetSortDirection;
}

export interface SheetColumn<TRow> {
  /** Stable id; also the key reported to `onSortChange`. */
  key: string;
  header: React.ReactNode;
  renderCell: (row: TRow) => React.ReactNode;
  sortable?: boolean | undefined;
  /** Numbers read best right-aligned. */
  align?: 'left' | 'right' | undefined;
  /** Keeps short values such as dates on one line; the table scrolls sideways sooner instead. */
  noWrap?: boolean | undefined;
  /** The cell becomes the row's `th` (the row's name for screen readers). */
  rowHeader?: boolean | undefined;
}

export interface SortableSheetLabels {
  selectAll: string;
  /** `rowLabel(row)` goes in: "Select Ada Lovelace". */
  selectRow: (rowLabel: string) => string;
}

export interface SortableSheetProps<TRow> {
  /** Accessible name of the table (visually hidden). */
  caption: string;
  columns: readonly SheetColumn<TRow>[];
  rows: readonly TRow[];
  getRowId: (row: TRow) => string;
  /** Text naming a row, used in the checkbox label. */
  getRowLabel: (row: TRow) => string;
  sort?: SheetSort | null | undefined;
  onSortChange?: ((sort: SheetSort) => void) | undefined;
  /** Shows a checkbox column when `onSelectedChange` is given. */
  selectedIds?: ReadonlySet<string> | undefined;
  onSelectedChange?: ((next: Set<string>) => void) | undefined;
  /** Needed only when the sheet is selectable. */
  labels?: SortableSheetLabels | undefined;
  /** Dims the rows while a new page or sort loads. */
  busy?: boolean | undefined;
  className?: string | undefined;
}

/**
 * Data table with optional sortable headers and row selection. Sorting is
 * reported, not applied: the parent sorts (usually on the server) and passes
 * `rows` in order. Selection is by row id.
 */
function SortableSheet<TRow>({
  caption,
  columns,
  rows,
  getRowId,
  getRowLabel,
  sort,
  onSortChange,
  selectedIds,
  onSelectedChange,
  labels,
  busy = false,
  className,
}: SortableSheetProps<TRow>) {
  const selection = useRowSelection(rows.map(getRowId), selectedIds, onSelectedChange);

  return (
    <SheetFrame className={className}>
      <table
        aria-busy={busy || undefined}
        className="w-full border-separate border-spacing-0 text-sm"
      >
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            {selection.isSelectable ? (
              <th scope="col" className={cn(SHEET_HEADER_CELL_CLASSES, 'w-10')}>
                <span className="flex">
                  <Checkbox
                    aria-label={labels?.selectAll}
                    checked={selection.checkedState}
                    disabled={rows.length === 0}
                    onCheckedChange={selection.toggleAll}
                  />
                </span>
              </th>
            ) : null}
            {columns.map((column) => (
              <SheetHeaderCell
                key={column.key}
                column={column}
                sort={sort}
                onSortChange={onSortChange}
              />
            ))}
          </tr>
        </thead>
        {/* Only the rows dim: a see-through header would show the rows below it. */}
        <tbody className={cn('duration-fast transition-opacity', busy && 'opacity-60')}>
          {rows.map((row) => {
            const id = getRowId(row);
            return (
              <SheetRow
                key={id}
                row={row}
                columns={columns}
                isSelected={selection.isSelected(id)}
                selection={
                  selection.isSelectable
                    ? {
                        checkboxLabel: labels?.selectRow(getRowLabel(row)),
                        onToggle: () => selection.toggleRow(id),
                      }
                    : undefined
                }
              />
            );
          })}
        </tbody>
      </table>
    </SheetFrame>
  );
}

export { SortableSheet };
