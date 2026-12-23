import type { ComponentProps } from 'react';
import {
  Card,
  SortableSheet,
  type SheetColumn,
  type SheetSort,
  type SortableSheetLabels,
} from '@abyss/form-commons';
import { Pagination } from '@components/Pagination';
import type { DocumentListItem } from '@features/content/api/Content.api';

type PaginationProps = ComponentProps<typeof Pagination>;

/** The sortable, selectable table of one page of drafts with its paging bar. */
export function CollectionTable({
  caption,
  columns,
  rows,
  nameOf,
  sort,
  onSortChange,
  selection,
  labels,
  isBusy,
  setRegion,
  paging,
}: {
  caption: string;
  columns: SheetColumn<DocumentListItem>[];
  rows: DocumentListItem[];
  nameOf: (row: DocumentListItem) => string;
  sort: SheetSort;
  onSortChange: (sort: SheetSort) => void;
  /** Set only when the caller may run a bulk action. */
  selection?:
    | { selected: ReadonlySet<string>; onChange: (selected: ReadonlySet<string>) => void }
    | undefined;
  labels: SortableSheetLabels;
  isBusy: boolean;
  /** Ref callback of the element wrapping the table (the row menu returns focus into it). */
  setRegion: (element: HTMLDivElement | null) => void;
  /** Absent until the first page has loaded. */
  paging?: Omit<PaginationProps, 'count'> | undefined;
}) {
  return (
    <Card padding="flush" className="min-w-0 overflow-hidden shadow-card">
      <div ref={setRegion} tabIndex={-1} className="outline-none">
        <SortableSheet
          className="rounded-none border-0"
          caption={caption}
          columns={columns}
          rows={rows}
          getRowId={(row) => row.documentId}
          getRowLabel={nameOf}
          sort={sort}
          onSortChange={onSortChange}
          {...(selection === undefined
            ? {}
            : { selectedIds: selection.selected, onSelectedChange: selection.onChange })}
          labels={labels}
          busy={isBusy}
        />
      </div>
      {paging === undefined ? null : <Pagination {...paging} count={rows.length} />}
    </Card>
  );
}
