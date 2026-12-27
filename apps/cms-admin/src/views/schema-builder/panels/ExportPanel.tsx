import { useState } from 'react';
import { Button, Card, FormAlert, useToast } from '@abyss/form-commons';
import { useRestoreFocus } from '@components/useRestoreFocus';
import { useScreenText } from '@config/locales';
import {
  schemaSaveFailureOf,
  useSaveSchema,
  useSchemaSaveStatus,
  type DefinitionCheckStatus,
  type DefinitionError,
  type DefinitionValidation,
  type DefinitionValidationMode,
  type DestructiveSaveAction,
  type SchemaSaveChange,
  type SchemaSaveFailure,
  type SchemaSaveResult,
} from '@features/content-types';

import type { SchemaTree } from '../canvas/SchemaTree.reducer';
import { DestructiveSaveDialog } from '../dialogs/DestructiveSaveDialog';
import { SaveSchemaDialog } from '../dialogs/SaveSchemaDialog';
import { serializeSchemaTree } from '../rules/SchemaJson.rules';

const JSON_MIME_TYPE = 'application/json';
const COPY_TOAST_KEY = 'schema-builder-copy';

/** The refused request and the changes the owner is asked to confirm (SB-22). */
interface PendingDestructiveSave {
  tree: SchemaTree;
  changes: SchemaSaveChange[];
  schemaOnlyAllowed: boolean;
}

interface ExportPanelProps {
  tree: SchemaTree;
  status: DefinitionCheckStatus;
  validation: DefinitionValidation | null;
  isResultCurrent: boolean;
  /** The mode the page validates with; a save uses the same one (SB-17). */
  mode: DefinitionValidationMode;
  /** Called after a copy, download or save so the page can clear its unsaved flag. */
  onExported: () => void;
  /** Called after a successful save only; the type is then an opened one (SB-17). */
  onSaved?: (savedSlug: string) => void;
  /** Called with the tree a save was refused for and the errors of a `422`. */
  onSaveInvalid: (tree: SchemaTree, errors: DefinitionError[]) => void;
}

