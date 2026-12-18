import { useEffect, useRef, useState, type DragEvent } from 'react';
import {
  Button,
  Card,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  FileName,
  FormAlert,
  formatFileSize,
} from '@abyss/form-commons';
import { useScreenText, type ScreenText } from '@config/locales';
import { FileText, X } from 'lucide-react';

import type { MediaFile } from '../api/Media.api';
import { useMediaApi } from '../api/MediaApi.context';
import {
  MEDIA_ACCEPT,
  MEDIA_ALLOWED_MIME_TYPES,
  MEDIA_KINDS,
  type MediaKind,
} from '../Media.constants';
import {
  hasDeterminateProgress,
  mediaKindOf,
  sentPercentOf,
  type UploadItem,
} from './UploadQueue.rules';
import { useUploadQueue, type SendFile } from './useUploadQueue';

type UploadCopy = ScreenText<'media'>['media']['uploadDialog'];

const IMAGE_PREFIX = 'image/';
const PERCENT = 100;

/** Without a `percent` the bar is indeterminate: a native `<progress>` with no `value`. */
function ProgressBar({ label, percent }: { label: string; percent?: number | undefined }) {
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
function Preview({ file }: { file: File }) {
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
    <span className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded-sm border border-border bg-muted text-muted-foreground">
      {isImage ? (
        <img ref={imageRef} alt={copy.previewAlt(file.name)} className="size-full object-cover" />
      ) : (
        <FileText aria-hidden className="size-5" />
      )}
    </span>
  );
}

function acceptedKindsOf(accept: readonly string[]): readonly MediaKind[] {
  return MEDIA_KINDS.filter((kind) => accept.some((type) => mediaKindOf(type) === kind));
}

