import type { ReactNode } from 'react';
import { Button, Card, IconButton, MediaDetails, MediaPreview } from '@abyss/form-commons';
import { EmptyState } from '@components/PageStates';
import { useScreenText } from '@config/locales';
import { Check, ExternalLink, ImageIcon, Pencil, Replace, Trash2 } from 'lucide-react';

import type { MediaFile } from '../api/Media.api';

const IMAGE_PREFIX = 'image/';
const SKELETON_CARD_COUNT = 6;
const GRID_CLASSES = 'm-0 grid list-none grid-cols-[repeat(auto-fill,minmax(12rem,1fr))] gap-4 p-0';

/** Library actions of manage mode; an action left out is not shown. */
export interface MediaGridActions {
  onEditAlt?: (file: MediaFile, opener: HTMLElement) => void;
  onReplace?: (file: MediaFile, opener: HTMLElement) => void;
  onDelete?: (file: MediaFile, opener: HTMLElement) => void;
}

interface MediaGridProps {
  files: readonly MediaFile[];
  /** `manage` shows the actions on each card; `pick` makes a card one button. */
  mode: 'manage' | 'pick';
  actions?: MediaGridActions;
  /** A reviewer sees placeholders, so the link to the original is left out. */
  isPreviewHidden?: boolean;
  onSelect?: (file: MediaFile) => void;
  /** The file already attached, marked in `pick` mode. */
  selectedId?: string | undefined;
  /** Multi-select `pick` mode: the chosen files in order; a card shows a check and its position. */
  selectedIds?: readonly string[] | undefined;
  isLoading?: boolean;
  /** Shown in place of the grid when loading failed. */
  error?: ReactNode;
  emptyTitle: string;
  emptyHint?: string;
}

function CardActions({
  file,
  actions,
  isPreviewHidden,
}: {
  file: MediaFile;
  actions: MediaGridActions;
  isPreviewHidden: boolean;
}) {
  const copy = useScreenText('media').media;
  const { onEditAlt, onReplace, onDelete } = actions;
  const isImage = !isPreviewHidden && file.mimeType.startsWith(IMAGE_PREFIX);
  return (
    <>
      {isImage ? (
        <Button
          asChild
          size="icon"
          variant="ghost"
          aria-label={copy.grid.viewOriginal(file.fileName)}
          title={copy.grid.viewOriginal(file.fileName)}
        >
          <a href={file.url} target="_blank" rel="noopener noreferrer">
            <ExternalLink aria-hidden="true" />
          </a>
        </Button>
      ) : null}
      {onEditAlt === undefined ? null : (
        <IconButton
          type="button"
          variant="ghost"
          label={copy.editAltLabel(file.fileName)}
          onClick={(event) => onEditAlt(file, event.currentTarget)}
        >
          <Pencil aria-hidden="true" />
        </IconButton>
      )}
      {onReplace === undefined ? null : (
        <IconButton
          type="button"
          variant="ghost"
          label={copy.grid.replaceLabel(file.fileName)}
          onClick={(event) => onReplace(file, event.currentTarget)}
        >
          <Replace aria-hidden="true" />
        </IconButton>
      )}
      {onDelete === undefined ? null : (
        <IconButton
          type="button"
          variant="ghost"
          label={copy.deleteLabel(file.fileName)}
          onClick={(event) => onDelete(file, event.currentTarget)}
        >
          <Trash2 aria-hidden="true" />
        </IconButton>
      )}
    </>
  );
}

function GridSkeleton() {
  const copy = useScreenText('media').media;
  return (
    <div aria-busy="true" aria-live="polite">
      <span className="sr-only">{copy.loading}</span>
      <ul aria-hidden="true" className={GRID_CLASSES}>
        {Array.from({ length: SKELETON_CARD_COUNT }, (_, index) => (
          <Card key={index} asChild padding="compact">
            <li className="grid grid-cols-[minmax(0,1fr)] gap-3">
              <div className="h-(--size-media-card-preview) animate-pulse rounded-item bg-muted" />
              <div className="h-4 w-2/3 animate-pulse rounded bg-muted" />
              <div className="h-3 w-1/2 animate-pulse rounded bg-muted" />
            </li>
          </Card>
        ))}
      </ul>
    </div>
  );
}

/** Responsive cards of library files, with loading, error and empty states. */
export function MediaGrid({
  files,
  mode,
  actions = {},
  isPreviewHidden = false,
  onSelect,
  selectedId,
  selectedIds,
  isLoading = false,
  error,
  emptyTitle,
  emptyHint,
}: MediaGridProps) {
  const copy = useScreenText('media').media;
  const cardLabels = {
    previewFallback: copy.previewFallback,
    videoBadge: copy.videoBadge,
    audioBadge: copy.audioBadge,
    pdfBadge: copy.pdfBadge,
  };
  if (error !== undefined && error !== null) return <>{error}</>;
  if (isLoading) return <GridSkeleton />;
  if (files.length === 0)
    return (
      <EmptyState
        title={emptyTitle}
        hint={emptyHint}
        icon={<ImageIcon aria-hidden="true" className="size-6 text-muted-foreground" />}
      />
    );

  const isMulti = selectedIds !== undefined;
  const positionOf = (id: string) => (selectedIds ?? []).indexOf(id) + 1;
  const isSelected = (id: string) => (isMulti ? positionOf(id) > 0 : id === selectedId);

  return (
    <ul aria-label={copy.grid.label} className={GRID_CLASSES}>
      {files.map((file) => (
        <li key={file.id} className="min-w-0">
          {mode === 'pick' ? (
            <Card asChild padding="compact" isInteractive>
              <button
                type="button"
                aria-label={copy.picker.select(file.fileName)}
                aria-pressed={isMulti || selectedId !== undefined ? isSelected(file.id) : undefined}
                onClick={() => onSelect?.(file)}
                className={`relative grid h-full w-full cursor-pointer grid-cols-[minmax(0,1fr)] content-start gap-3 text-left ${isSelected(file.id) ? 'ring-2 ring-primary' : ''}`}
              >
                <MediaPreview file={file} height="card" labels={cardLabels} />
                {isSelected(file.id) ? (
                  <span
                    data-slot="media-selected"
                    className="absolute top-6 right-6 flex h-6 min-w-6 items-center justify-center gap-0.5 rounded-full bg-primary px-1 text-xs font-medium text-primary-foreground tabular-nums"
                  >
                    <Check aria-hidden="true" className="size-4" />
                    {isMulti ? (
                      <span
                        data-slot="media-position"
                        aria-label={copy.picker.position(positionOf(file.id))}
                      >
                        {positionOf(file.id)}
                      </span>
                    ) : null}
                  </span>
                ) : null}
                <MediaDetails file={file} />
              </button>
            </Card>
          ) : (
            <Card
              padding="compact"
              className="grid h-full grid-cols-[minmax(0,1fr)] content-start gap-3"
            >
              <MediaPreview
                file={file}
                height="card"
                labels={cardLabels}
                actions={
                  <CardActions file={file} actions={actions} isPreviewHidden={isPreviewHidden} />
                }
              />
              <MediaDetails file={file} />
            </Card>
          )}
        </li>
      ))}
    </ul>
  );
}
