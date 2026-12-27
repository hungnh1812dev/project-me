import { useId } from 'react';
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@abyss/form-commons';
import {
  DESTRUCTIVE_SAVE_ACTION,
  type DestructiveSaveAction,
  type SchemaSaveChange,
} from '@features/content-types';

/** The words of one confirmation: a save (SB-22) or a deleted type (SB-23). */
export interface DestructiveDialogText {
  title: string;
  intro: string;
  warning: string;
  hints: readonly string[];
  schemaOnlyBlocked: string;
  cancel: string;
  schemaOnly: string;
  apply: string;
}

interface DestructiveSaveDialogProps {
  text: DestructiveDialogText;
  changes: SchemaSaveChange[];
  /** False when a change cannot stay in the database, so only "Delete now" is offered (SB-22). */
  schemaOnlyAllowed: boolean;
  isSaving: boolean;
  onChoose: (action: DestructiveSaveAction) => void;
  onCancel: () => void;
  onCloseAutoFocus: (event: Event) => void;
}

/** The owner's confirmation before a save or a delete that loses data (SB-22, SB-23); Cancel is the first focus. */
export function DestructiveSaveDialog({
  text,
  changes,
  schemaOnlyAllowed,
  isSaving,
  onChoose,
  onCancel,
  onCloseAutoFocus,
}: DestructiveSaveDialogProps) {
  const blockedReasonId = useId();
  return (
    <Dialog open onOpenChange={(isOpen) => (isOpen || isSaving ? undefined : onCancel())}>
      <DialogContent
        onCloseAutoFocus={onCloseAutoFocus}
        onEscapeKeyDown={(event) => isSaving && event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{text.title}</DialogTitle>
          <DialogDescription>{text.intro}</DialogDescription>
        </DialogHeader>
        <ul className="m-0 grid gap-1 pl-5 text-sm">
          {changes.map((change) => (
            <li key={change.target}>{change.description}</li>
          ))}
        </ul>
        {schemaOnlyAllowed ? null : (
          <p id={blockedReasonId} className="m-0 text-sm text-warning-strong">
            {text.schemaOnlyBlocked}
          </p>
        )}
        <p className="m-0 text-sm font-medium text-destructive-strong">{text.warning}</p>
        <ul className="m-0 grid gap-1 pl-5 text-sm text-muted-foreground">
          {text.hints.map((hint) => (
            <li key={hint}>{hint}</li>
          ))}
        </ul>
        <DialogFooter>
          <Button type="button" disabled={isSaving} onClick={onCancel}>
            {text.cancel}
          </Button>
          <Button
            type="button"
            disabled={!schemaOnlyAllowed}
            loading={isSaving}
            aria-describedby={schemaOnlyAllowed ? undefined : blockedReasonId}
            onClick={() => onChoose(DESTRUCTIVE_SAVE_ACTION.SCHEMA_ONLY)}
          >
            {text.schemaOnly}
          </Button>
          <Button
            type="button"
            variant="destructive"
            loading={isSaving}
            onClick={() => onChoose(DESTRUCTIVE_SAVE_ACTION.APPLY)}
          >
            {text.apply}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
