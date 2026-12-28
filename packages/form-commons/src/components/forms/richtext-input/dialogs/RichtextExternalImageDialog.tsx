import * as React from 'react';
import type { Editor } from '@tiptap/react';

import { Field } from '@/components/forms/field';
import { Button } from '@/components/ui/Button';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/Dialog';
import { Input } from '@/components/ui/Input';
import { RICHTEXT_IMAGE_ALT_MAX_LENGTH } from '@/constants/Richtext.constants';

import { checkExternalImageAddress } from '../RichtextAddress.rules';

/** Text of the external image dialog (RT-4). */
export interface RichtextExternalImageDialogLabels {
  title: string;
  address: string;
  alt: string;
  insert: string;
  cancel: string;
  errorNotAccepted: string;
  errorTooLong: string;
  previewFailed: string;
}

export interface RichtextExternalImageDialogProps {
  editor: Editor;
  labels: RichtextExternalImageDialogLabels;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function ImagePreview({
  address,
  alt,
  failedText,
}: {
  address: string;
  alt: string;
  failedText: string;
}) {
  const [hasFailed, setHasFailed] = React.useState(false);
  if (hasFailed) {
    return (
      <p role="alert" className="bg-warning-soft text-warning-strong rounded-control p-2 text-sm">
        {failedText}
      </p>
    );
  }
  return (
    <img
      src={address}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setHasFailed(true)}
      className="border-border rounded-control max-h-48 max-w-full border object-contain"
    />
  );
}

function ExternalImageForm({
  editor,
  labels,
  onClose,
}: {
  editor: Editor;
  labels: RichtextExternalImageDialogLabels;
  onClose: () => void;
}) {
  const [address, setAddress] = React.useState('');
  const [alt, setAlt] = React.useState('');

  const check = checkExternalImageAddress(address);
  const error = check.ok
    ? undefined
    : check.error === 'too-long'
      ? labels.errorTooLong
      : check.error === 'not-accepted'
        ? labels.errorNotAccepted
        : undefined;

  const submit = (event: React.FormEvent) => {
    // The dialog is portalled, but React still bubbles its submit to a form around the editor.
    event.preventDefault();
    event.stopPropagation();
    if (!check.ok) return;
    void editor
      .chain()
      .focus()
      .insertContent({ type: 'image', attrs: { src: check.address, alt: alt.trim() } })
      .run();
    onClose();
  };

  return (
    <form onSubmit={submit} className="grid gap-4" noValidate>
      <Field label={labels.address} error={error} required>
        {(control) => (
          <Input
            {...control}
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            inputMode="url"
            autoComplete="off"
          />
        )}
      </Field>
      <Field label={labels.alt}>
        {(control) => (
          <Input
            {...control}
            value={alt}
            maxLength={RICHTEXT_IMAGE_ALT_MAX_LENGTH}
            onChange={(event) => setAlt(event.target.value)}
            autoComplete="off"
          />
        )}
      </Field>
      {check.ok && (
        <ImagePreview
          key={check.address}
          address={check.address}
          alt={alt}
          failedText={labels.previewFailed}
        />
      )}
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="secondary">
            {labels.cancel}
          </Button>
        </DialogClose>
        <Button type="submit" variant="primary" disabled={!check.ok}>
          {labels.insert}
        </Button>
      </DialogFooter>
    </form>
  );
}

/**
 * The external image dialog (RT-4): address and alt text. `checkExternalImageAddress` is the only
 * way an address reaches the editor from here; the image is stored without `data-media-id`.
 */
function RichtextExternalImageDialog({
  editor,
  labels,
  open,
  onOpenChange,
}: RichtextExternalImageDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          if (!editor.isDestroyed) editor.commands.focus();
        }}
        aria-describedby={undefined}
      >
        <DialogHeader>
          <DialogTitle>{labels.title}</DialogTitle>
        </DialogHeader>
        <ExternalImageForm editor={editor} labels={labels} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

export { RichtextExternalImageDialog };
