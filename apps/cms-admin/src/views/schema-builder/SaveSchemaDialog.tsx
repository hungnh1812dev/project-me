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
import type { DefinitionValidationMode } from '@features/content-types';

interface SaveSchemaDialogProps {
  slug: string;
  /** `create` for a new type, `update` for an imported one (SB-17). */
  mode: DefinitionValidationMode;
  isSaving: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  onCloseAutoFocus: (event: Event) => void;
}

/** Confirmation before the schema file and its migration are written (SB-17). */
export function SaveSchemaDialog({
  slug,
  mode,
  isSaving,
  onConfirm,
  onCancel,
  onCloseAutoFocus,
}: SaveSchemaDialogProps) {
  const copy = useScreenText('schemaBuilder').schemaBuilder.export.save.dialog;
  return (
    <Dialog open onOpenChange={(isOpen) => (isOpen || isSaving ? undefined : onCancel())}>
      <DialogContent
        onCloseAutoFocus={onCloseAutoFocus}
        onEscapeKeyDown={(event) => isSaving && event.preventDefault()}
        onInteractOutside={(event) => event.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{copy.title}</DialogTitle>
          <DialogDescription>
            {copy[mode](slug)} {copy.migration}
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <Button type="button" disabled={isSaving} onClick={onCancel}>
            {copy.cancel}
          </Button>
          <Button type="button" variant="primary" loading={isSaving} onClick={onConfirm}>
            {copy.confirm}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
