import * as React from 'react';
import { createElement } from 'react';
import { cn } from 'cn';
import { File, FileText, Image, Music, Video, type LucideIcon } from 'lucide-react';

import type { MediaInputFile } from './MediaInput';

type MediaPreviewHeight = 'field' | 'card';

interface MediaPreviewLabels {
  /** Alt text of the preview image when the file has none. */
  previewFallback: (fileName: string) => string;
  /** Text of the badge on a video preview. */
  videoBadge: string;
  /** Text of the badge on an audio preview; no badge when absent. */
  audioBadge?: string | undefined;
  /** Text of the badge on a PDF preview; no badge when absent. */
  pdfBadge?: string | undefined;
}

interface MediaPreviewProps {
  file: Pick<MediaInputFile, 'fileName' | 'mimeType' | 'url' | 'thumbnailUrl' | 'alt'>;
  /** `field` is the MediaInput size, `card` the smaller library card. */
  height: MediaPreviewHeight;
  labels: MediaPreviewLabels;
  /** Overlay buttons, top right. */
  actions?: React.ReactNode;
  className?: string | undefined;
}

const HEIGHT_CLASS: Record<MediaPreviewHeight, string> = {
  field: 'h-(--size-media-preview)',
  card: 'h-(--size-media-card-preview)',
};

const IMAGE_PREFIX = 'image/';

interface KindPresentation {
  prefix: string;
  icon: LucideIcon;
  /** Kinds with a badge name the label it reads from; its `data-slot` is `media-<kind>-badge`. */
  badge?: { kind: string; label: 'videoBadge' | 'audioBadge' | 'pdfBadge' };
}

/** One row per MIME family; the first prefix that matches wins. Adding a kind is one row. */
const KIND_PRESENTATION: readonly KindPresentation[] = [
  { prefix: IMAGE_PREFIX, icon: Image },
  { prefix: 'video/', icon: Video, badge: { kind: 'video', label: 'videoBadge' } },
  { prefix: 'audio/', icon: Music, badge: { kind: 'audio', label: 'audioBadge' } },
  { prefix: 'application/pdf', icon: FileText, badge: { kind: 'pdf', label: 'pdfBadge' } },
];

function presentationOf(mimeType: string | undefined): KindPresentation | undefined {
  return KIND_PRESENTATION.find(({ prefix }) => mimeType?.startsWith(prefix) === true);
}

/** Image: its own url when no thumbnail; video and others: the thumbnail only. */
function previewSource(file: MediaPreviewProps['file']): string | null {
  if (file.thumbnailUrl !== null) return file.thumbnailUrl;
  return file.mimeType?.startsWith(IMAGE_PREFIX) === true ? file.url : null;
}

/** The file's picture (or a kind icon) at a fixed height, with overlay actions. */
function MediaPreview({ file, height, labels, actions, className }: MediaPreviewProps) {
  const source = previewSource(file);
  const presentation = presentationOf(file.mimeType);
  const badge = presentation?.badge;
  const badgeText = badge === undefined ? undefined : labels[badge.label];

  return (
    <div
      data-slot="media-preview"
      className={cn(
        'border-border bg-muted rounded-item relative flex w-full items-center justify-center overflow-hidden border',
        HEIGHT_CLASS[height],
        className,
      )}
    >
      {source === null ? (
        createElement(presentation?.icon ?? File, {
          'aria-hidden': true,
          className: 'text-muted-foreground size-12',
        })
      ) : (
        <img
          src={source}
          alt={file.alt ?? labels.previewFallback(file.fileName)}
          className="size-full object-contain"
        />
      )}
      {badge !== undefined && badgeText !== undefined ? (
        <span
          data-slot={`media-${badge.kind}-badge`}
          className="bg-card text-card-foreground border-border rounded-item absolute bottom-2 left-2 inline-flex items-center gap-1 border px-1.5 py-0.5 text-xs font-medium"
        >
          {createElement(presentation?.icon ?? File, {
            'aria-hidden': true,
            className: 'size-3',
          })}
          {badgeText}
        </span>
      ) : null}
      {actions === undefined ? null : (
        <div
          data-slot="media-preview-actions"
          className="[&_:is(a,button)]:bg-card [&_:is(a,button)]:shadow-card absolute top-2 right-2 flex gap-1 [&_:is(a,button)]:rounded-full"
        >
          {actions}
        </div>
      )}
    </div>
  );
}

export { MediaPreview, type MediaPreviewHeight, type MediaPreviewLabels, type MediaPreviewProps };
