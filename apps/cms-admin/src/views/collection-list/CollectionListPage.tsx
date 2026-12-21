import { useState, type ReactNode } from 'react';
import { BulkActionBar, Button, Card, FormAlert, SortableSheet } from '@abyss/form-commons';
import {
  EmptyState,
  LoadError,
  PageHeader,
  TableSkeleton,
  TitleSkeleton,
} from '@components/PageStates';
import { Pagination } from '@components/Pagination';
import { useRestoreFocus } from '@components/useRestoreFocus';
import { contentNewPath } from '@config/App.routes';
import { useScreenText } from '@config/locales';
import {
  CONTENT_WILDCARD_SUBJECT,
  isForbidden,
  useCallerAccess,
  type PermissionAction,
} from '@features/access';
import { BULK_ACTION } from '@features/content/Content.constants';
import { isMissing } from '@features/content/Content.errors';
import { Link, useParams } from 'react-router';

import { BulkBanner } from './bulk/BulkBanner';
import { BulkCreateDialog } from './bulk/BulkCreateDialog';
import { BulkDeleteDialog } from './bulk/BulkDeleteDialog';
import { useBulkRun } from './bulk/useBulkRun';
import { collectionColumnsOf, documentNameOf } from './Collection.columns';
import { ListFilters } from './ListFilters';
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

  const heading = (
    <PageHeader
      title={
        type.data === undefined ? (
          type.isPending ? (
            <TitleSkeleton label={copy.titleLoading} />
          ) : (
            copy.titleUnavailable
          )
        ) : (
          list.title(displayName)
        )
      }
      description={caller.isReadOnly ? list.descriptionReadOnly : list.description(draftAndPublish)}
      action={
        canCreate && isCollection ? (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              onClick={(event) => {
                rememberOpener(event.currentTarget);
                bulk.clearBanner();
                setIsImporting(true);
              }}
            >
              {bulkCopy.import}
            </Button>
            <Button asChild variant="primary">
              <Link to={contentNewPath(slug)}>{list.newDocument}</Link>
            </Button>
          </div>
        ) : null
      }
    />
  );

  if (type.isPending) {
    return (
      <div className="grid gap-6">
        {heading}
        <TableSkeleton label={list.loading} />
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
      {documents.isPending || (documents.isError && isForbidden(documents.error)) ? null : (
        <ListFilters
          columns={filterColumns}
          rows={filterRows}
          canAdd={canAddFilter}
          refusal={filterRefusal}
          onAdd={addFilter}
          onChange={changeFilter}
          onRemove={removeFilter}
          onClear={clearFilters}
        />
      )}
      {documents.isPending ? (
        <TableSkeleton label={list.loading} />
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
        <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
          {selectable ? (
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
          ) : null}
          <Card padding="flush" className="min-w-0 overflow-hidden shadow-card">
            <div ref={setTableRegion} tabIndex={-1} className="outline-none">
              <SortableSheet
                className="rounded-none border-0"
                caption={list.tableLabel(displayName)}
                columns={columns}
                rows={rows}
                getRowId={(row) => row.documentId}
                getRowLabel={nameOf}
                sort={sort}
                onSortChange={changeSort}
                {...(selectable ? { selectedIds: selected, onSelectedChange: setSelected } : {})}
                labels={{
                  selectAll: list.selectAll,
                  selectRow: list.selectRow,
                }}
                busy={documents.isFetching && documents.isPlaceholderData}
              />
            </div>
            {meta === undefined ? null : (
              <Pagination
                meta={meta}
                count={rows.length}
                onPage={changePage}
                copy={list.pagination}
                sizes={pageSizes}
                onPageSize={changePageSize}
              />
            )}
          </Card>
        </div>
      )}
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
