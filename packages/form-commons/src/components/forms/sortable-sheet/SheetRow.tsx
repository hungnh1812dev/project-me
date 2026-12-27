import { cn } from 'cn';

import { Checkbox } from '@/components/ui/Checkbox';

import { SHEET_CELL_CLASSES } from './SheetFrame';
import type { SheetColumn } from './SortableSheet';

interface SheetRowProps<TRow> {
  row: TRow;
  columns: readonly SheetColumn<TRow>[];
  isSelected: boolean;
  /** Present only when the sheet is selectable. */
  selection?: { checkboxLabel: string | undefined; onToggle: () => void } | undefined;
}

function SheetRow<TRow>({ row, columns, isSelected, selection }: SheetRowProps<TRow>) {
  return (
    <tr
      data-state={isSelected ? 'selected' : undefined}
      className="group/row duration-fast hover:bg-accent data-[state=selected]:bg-info-soft transition-colors"
    >
      {selection !== undefined ? (
        <td className={cn(SHEET_CELL_CLASSES, 'w-10')}>
          <span className="flex">
            <Checkbox
              aria-label={selection.checkboxLabel}
              checked={isSelected}
              onCheckedChange={selection.onToggle}
            />
          </span>
        </td>
      ) : null}
      {columns.map((column) => {
        const Cell = column.rowHeader === true ? 'th' : 'td';
        return (
          <Cell
            key={column.key}
            scope={column.rowHeader === true ? 'row' : undefined}
            className={cn(
              SHEET_CELL_CLASSES,
              'tabular-nums',
              column.rowHeader === true ? 'text-left font-medium' : 'text-muted-foreground',
              column.align === 'right' && 'text-right',
              column.noWrap === true && 'whitespace-nowrap',
            )}
          >
            {column.renderCell(row)}
          </Cell>
        );
      })}
    </tr>
  );
}

export { SheetRow };
