import { ConfirmDialog } from '@components/ConfirmDialog';
import { useScreenText } from '@config/locales';

interface RestartDialogProps {
  open: boolean;
  onConfirm: () => void;
  onCancel: () => void;
  onCloseFocus: () => void;
}

/** Asks before other work replaces unsaved work (SB-13). */
export function RestartDialog(props: RestartDialogProps) {
  const copy = useScreenText('schemaBuilder').schemaBuilder.restartDialog;
  return (
    <ConfirmDialog
      {...props}
      title={copy.title}
      description={copy.description}
      cancelLabel={copy.cancel}
      confirmLabel={copy.confirm}
      confirmVariant="destructive"
    />
  );
}