/** Names of the kinds the accepted types belong to, "a, b and c". */
function acceptedKindNamesOf(kinds: readonly MediaKind[], copy: UploadCopy): string {
  const names = kinds.map((kind) => copy.kindNames[kind]);
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} and ${names.at(-1)}`;
}

/** Size limits of the accepted kinds only, so the hint never invites a refused kind. */
function limitsTextOf(kinds: readonly MediaKind[], copy: UploadCopy): string {
  const text = copy.limits(kinds.map((kind) => copy.kindLimits[kind]).join(', '));
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function statusText(item: UploadItem, copy: UploadCopy, kindNames: string): string {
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
function shownNameOf(item: UploadItem): string {
  return item.status === 'done' && item.media ? item.media.fileName : item.file.name;
}

function rowPercentOf(item: UploadItem): number | undefined {
  if (item.status === 'done') return PERCENT;
  if (item.status === 'uploading' || item.status === 'processing') {
    return hasDeterminateProgress(item) ? sentPercentOf(item) : undefined;
  }
  return 0;
}

function UploadRow({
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

/** What the queue holds besides the uploaded files, for a parent that reports the batch. */
export interface UploadOutcome {
  failedCount: number;
}

/** Hands the parent the files that reached the library and were not reported before. */
function reportNewlyUploaded(
  items: readonly UploadItem[],
  reportedIds: Set<string>,
  onUploaded: (files: MediaFile[], outcome: UploadOutcome) => void,
) {
  const fresh = items.filter(
    (item) => item.status === 'done' && item.media && !reportedIds.has(item.id),
  );
  if (fresh.length === 0) return;
  for (const item of fresh) reportedIds.add(item.id);
  onUploaded(
    fresh.flatMap((item) => (item.media ? [item.media] : [])),
    {
      failedCount: items.filter((item) => item.status === 'failed').length,
    },
  );
}

/**
 * Upload files after a confirmation list: preview, flag and drop the bad ones, send
 * a few at a time with progress. `onUploaded` gets the files that reached the library.
 */
export function UploadDialog({
  mode,
  accept = MEDIA_ALLOWED_MIME_TYPES,
  isKindLimited = false,
  send,
  initialFiles,
  onUploaded,
  open,
  onClose,
  onCloseAutoFocus,
}: {
  mode: 'many' | 'one';
  accept?: readonly string[];
  /** The accepted types are the allowed kinds of a field: a file of another kind names them. */
  isKindLimited?: boolean;
  send?: SendFile;
  /** Files dropped outside the dialog; each new array is added once when the dialog is open. */
  initialFiles?: readonly File[] | undefined;
  onUploaded: (files: MediaFile[], outcome: UploadOutcome) => void;
  open: boolean;
  onClose: () => void;
  onCloseAutoFocus?: (event: Event) => void;
}) {
  const copy = useScreenText('media').media.uploadDialog;
  const api = useMediaApi();
  const defaultSend: SendFile = (file, onProgress, signal) =>
    api.upload(file, { onProgress, signal });
  const queue = useUploadQueue(send ?? defaultSend);
  const { items, batchPercent, isBusy, hasWaiting } = queue;
  const [isStarted, setIsStarted] = useState(false);
  const [isConfirmingStop, setIsConfirmingStop] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const reportedIds = useRef(new Set<string>());
  const onUploadedRef = useRef(onUploaded);
  useEffect(() => {
    onUploadedRef.current = onUploaded;
  }, [onUploaded]);
  const fileInput = useRef<HTMLInputElement>(null);

  const acceptedKinds = acceptedKindsOf(accept);
  const kindNames = acceptedKindNamesOf(acceptedKinds, copy);
  const isOne = mode === 'one';
  const accepted = items.filter((item) => item.status !== 'rejected');
  const hasFailed = items.some((item) => item.status === 'failed');
  const isFinished = isStarted && !isBusy && !hasWaiting;

  const reportUploaded = () => reportNewlyUploaded(items, reportedIds.current, onUploaded);

  const finishClose = () => {
    reportUploaded();
    queue.reset();
    reportedIds.current.clear();
    setIsStarted(false);
    setIsConfirmingStop(false);
    onClose();
  };

  const requestClose = () => {
    if (isBusy) setIsConfirmingStop(true);
    else finishClose();
  };

  // The library behind the dialog refreshes as soon as a batch settles.
  useEffect(() => {
    if (isFinished) reportNewlyUploaded(items, reportedIds.current, onUploadedRef.current);
  }, [isFinished, items]);

  const narrowedReason = isKindLimited ? 'kind-not-allowed' : 'type-not-allowed';
  const addFiles = (files: File[]) => {
    if (files.length === 0) return;
    if (isOne) {
      queue.reset();
      queue.add(files.slice(0, 1), accept, narrowedReason);
    } else {
      queue.add(files, accept, narrowedReason);
    }
  };

  const onDrop = (event: DragEvent) => {
    event.preventDefault();
    setIsDragging(false);
    if (!isStarted) addFiles(Array.from(event.dataTransfer.files));
  };

  const addedInitialFiles = useRef<readonly File[] | undefined>(undefined);
  const addFilesRef = useRef(addFiles);
  useEffect(() => {
    addFilesRef.current = addFiles;
  });
  useEffect(() => {
    if (!open || initialFiles === undefined || addedInitialFiles.current === initialFiles) return;
    addedInitialFiles.current = initialFiles;
    addFilesRef.current([...initialFiles]);
  }, [open, initialFiles]);

  const showDropzone = !isStarted && (isOne ? accepted.length === 0 : true);
  const hasList = items.length > 0;

  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : requestClose())}>
      <DialogContent onCloseAutoFocus={onCloseAutoFocus}>
        {isConfirmingStop ? (
          <>
            <DialogHeader>
              <DialogTitle>{copy.confirmTitle}</DialogTitle>
              <DialogDescription>{copy.confirmDescription}</DialogDescription>
            </DialogHeader>
            <DialogFooter>
              <Button type="button" onClick={() => setIsConfirmingStop(false)}>
                {copy.confirmKeep}
              </Button>
              <Button
                type="button"
                variant="warning"
                onClick={() => {
                  queue.abortAll();
                  finishClose();
                }}
              >
                {copy.confirmStop}
              </Button>
            </DialogFooter>
          </>
        ) : (
          <>
            <DialogHeader>
              <DialogTitle>{isOne ? copy.titleOne : copy.title}</DialogTitle>
              <DialogDescription>{copy.description}</DialogDescription>
            </DialogHeader>
            {showDropzone ? (
              <div
                data-testid="upload-dropzone"
                onDragOver={(event) => {
                  event.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={onDrop}
                className={`grid justify-items-start gap-2 rounded-item border border-dashed p-4 ${
                  isDragging ? 'border-primary bg-muted' : 'border-border'
                }`}
              >
                <p className="m-0 text-sm font-medium">
                  {isOne ? copy.dropzoneOne : copy.dropzone}
                </p>
                <p className="m-0 text-xs text-muted-foreground">
                  {limitsTextOf(acceptedKinds, copy)}
                </p>
                <Button type="button" onClick={() => fileInput.current?.click()}>
                  {hasList ? copy.addMore : isOne ? copy.chooseOne : copy.choose}
                </Button>
                <input
                  ref={fileInput}
                  type="file"
                  hidden
                  tabIndex={-1}
                  multiple={!isOne}
                  accept={accept === MEDIA_ALLOWED_MIME_TYPES ? MEDIA_ACCEPT : accept.join(',')}
                  aria-label={isOne ? copy.chooseOne : copy.choose}
                  data-testid="upload-dialog-input"
                  onChange={(event) => {
                    const files = Array.from(event.currentTarget.files ?? []);
                    event.currentTarget.value = '';
                    addFiles(files);
                  }}
                />
              </div>
            ) : null}
            {hasList ? (
              <div className="grid gap-2">
                <Card asChild padding="flush">
                  <ul
                    aria-label={copy.listLabel}
                    className="m-0 max-h-80 list-none overflow-y-auto p-0"
                  >
                    {items.map((item) => (
                      <UploadRow
                        key={item.id}
                        item={item}
                        canEdit={!isStarted || item.status === 'failed'}
                        kindNames={kindNames}
                        onRemove={() => queue.remove(item.id)}
                        onRetry={() => queue.retry(item.id)}
                      />
                    ))}
                  </ul>
                </Card>
                {isStarted ? (
                  <ProgressBar label={copy.totalLabel} percent={batchPercent} />
                ) : (
                  <p className="m-0 text-xs text-muted-foreground">
                    {copy.summary(accepted.length)}
                  </p>
                )}
              </div>
            ) : null}
            {isFinished && hasFailed ? <FormAlert tone="error">{copy.someFailed}</FormAlert> : null}
            <DialogFooter>
              {isFinished ? (
                <Button type="button" variant="primary" onClick={requestClose}>
                  {copy.close}
                </Button>
              ) : (
                <>
                  <Button type="button" onClick={requestClose}>
                    {copy.cancel}
                  </Button>
                  <Button
                    type="button"
                    variant="primary"
                    loading={isBusy}
                    disabled={isStarted || accepted.length === 0}
                    onClick={() => {
                      setIsStarted(true);
                      queue.start();
                    }}
                  >
                    {accepted.length > 1 ? copy.uploadCount(accepted.length) : copy.upload}
                  </Button>
                </>
              )}
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