function downloadAsFile(fileName: string, json: string) {
  const url = URL.createObjectURL(new Blob([json], { type: JSON_MIME_TYPE }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

/** Copy, download and save of the schema JSON, enabled only for a current, error-free check (SB-12, SB-14, SB-17). */
export function ExportPanel({
  tree,
  status,
  validation,
  isResultCurrent,
  mode,
  onExported,
  onSaved,
  onSaveInvalid,
}: ExportPanelProps) {
  const copy = useScreenText('schemaBuilder').schemaBuilder.export;
  const { showToast } = useToast();
  const { isEnabled: isSaveEnabled } = useSchemaSaveStatus();
  const saveSchema = useSaveSchema();
  const { rememberOpener, restoreFocus } = useRestoreFocus();
  const [isConfirmOpen, setIsConfirmOpen] = useState(false);
  const [saved, setSaved] = useState<SchemaSaveResult | null>(null);
  const [refusal, setRefusal] = useState<{ tree: SchemaTree; failure: SchemaSaveFailure } | null>(
    null,
  );
  const [destructive, setDestructive] = useState<PendingDestructiveSave | null>(null);
  const [hasExported, setHasExported] = useState(false);
  const [copyFailed, setCopyFailed] = useState(false);
  const canExport = isResultCurrent && validation?.valid === true;
  const reason = canExport
    ? null
    : status === 'unavailable'
      ? copy.reason.unavailable
      : status === 'checking' || !isResultCurrent
        ? copy.reason.checking
        : copy.reason.invalid;
  const markExported = () => {
    setHasExported(true);
    onExported();
  };

  const openConfirm = () => {
    rememberOpener(document.activeElement);
    setIsConfirmOpen(true);
  };
  const sendSave = async (
    treeToSave: SchemaTree,
    confirmation?: { action: DestructiveSaveAction; targets: string[] },
  ) => {
    if (saveSchema.isPending) return;
    try {
      const result = await saveSchema.mutateAsync({
        definition: serializeSchemaTree(treeToSave).definition,
        mode,
        ...(confirmation === undefined ? {} : { destructive: confirmation }),
      });
      setSaved(result);
      setRefusal(null);
      setCopyFailed(false);
      setDestructive(null);
      markExported();
      onSaved?.(treeToSave.slug);
    } catch (error) {
      const failure = schemaSaveFailureOf(error);
      setSaved(null);
      if (failure.code === 'SCHEMA_SAVE_DESTRUCTIVE' && failure.changes.length > 0) {
        setRefusal(null);
        setDestructive({
          tree: treeToSave,
          changes: failure.changes,
          schemaOnlyAllowed: failure.schemaOnlyAllowed,
        });
      } else {
        setRefusal({ tree: treeToSave, failure });
        setDestructive(null);
        if (failure.code === 'SCHEMA_INVALID') onSaveInvalid(treeToSave, failure.errors);
      }
    }
    setIsConfirmOpen(false);
  };
  const chooseDestructiveAction = (action: DestructiveSaveAction) => {
    if (destructive === null) return;
    void sendSave(destructive.tree, {
      action,
      targets: destructive.changes.map((change) => change.target),
    });
  };

  const copyJson = async () => {
    try {
      await navigator.clipboard.writeText(serializeSchemaTree(tree).json);
    } catch {
      setCopyFailed(true);
      return;
    }
    setCopyFailed(false);
    setSaved(null);
    showToast({ tone: 'success', title: copy.copied, key: COPY_TOAST_KEY });
    markExported();
  };
  const download = () => {
    downloadAsFile(`${tree.slug}.json`, serializeSchemaTree(tree).json);
    setCopyFailed(false);
    setSaved(null);
    markExported();
  };

  return (
    <Card className="grid gap-3">
      <h2 className="m-0 text-base leading-6 font-medium">{copy.heading}</h2>
      <div className="flex flex-wrap gap-2">
        <Button type="button" disabled={!canExport} onClick={() => void copyJson()}>
          {copy.copy}
        </Button>
        {isSaveEnabled ? (
          <Button type="button" disabled={!canExport} onClick={openConfirm}>
            {copy.save.action}
          </Button>
        ) : null}
        <Button type="button" variant="primary" disabled={!canExport} onClick={download}>
          {copy.download}
        </Button>
      </div>
      {reason === null ? null : <p className="m-0 text-sm text-muted-foreground">{reason}</p>}
      {copyFailed ? <FormAlert tone="warning">{copy.copyFailed}</FormAlert> : null}
      {refusal?.tree === tree ? (
        <FormAlert tone="error">
          <strong>{copy.save.refusal.heading}</strong>{' '}
          {refusal.failure.code === undefined
            ? copy.save.refusal.unknown
            : copy.save.refusal.message[refusal.failure.code]}
        </FormAlert>
      ) : null}
      {hasExported && !tree.changedSinceSnapshot && saved !== null ? (
        <div className="grid gap-2 border-t border-border pt-3">
          <h3 className="m-0 text-sm font-medium">{copy.save.result.heading}</h3>
          <p className="m-0 text-sm font-medium">{copy.save.result.files}</p>
          <ul className="m-0 grid min-w-0 gap-1 pl-5 text-sm text-muted-foreground">
            {saved.files.map((file) => (
              <li key={file} className="min-w-0 break-all">
                <code>{file}</code>
              </li>
            ))}
          </ul>
          <p className="m-0 text-sm text-muted-foreground">
            {saved.migration === null
              ? copy.save.result.noMigration
              : copy.save.result.migration(saved.migration)}
          </p>
          <h3 className="m-0 text-sm font-medium">{copy.nextSteps.heading}</h3>
          <ol className="m-0 grid gap-1 pl-5 text-sm text-muted-foreground">
            {copy.save.result.nextSteps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </div>
      ) : hasExported && !tree.changedSinceSnapshot ? (
        <div className="grid gap-2 border-t border-border pt-3">
          <h3 className="m-0 text-sm font-medium">{copy.nextSteps.heading}</h3>
          <ol className="m-0 grid gap-1 pl-5 text-sm text-muted-foreground">
            <li>{copy.nextSteps.saveFile(tree.slug)}</li>
            {copy.nextSteps.steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
        </div>
      ) : null}
      {isConfirmOpen ? (
        <SaveSchemaDialog
          slug={tree.slug}
          mode={mode}
          isSaving={saveSchema.isPending}
          onConfirm={() => void sendSave(tree)}
          onCancel={() => setIsConfirmOpen(false)}
          onCloseAutoFocus={restoreFocus}
        />
      ) : null}
      {destructive === null ? null : (
        <DestructiveSaveDialog
          changes={destructive.changes}
          schemaOnlyAllowed={destructive.schemaOnlyAllowed}
          isSaving={saveSchema.isPending}
          onChoose={chooseDestructiveAction}
          onCancel={() => setDestructive(null)}
          onCloseAutoFocus={restoreFocus}
        />
      )}
    </Card>
  );
}
