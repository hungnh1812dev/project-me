import { useState, type ReactNode } from 'react';
import { BulkActionBar, Button, FormAlert } from '@abyss/form-commons';
import { EmptyState, LoadError, TableSkeleton } from '@components/PageStates';
import { useRestoreFocus } from '@components/useRestoreFocus';
import { useScreenText } from '@config/locales';
import {
  CONTENT_WILDCARD_SUBJECT,
  isForbidden,
  useCallerAccess,
  type PermissionAction,
} from '@features/access';
import { BULK_ACTION } from '@features/content/Content.constants';
import { isMissing } from '@features/content/Content.errors';
import { useParams } from 'react-router';

import { BulkBanner } from './bulk/BulkBanner';
import { BulkCreateDialog } from './bulk/BulkCreateDialog';
import { BulkDeleteDialog } from './bulk/BulkDeleteDialog';
import { useBulkRun } from './bulk/useBulkRun';
import { collectionColumnsOf, documentNameOf } from './Collection.columns';
import { CollectionHeading } from './CollectionHeading';
import { CollectionTable } from './CollectionTable';
import { LIST_TOOLBAR_CLASSES, ListFilters } from './ListFilters';
import { useRowActions } from './RowActionsMenu';
import { useCollectionList } from './useCollectionList';

/**
 * `/content/:slug`: the draft list of a collection with sortable
 * columns, paging, bulk publish / unpublish / delete and JSON import.
 */
