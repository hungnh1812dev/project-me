import { useEffect, useRef } from 'react';
import { Button, FileName, formatFileSize } from '@abyss/form-commons';
import { useScreenText, type ScreenText } from '@config/locales';
import { FileText, X } from 'lucide-react';

import { MEDIA_KINDS, type MediaKind } from '../Media.constants';
import {
  hasDeterminateProgress,
  mediaKindOf,
  sentPercentOf,
  type UploadItem,
} from './UploadQueue.rules';

export type UploadCopy = ScreenText<'media'>['media']['uploadDialog'];

export const IMAGE_PREFIX = 'image/';
export const PERCENT = 100;

/** Without a `percent` the bar is indeterminate: a native `<progress>` with no `value`. */
export function ProgressBar({ label, percent }: { label: string; percent?: number | undefined }) {
  return (
    <progress
      aria-label={label}
      max={PERCENT}
      value={percent}
      className="h-1.5 w-full overflow-hidden rounded-full bg-muted accent-primary [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:bg-primary"
    />
  );
}

/** The object URL lives as long as the row, so removing the row or closing the dialog revokes it. */
export function Preview({ file }: { file: File }) {
  const copy = useScreenText('media').media.uploadDialog;
  const imageRef = useRef<HTMLImageElement>(null);
  const isImage = file.type.startsWith(IMAGE_PREFIX);
  useEffect(() => {
    const image = imageRef.current;
    if (!isImage || image === null) return undefined;
    const url = URL.createObjectURL(file);
    image.src = url;
    return () => URL.revokeObjectURL(url);
  }, [file, isImage]);
  return (
    <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-item border border-border bg-muted text-muted-foreground">
      {isImage ? (
        <img ref={imageRef} alt={copy.previewAlt(file.name)} className="size-full object-cover" />
      ) : (
        <FileText aria-hidden className="size-5" />
      )}
    </span>
  );
}

export function acceptedKindsOf(accept: readonly string[]): readonly MediaKind[] {
  return MEDIA_KINDS.filter((kind) => accept.some((type) => mediaKindOf(type) === kind));
}

/** Names of the kinds the accepted types belong to, "a, b and c". */
export function acceptedKindNamesOf(kinds: readonly MediaKind[], copy: UploadCopy): string {
  const names = kinds.map((kind) => copy.kindNames[kind]);
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** Size limits of the accepted kinds only, so the hint never invites a refused kind. */
export function limitsTextOf(kinds: readonly MediaKind[], copy: UploadCopy): string {
  const text = copy.limits(kinds.map((kind) => copy.kindLimits[kind]).join(', '));
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function statusText(item: UploadItem, copy: UploadCopy, kindNames: string): string {
  switch (item.status) {
    case 'uploading':
      return hasDeterminateProgress(item)
        ? copy.status.uploading(sentPercentOf(item))
        : copy.status.processing;
    case 'processing':
      return copy.status.processing;
    case 'done':
      return copy.status.done;
    case 'failed':
      return item.error ?? copy.status.failed;
    case 'rejected':
      if (item.rejection === undefined) return '';
      return item.rejection === 'kind-not-allowed'
        ? copy.kindNotAllowed(kindNames)
        : copy.rejected[item.rejection];
    default:
      return copy.status.waiting;
  }
}

/** The local name until the server answers, then the name it stored the file under. */
export function shownNameOf(item: UploadItem): string {
  return item.status === 'done' && item.media ? item.media.fileName : item.file.name;
}

export function rowPercentOf(item: UploadItem): number | undefined {
  if (item.status === 'done') return PERCENT;
  if (item.status === 'uploading' || item.status === 'processing') {
    return hasDeterminateProgress(item) ? sentPercentOf(item) : undefined;
  }
  return 0;
}

export function UploadRow({
  item,
  canEdit,
  kindNames,
  onRemove,
  onRetry,
}: {
  item: UploadItem;
  canEdit: boolean;
  kindNames: string;
  onRemove: () => void;
  onRetry: () => void;
}) {
  const copy = useScreenText('media').media.uploadDialog;
  const isSending = item.status === 'uploading' || item.status === 'processing';
  const isProblem = item.status === 'failed' || item.status === 'rejected';
  const canRemove = canEdit && !isSending && item.status !== 'done';
  return (
    <li className="flex items-center gap-3 border-b border-border px-3 py-2 last:border-0">
      <Preview file={item.file} />
      <div className="grid min-w-0 flex-1 gap-1">
        <FileName name={shownNameOf(item)} className="text-sm font-medium" />
        <span className="truncate text-xs text-muted-foreground">
          {formatFileSize(item.file.size)} · {item.file.type || '-'}
        </span>
        {item.status === 'rejected' ? null : (
          <ProgressBar label={item.file.name} percent={rowPercentOf(item)} />
        )}
        <span
          className={`text-xs ${isProblem ? 'text-destructive' : 'text-muted-foreground'}`}
          role={isProblem ? 'alert' : undefined}
        >
          {statusText(item, copy, kindNames)}
        </span>
      </div>
      {item.status === 'failed' ? (
        <Button
          type="button"
          size="sm"
          aria-label={copy.retryLabel(item.file.name)}
          onClick={onRetry}
        >
          {copy.retry}
        </Button>
      ) : null}
      {canRemove ? (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          aria-label={copy.removeLabel(item.file.name)}
          onClick={onRemove}
        >
          <X aria-hidden className="size-4" />
        </Button>
      ) : null}
    </li>
  );
}
