import * as React from 'react';
import type { Editor } from '@tiptap/react';

import { Field } from '@/components/forms/field';
import { Button } from '@/components/ui/Button';
import { Checkbox } from '@/components/ui/Checkbox';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/Dialog';
import { Input } from '@/components/ui/Input';
import { Label } from '@/components/ui/Label';
import { RICHTEXT_LINK_NEW_TAB_TARGET } from '@/constants/Richtext.constants';

import { checkLinkAddress } from '../RichtextAddress.rules';

/** Text of the link dialog; `savedAs` holds the `{address}` placeholder. */
export interface RichtextLinkDialogLabels {
  title: string;
  address: string;
  text: string;
  newTab: string;
  apply: string;
  remove: string;
  cancel: string;
  savedAs: string;
  errorNotAccepted: string;
  errorTooLong: string;
}

export interface RichtextLinkDialogProps {
  editor: Editor;
  labels: RichtextLinkDialogLabels;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const ADDRESS_PLACEHOLDER = '{address}';

interface LinkContext {
  isInLink: boolean;
  /** Nothing selected outside a link: the dialog also asks for the link text. */
  asksForText: boolean;
  address: string;
  isNewTab: boolean;
}

function readLinkContext(editor: Editor): LinkContext {
  const isInLink = editor.isActive('link');
  const attributes = editor.getAttributes('link') as { href?: string; target?: string | null };
  return {
    isInLink,
    asksForText: editor.state.selection.empty && !isInLink,
    address: isInLink ? (attributes.href ?? '') : '',
    isNewTab: isInLink && attributes.target === RICHTEXT_LINK_NEW_TAB_TARGET,
  };
}

function applyLink(
  editor: Editor,
  context: LinkContext,
  { address, text, isNewTab }: { address: string; text: string; isNewTab: boolean },
): void {
  const attrs = { href: address, target: isNewTab ? RICHTEXT_LINK_NEW_TAB_TARGET : null };
  if (context.asksForText) {
    void editor
      .chain()
      .focus()
      .insertContent({
        type: 'text',
        text: text.trim() === '' ? address : text.trim(),
        marks: [{ type: 'link', attrs }],
      })
      .run();
    return;
  }
  void editor.chain().focus().extendMarkRange('link').setLink(attrs).run();
}

function LinkForm({
  editor,
  labels,
  onClose,
}: {
  editor: Editor;
  labels: RichtextLinkDialogLabels;
  onClose: () => void;
}) {
  const [context] = React.useState(() => readLinkContext(editor));
  const [address, setAddress] = React.useState(context.address);
  const [text, setText] = React.useState('');
  const [isNewTab, setIsNewTab] = React.useState(context.isNewTab);
  const newTabId = React.useId();

  const check = checkLinkAddress(address);
  const error = check.ok
    ? undefined
    : check.error === 'too-long'
      ? labels.errorTooLong
      : check.error === 'not-accepted'
        ? labels.errorNotAccepted
        : undefined;
  const hint =
    check.ok && check.schemeAdded
      ? labels.savedAs.replace(ADDRESS_PLACEHOLDER, check.address)
      : undefined;

  const submit = (event: React.FormEvent) => {
    // The dialog is portalled, but React still bubbles its submit to a form around the editor.
    event.preventDefault();
    event.stopPropagation();
    if (!check.ok) return;
    applyLink(editor, context, { address: check.address, text, isNewTab });
    onClose();
  };

  const remove = () => {
    void editor.chain().focus().extendMarkRange('link').unsetLink().run();
    onClose();
  };

  return (
    <form onSubmit={submit} className="grid gap-4" noValidate>
      <Field label={labels.address} error={error} description={hint} required>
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
      {context.asksForText && (
        <Field label={labels.text}>
          {(control) => (
            <Input
              {...control}
              value={text}
              onChange={(event) => setText(event.target.value)}
              autoComplete="off"
            />
          )}
        </Field>
      )}
      <div className="flex items-center gap-2">
        <Checkbox
          id={newTabId}
          checked={isNewTab}
          onCheckedChange={(checked) => setIsNewTab(checked === true)}
        />
        <Label htmlFor={newTabId}>{labels.newTab}</Label>
      </div>
      <DialogFooter>
        <DialogClose asChild>
          <Button type="button" variant="secondary">
            {labels.cancel}
          </Button>
        </DialogClose>
        {context.isInLink && (
          <Button type="button" variant="destructive" onClick={remove}>
            {labels.remove}
          </Button>
        )}
        <Button type="submit" variant="primary" disabled={!check.ok}>
          {labels.apply}
        </Button>
      </DialogFooter>
    </form>
  );
}

/**
 * The link tool's dialog (RT-1): address, optional text, new-tab option. The address rule is
 * `checkLinkAddress`; it is the only way an address reaches the editor from here.
 */
function RichtextLinkDialog({ editor, labels, open, onOpenChange }: RichtextLinkDialogProps) {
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
        <LinkForm editor={editor} labels={labels} onClose={() => onOpenChange(false)} />
      </DialogContent>
    </Dialog>
  );
}

export { RichtextLinkDialog };
