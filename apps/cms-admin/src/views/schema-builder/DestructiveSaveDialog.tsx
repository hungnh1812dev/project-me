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
import { useScreenText } from '@configs/locales';
import {
  DESTRUCTIVE_SAVE_ACTION,
  type DestructiveSaveAction,
  type SchemaSaveChange,
} from '@features/content-types';

interface DestructiveSaveDialogProps {
  changes: SchemaSaveChange[];
  /** False when a change cannot stay in the database, so only "Delete now" is offered (SB-22). */
  schemaOnlyAllowed: boolean;
  isSaving: boolean;
  onChoose: (action: DestructiveSaveAction) => void;
  onCancel: () => void;
  onCloseAutoFocus: (event: Event) => void;
}

/** The owner's confirmation before a save that deletes data (SB-22); Cancel is the first focus. */
export function DestructiveSaveDialog({
  changes,
  schemaOnlyAllowed,
  isSaving,
  onChoose,
  onCancel,
  onCloseAutoFocus,
}: DestructiveSaveDialogProps) {
  const copy = useScreenText('schemaBuilder').schemaBuilder.export.save.destructive;
  const blockedReasonId = useId();
  return (
    <Dialog open onOpenChange={(isOpen) => (isOpen || isSaving ? undefined : onCancel())}>
      <DialogContent
        onCloseAutoFocus={onCloseAutoFocus}
        onEscapeKeyDown={(event) => isSaving && event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{copy.title}</DialogTitle>
          <DialogDescription>{copy.intro}</DialogDescription>
        </DialogHeader>
        <ul className="m-0 grid gap-1 pl-5 text-sm">
          {changes.map((change) => (
            <li key={change.target}>{change.description}</li>
          ))}
        </ul>
        {schemaOnlyAllowed ? null : (
          <p id={blockedReasonId} className="m-0 text-sm text-warning-strong">
            {copy.schemaOnlyBlocked}
          </p>
        )}
        <p className="m-0 text-sm font-medium text-destructive-strong">{copy.warning}</p>
        <ul className="m-0 grid gap-1 pl-5 text-sm text-muted-foreground">
          <li>{copy.hintApply}</li>
          <li>{copy.hintSchemaOnly}</li>
        </ul>
        <DialogFooter>
          <Button type="button" disabled={isSaving} onClick={onCancel}>
            {copy.cancel}
          </Button>
          <Button
            type="button"
            disabled={!schemaOnlyAllowed}
            loading={isSaving}
            aria-describedby={schemaOnlyAllowed ? undefined : blockedReasonId}
            onClick={() => onChoose(DESTRUCTIVE_SAVE_ACTION.SCHEMA_ONLY)}
          >
            {copy.schemaOnly}
          </Button>
          <Button
            type="button"
            variant="destructive"
            loading={isSaving}
            onClick={() => onChoose(DESTRUCTIVE_SAVE_ACTION.APPLY)}
          >
            {copy.apply}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
