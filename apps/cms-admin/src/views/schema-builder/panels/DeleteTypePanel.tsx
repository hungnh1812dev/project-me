import { useState } from 'react';
import { Button, Card, FormAlert } from '@abyss/form-commons';
import { useRestoreFocus } from '@components/useRestoreFocus';
import { useScreenText } from '@config/locales';
import {
  schemaSaveFailureOf,
  useDeleteSchema,
  type DestructiveSaveAction,
  type SchemaSaveFailure,
  type SchemaSaveResult,
} from '@features/content-types';

import type { SchemaTree } from '../canvas/SchemaTree.reducer';
import { DestructiveSaveDialog } from '../dialogs/DestructiveSaveDialog';

interface DeleteTypePanelProps {
  /** The opened type; its slug cannot change on the page. */
  tree: SchemaTree;
  onDeleted: (result: SchemaSaveResult) => void;
}

/** Deletes the opened type from the schema folder, after the owner saw what is lost (SB-23). */
export function DeleteTypePanel({ tree, onDeleted }: DeleteTypePanelProps) {
  const copy = useScreenText('schemaBuilder').schemaDelete;
  const { slug, displayName = slug } = tree;
  const deleteSchema = useDeleteSchema();
  const { rememberOpener, restoreFocus } = useRestoreFocus();
  const [toConfirm, setToConfirm] = useState<SchemaSaveFailure | null>(null);
  const [refusal, setRefusal] = useState<SchemaSaveFailure | null>(null);

  /** The first call has no confirmation: its refusal lists the tables the dialog shows. */
  const send = async (action?: DestructiveSaveAction) => {
    if (deleteSchema.isPending) return;
    setRefusal(null);
    const targets = toConfirm?.changes.map((change) => change.target) ?? [];
    try {
      const result = await deleteSchema.mutateAsync({
        slug,
        ...(action === undefined ? {} : { destructive: { action, targets } }),
      });
      onDeleted(result);
    } catch (error) {
      const failure = schemaSaveFailureOf(error);
      const isAsking = failure.code === 'SCHEMA_SAVE_DESTRUCTIVE' && failure.changes.length > 0;
      setToConfirm(isAsking ? failure : null);
      if (!isAsking) setRefusal(failure);
    }
  };

  const refusalText = {
    SCHEMA_SAVE_BUSY: copy.busy,
    SCHEMA_FOLDER_PENDING: copy.pending,
    SCHEMA_FILE_NOT_FOUND: copy.notFound,
  } as Partial<Record<string, string>>;

  return (
    <Card className="grid justify-items-start gap-3">
      <div className="grid gap-1">
        <h2 className="m-0 text-base leading-6 font-medium">{copy.heading}</h2>
        <p className="m-0 text-sm text-muted-foreground">{copy.hint}</p>
      </div>
      <Button
        type="button"
        variant="destructive"
        loading={deleteSchema.isPending && toConfirm === null}
        onClick={() => {
          rememberOpener(document.activeElement);
          void send();
        }}
      >
        {copy.action}
      </Button>
      {refusal === null ? null : (
        <FormAlert tone="error">
          <strong>{copy.refusalHeading}</strong> {refusalText[refusal.code ?? ''] ?? copy.failed}
        </FormAlert>
      )}
      {toConfirm === null ? null : (
        <DestructiveSaveDialog
          text={{
            ...copy.dialog,
            intro: copy.dialog.intro(displayName, slug),
            hints: [copy.dialog.hintApply, copy.dialog.hintSchemaOnly, copy.dialog.hintPermissions],
          }}
          changes={toConfirm.changes}
          schemaOnlyAllowed={toConfirm.schemaOnlyAllowed}
          isSaving={deleteSchema.isPending}
          onChoose={(action) => void send(action)}
          onCancel={() => setToConfirm(null)}
          onCloseAutoFocus={restoreFocus}
        />
      )}
    </Card>
  );
}
