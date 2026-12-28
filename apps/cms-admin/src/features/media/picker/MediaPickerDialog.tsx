import { useState } from 'react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  FormAlert,
} from '@abyss/form-commons';
import { LoadError } from '@components/PageStates';
import { Pagination } from '@components/Pagination';
import { useClampedPage } from '@components/useClampedPage';
import { useTablePaging } from '@components/useTablePaging';
import { useScreenText } from '@config/locales';

import { isForbidden } from '../../access';
import type { MediaFile } from '../api/Media.api';
import { useMediaQuery } from '../api/Media.queries';
import {
  MEDIA_DEFAULT_PAGE_SIZE,
  MEDIA_MIME_ALL,
  mimeFilterValuesOf,
  type MediaKind,
} from '../Media.constants';
import { MediaFilters, type MediaFiltersValue } from './MediaFilters';
import { MediaGrid } from './MediaGrid';

const IMAGES_ONLY_MIME_TYPE = 'image/*';

/** What the grid of a library picker does with a click; `pick` mode only. */
export interface PickerGridProps {
  onSelect: (file: MediaFile) => void;
  selectedId?: string | undefined;
  selectedIds?: readonly string[] | undefined;
}

/**
 * The library part of a picker dialog: search, type filter, the pick grid and paging.
 * One owner for the single picker and the gallery dialog.
 */
export function PickerLibrary({
  onlyImages = false,
  allowedKinds,
  ...gridProps
}: PickerGridProps & {
  onlyImages?: boolean;
  /** Kinds a limited field allows; absent: every file is listed and no `kind` is sent. */
  allowedKinds?: readonly MediaKind[] | undefined;
}) {
  const mediaCopy = useScreenText('media').media;
  const copy = mediaCopy.picker;
  const { page, pageSize, setPage, setPageSize, sizes } = useTablePaging(MEDIA_DEFAULT_PAGE_SIZE);
  const [filters, setFilters] = useState<MediaFiltersValue>({
    search: '',
    mimeType: onlyImages ? IMAGES_ONLY_MIME_TYPE : MEDIA_MIME_ALL,
  });
  const isAllTypes = filters.mimeType === MEDIA_MIME_ALL;
  const media = useMediaQuery({
    page,
    pageSize,
    ...filters,
    ...(allowedKinds !== undefined && isAllTypes ? { kinds: allowedKinds } : {}),
  });
  useClampedPage(page, setPage, media.data?.meta);
  const isSingleKind = allowedKinds?.length === 1;
  const rows = media.data?.data ?? [];
  const isFiltered = filters.search !== '' || (!onlyImages && filters.mimeType !== MEDIA_MIME_ALL);

  const loadError = media.isError ? (
    isForbidden(media.error) ? (
      <FormAlert tone="info">{mediaCopy.forbidden}</FormAlert>
    ) : (
      <LoadError
        message={mediaCopy.loadFailed}
        isRetrying={media.isFetching}
        onRetry={() => void media.refetch()}
      />
    )
  ) : undefined;

  return (
    <>
      <MediaFilters
        value={filters}
        hideMimeType={onlyImages || isSingleKind}
        {...(allowedKinds === undefined ? {} : { values: mimeFilterValuesOf(allowedKinds) })}
        onChange={(next) => {
          setFilters(next);
          setPage(1);
        }}
      />
      <MediaGrid
        mode="pick"
        files={rows}
        isLoading={media.isPending}
        error={loadError}
        emptyTitle={isFiltered ? mediaCopy.grid.noResults : copy.empty}
        {...(isFiltered ? { emptyHint: mediaCopy.grid.noResultsHint } : {})}
        {...gridProps}
      />
      {media.data === undefined || rows.length === 0 ? null : (
        <Pagination
          meta={media.data.meta}
          count={rows.length}
          onPage={setPage}
          sizes={sizes}
          onPageSize={setPageSize}
          copy={mediaCopy.pagination}
        />
      )}
    </>
  );
}

/** Pick one library file for a media field. */
export function MediaPickerDialog({
  open,
  onClose,
  onSelect,
  selectedId,
  onlyImages = false,
  allowedKinds,
}: {
  open: boolean;
  onClose: () => void;
  onSelect: (file: MediaFile) => void;
  /** The file already attached; the grid marks it. */
  selectedId?: string | undefined;
  onlyImages?: boolean;
  /** Kinds a limited field allows; absent: every file is listed and no `kind` is sent. */
  allowedKinds?: readonly MediaKind[] | undefined;
}) {
  const copy = useScreenText('media').media.picker;
  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle>{copy.title}</DialogTitle>
          <DialogDescription>{copy.description}</DialogDescription>
        </DialogHeader>
        <PickerLibrary
          onlyImages={onlyImages}
          allowedKinds={allowedKinds}
          onSelect={onSelect}
          selectedId={selectedId}
        />
        <div className="flex justify-end">
          <Button type="button" onClick={onClose}>
            {copy.cancel}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