export function CollectionListPage({
  renderSingleType,
}: {
  /** The page of a single type (a view imports no other view, so the route wiring passes it). */
  renderSingleType: (slug: string) => ReactNode;
}) {
  const text = useScreenText('content');
  const copy = text.content;
  const list = copy.collection;
  const bulkCopy = copy.bulk;
  const { slug = '' } = useParams();
  const caller = useCallerAccess();
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  // Controlled dialogs have no trigger, so Radix cannot restore focus itself.
  const { rememberOpener, restoreFocus } = useRestoreFocus();

  const {
    type,
    draftAndPublish,
    readsDrafts,
    isCollection,
    documents,
    valueFields,
    rows,
    meta,
    page,
    sort,
    selected,
    selectedRows,
    setSelected,
    clearSelection,
    pageSizes,
    changePage,
    changePageSize,
    changeSort,
    showFirstPageByUpdated,
    filterColumns,
    filterRows,
    hasAppliedFilters,
    filterRefusal,
    canAddFilter,
    addFilter,
    changeFilter,
    removeFilter,
    clearFilters,
  } = useCollectionList(slug);

  const can = (action: PermissionAction) =>
    caller.isReady && (caller.can(slug, action) || caller.can(CONTENT_WILDCARD_SUBJECT, action));
  const canCreate = !caller.isReadOnly && can('create');
  const allowed = {
    publish: !caller.isReadOnly && draftAndPublish && can('publish'),
    unpublish: !caller.isReadOnly && draftAndPublish && can('unpublish'),
    delete: !caller.isReadOnly && can('delete'),
  };
  const selectable = allowed.publish || allowed.unpublish || allowed.delete;

  const bulk = useBulkRun({
    slug,
    valueFields,
    selectedRows,
    onSelectFailed: setSelected,
    allowed,
    onDeleteRequested: () => {
      rememberOpener(document.activeElement);
      setIsConfirmingDelete(true);
    },
  });

  const displayName = type.data?.displayName ?? '';
  const nameOf = (row: (typeof rows)[number]) => documentNameOf(valueFields, row, text);
  const {
    setRegion: setTableRegion,
    hasAnyActions,
    renderRowActions,
    dialog: rowActionsDialog,
  } = useRowActions({
    slug,
    rows,
    nameOf,
    draftAndPublish,
    rights: {
      update: !caller.isReadOnly && can('update'),
      publish: allowed.publish,
      unpublish: allowed.unpublish,
      delete: allowed.delete,
    },
  });
  const columns = collectionColumnsOf(
    slug,
    valueFields,
    draftAndPublish && rows.some((row) => row.publishState !== undefined),
    text,
    hasAnyActions ? renderRowActions : undefined,
  );
  // Before the rows arrive only the type and the rights say which columns come.
  const skeletonColumns = collectionColumnsOf(
    slug,
    valueFields,
    readsDrafts,
    text,
    selectable || (!caller.isReadOnly && can('update')) ? () => null : undefined,
  );

  const heading = (
    <CollectionHeading
      slug={slug}
      type={type}
      draftAndPublish={draftAndPublish}
      isReadOnly={caller.isReadOnly}
      canAddDocuments={canCreate && isCollection}
      onImport={(opener) => {
        rememberOpener(opener);
        bulk.clearBanner();
        setIsImporting(true);
      }}
    />
  );

  if (type.isPending) {
    return (
      <div className="grid gap-6">
        {heading}
        <div className="grid gap-3">
          <div className={LIST_TOOLBAR_CLASSES} />
          <TableSkeleton label={list.loading} />
        </div>
      </div>
    );
  }
  if (type.isError) {
    return (
      <div className="grid gap-6">
        {heading}
        {isMissing(type.error) ? (
          <FormAlert tone="info">{copy.typeNotFound}</FormAlert>
        ) : (
          <LoadError
            message={list.loadFailed}
            isRetrying={type.isFetching}
            onRetry={() => void type.refetch()}
          />
        )}
      </div>
    );
  }
  if (!isCollection) return renderSingleType(slug);

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      {heading}
      {bulk.banner === null ? null : (
        <BulkBanner banner={bulk.banner} onDismiss={bulk.clearBanner} />
      )}
      <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
        {documents.isPending ? (
          // Holds the toolbar's place, so the table does not move when it arrives.
          <div className={LIST_TOOLBAR_CLASSES} />
        ) : documents.isError && isForbidden(documents.error) ? null : (
          <ListFilters
            columns={filterColumns}
            rows={filterRows}
            canAdd={canAddFilter}
            refusal={filterRefusal}
            onAdd={addFilter}
            onChange={changeFilter}
            onRemove={removeFilter}
            onClear={clearFilters}
            isCovered={selectable && selectedRows.length > 0}
            bulkBar={
              selectable ? (
                <BulkActionBar
                  selectedCount={selectedRows.length}
                  actions={bulk.barActions}
                  busy={bulk.isRunning}
                  onClear={clearSelection}
                  labels={{
                    region: bulkCopy.region,
                    selected: bulkCopy.selected,
                    clear: bulkCopy.clear,
                  }}
                />
              ) : null
            }
          />
        )}
        {documents.isPending ? (
          <TableSkeleton label={list.loading} columns={skeletonColumns} isSelectable={selectable} />
        ) : documents.isError && filterRefusal === null ? (
          isForbidden(documents.error) ? (
            <FormAlert tone="info">{list.forbidden}</FormAlert>
          ) : (
            <LoadError
              message={list.loadFailed}
              isRetrying={documents.isFetching}
              onRetry={() => void documents.refetch()}
            />
          )
        ) : rows.length === 0 && page === 1 && hasAppliedFilters ? (
          <EmptyState
            title={list.filters.noMatch}
            hint={list.filters.noMatchHint}
            action={
              <Button type="button" onClick={clearFilters}>
                {list.filters.clear}
              </Button>
            }
          />
        ) : rows.length === 0 && page === 1 ? (
          <EmptyState
            title={caller.isReadOnly ? list.nothingPublished : list.empty}
            hint={canCreate ? list.emptyHint : list.emptyHintReadOnly}
          />
        ) : (
          <CollectionTable
            caption={list.tableLabel(displayName)}
            columns={columns}
            rows={rows}
            nameOf={nameOf}
            sort={sort}
            onSortChange={changeSort}
            selection={selectable ? { selected, onChange: setSelected } : undefined}
            labels={{ selectAll: list.selectAll, selectRow: list.selectRow }}
            isBusy={documents.isFetching && documents.isPlaceholderData}
            setRegion={setTableRegion}
            paging={
              meta === undefined
                ? undefined
                : {
                    meta,
                    onPage: changePage,
                    copy: list.pagination,
                    sizes: pageSizes,
                    onPageSize: changePageSize,
                  }
            }
          />
        )}
      </div>
      <BulkDeleteDialog
        onCloseAutoFocus={restoreFocus}
        count={selectedRows.length}
        draftAndPublish={draftAndPublish}
        open={isConfirmingDelete}
        onClose={() => setIsConfirmingDelete(false)}
        onConfirm={() => {
          setIsConfirmingDelete(false);
          bulk.start(BULK_ACTION.DELETE);
        }}
      />
      {rowActionsDialog}
      <BulkCreateDialog
        onCloseAutoFocus={restoreFocus}
        slug={slug}
        open={isImporting}
        onClose={() => setIsImporting(false)}
        onImported={(count) => {
          setIsImporting(false);
          showFirstPageByUpdated();
          bulk.showImported(count);
        }}
      />
    </div>
  );
}
