import { useMemo, useReducer, useRef, useState } from 'react';
import { Button, Card, FormAlert } from '@abyss/form-commons';
import { ConfirmDialog } from '@components/ConfirmDialog';
import { useLeaveGuard } from '@components/layouts/LeaveGuard';
import { PageHeader } from '@components/PageStates';
import { useRestoreFocus } from '@components/useRestoreFocus';
import { useScreenText } from '@config/locales';
import { useCallerAccess } from '@features/access';
import {
  useDefinitionValidation,
  useSchemaSaveStatus,
  type DefinitionError,
  type DefinitionValidationMode,
} from '@features/content-types';
import { refreshContentTypeSchema } from '@features/content/api/Content.queries';
import { useQueryClient } from '@tanstack/react-query';

import { SchemaCanvas } from './canvas/SchemaCanvas';
import { SchemaDragContext } from './canvas/SchemaDragContext';
import {
  canPlaceComponentIn,
  createNewSchemaTree,
  findField,
  schemaTreeReducer,
  type ImportedTree,
  type ListOwnerId,
} from './canvas/SchemaTree.reducer';
import { FieldPropertiesDialog } from './dialogs/FieldPropertiesDialog';
import { ImportSchemaDialog } from './dialogs/ImportSchemaDialog';
import { OpenSchemaDialog } from './dialogs/OpenSchemaDialog';
import { ExportPanel } from './panels/ExportPanel';
import { FieldPalette } from './panels/FieldPalette';
import { TypeKeysForm } from './panels/TypeKeysForm';
import { ValidationPanel } from './panels/ValidationPanel';
import type { FieldTypeName } from './rules/FieldTypes.registry';
import {
  fieldIdOfErrorPath,
  serializeSchemaTree,
  type LocatedError,
} from './rules/SchemaJson.rules';

type StartKind = 'new' | 'import' | 'open';

type WorkOrigin = 'new' | 'imported' | 'opened';

/** `/schema-builder` (owner): build a content type definition and export its JSON (SB-1 to SB-14). */
export function SchemaBuilderPage() {
  const copy = useScreenText('schemaBuilder').schemaBuilder;
  const caller = useCallerAccess();
  const queryClient = useQueryClient();
  const { isEnabled: isSaveEnabled } = useSchemaSaveStatus({ isActive: caller.isOwner });
  const [tree, dispatch] = useReducer(schemaTreeReducer, undefined, createNewSchemaTree);
  const [isStarted, setIsStarted] = useState(false);
  const [workOrigin, setWorkOrigin] = useState<WorkOrigin>('new');
  const [workId, setWorkId] = useState(0);
  const [pendingStart, setPendingStart] = useState<StartKind | null>(null);
  const [isImportOpen, setIsImportOpen] = useState(false);
  const [isOpenSchemaOpen, setIsOpenSchemaOpen] = useState(false);
  const [selectedFieldId, setSelectedFieldId] = useState<string | null>(null);
  const [seenAddedId, setSeenAddedId] = useState<string | null>(null);
  const { rememberOpener, restoreFocus } = useRestoreFocus();

  const closedFieldId = useRef<string | null>(null);

  const hasUnsavedWork = isStarted && tree.changedSinceSnapshot;
  useLeaveGuard(hasUnsavedWork);

  const definition = useMemo(
    () => (caller.isOwner && isStarted ? serializeSchemaTree(tree).definition : null),
    [caller.isOwner, isStarted, tree],
  );
  const mode: DefinitionValidationMode = workOrigin === 'new' ? 'create' : 'update';
  const check = useDefinitionValidation(definition, mode);
  // The errors of a refused save replace the check's until the tree changes (SB-17).
  const [saveRefusal, setSaveRefusal] = useState<{
    tree: typeof tree;
    errors: DefinitionError[];
  } | null>(null);
  const shown =
    saveRefusal?.tree === tree
      ? {
          status: 'checked' as const,
          validation: { valid: false, errors: saveRefusal.errors },
          isResultCurrent: true,
        }
      : check;

  // A field just added or duplicated is selected (SB-6); adjust during render, not in an effect.
  if (tree.lastAddedId !== seenAddedId) {
    setSeenAddedId(tree.lastAddedId);
    if (tree.lastAddedId !== null) setSelectedFieldId(tree.lastAddedId);
  }

  const startNew = () => {
    dispatch({ type: 'startNew' });
    setWorkOrigin('new');
    setIsStarted(true);
    setSelectedFieldId(null);
    setWorkId((id) => id + 1);
  };
  const loadTree = (loaded: ImportedTree, origin: WorkOrigin) => {
    dispatch({ type: 'load', tree: loaded });
    setWorkOrigin(origin);
    setIsStarted(true);
    setIsImportOpen(false);
    setIsOpenSchemaOpen(false);
    setSelectedFieldId(null);
    setWorkId((id) => id + 1);
  };
  const showStartDialog = (kind: Exclude<StartKind, 'new'>) =>
    kind === 'import' ? setIsImportOpen(true) : setIsOpenSchemaOpen(true);
  const begin = (kind: StartKind) => {
    rememberOpener(document.activeElement);
    if (hasUnsavedWork) {
      setPendingStart(kind);
      return;
    }
    if (kind === 'new') startNew();
    else showStartDialog(kind);
  };
  const confirmRestart = () => {
    const kind = pendingStart;
    setPendingStart(null);
    if (kind === 'new') startNew();
    else if (kind !== null) showStartDialog(kind);
  };

  const currentErrors = useMemo<LocatedError[]>(
    () =>
      shown.isResultCurrent
        ? (shown.validation?.errors ?? []).map((error) => ({
            ...fieldIdOfErrorPath(tree, error.path),
            message: error.message,
          }))
        : [],
    [shown.isResultCurrent, shown.validation, tree],
  );
  const selectedField =
    selectedFieldId === null ? null : (findField(tree.fields, selectedFieldId) ?? null);
  // The row that opened the popup (or was added by it) gets focus back; the opener may be a drag or a menu item.
  // Radix runs this a tick after the popup unmounts; focus the user already moved elsewhere is kept.
  const focusClosedRow = (event: Event) => {
    event.preventDefault();
    if (document.activeElement !== document.body) return;
    document.querySelector<HTMLElement>(`[data-field-select="${closedFieldId.current}"]`)?.focus();
  };
  const addToList = (
    parentId: ListOwnerId,
    fieldType: FieldTypeName,
    index = Number.POSITIVE_INFINITY,
  ) => dispatch({ type: 'addField', parentId, index, fieldType });
  const moveField = (fieldId: string, parentId: ListOwnerId, index: number) =>
    dispatch({ type: 'moveField', fieldId, parentId, index });

  const keyErrors = (key: string) =>
    !shown.isResultCurrent
      ? undefined
      : shown.validation?.errors
          .filter((error) => {
            const target = fieldIdOfErrorPath(tree, error.path);
            return target.fieldId === null && target.key === key;
          })
          .map((error) => error.message)
          .join(' ') || undefined;

  const startActions = (
    <div className="flex flex-wrap gap-2">
      {isSaveEnabled ? (
        <Button type="button" onClick={() => begin('open')}>
          {copy.start.openSchema}
        </Button>
      ) : null}
      <Button type="button" onClick={() => begin('import')}>
        {copy.start.importJson}
      </Button>
      <Button
        type="button"
        variant={isStarted ? 'secondary' : 'primary'}
        onClick={() => begin('new')}
      >
        {copy.start.newType}
      </Button>
    </div>
  );

  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
      <PageHeader
        title={copy.title}
        description={
          caller.isOwner ? (isSaveEnabled ? copy.descriptionWithSave : copy.description) : undefined
        }
        action={caller.isOwner && isStarted ? startActions : undefined}
      />
      {!caller.isOwner ? (
        <Card>
          <FormAlert tone="info">{copy.forbidden}</FormAlert>
        </Card>
      ) : !isStarted ? (
        <Card className="grid justify-items-start gap-3">
          <div className="grid gap-1">
            <p className="m-0 text-sm font-medium">{copy.start.title}</p>
            <p className="m-0 max-w-prose text-sm text-muted-foreground">{copy.start.hint}</p>
          </div>
          {startActions}
        </Card>
      ) : (
        <SchemaDragContext tree={tree} onAdd={addToList} onMove={moveField}>
          <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
            <div className="grid gap-6">
              <TypeKeysForm
                tree={tree}
                isSlugLocked={workOrigin === 'opened'}
                keyErrors={keyErrors}
                onSetKey={(key, value) => dispatch({ type: 'setTypeKey', key, value })}
              />
              <Card className="grid gap-4">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="m-0 text-base font-semibold">{copy.fields.heading}</h2>
                  <p className="m-0 text-sm text-muted-foreground tabular-nums">
                    {copy.fields.count(tree.fields.length)}
                  </p>
                </div>
                <SchemaCanvas
                  tree={tree}
                  selectedFieldId={selectedField?.id ?? null}
                  errors={currentErrors}
                  onSelect={setSelectedFieldId}
                  onAdd={addToList}
                  onMove={moveField}
                  onDuplicate={(fieldId) => dispatch({ type: 'duplicateField', fieldId })}
                  onDelete={(fieldId) => dispatch({ type: 'deleteField', fieldId })}
                />
              </Card>
            </div>
            <div className="grid gap-6">
              <Card>
                <FieldPalette
                  canAddComponent={canPlaceComponentIn(tree, null)}
                  onPick={(fieldType) => addToList(null, fieldType)}
                />
              </Card>
              <ValidationPanel
                tree={tree}
                status={shown.status}
                validation={shown.validation}
                onRetry={check.retry}
                onSelectField={setSelectedFieldId}
              />
              <ExportPanel
                key={workId}
                tree={tree}
                status={check.status}
                validation={check.validation}
                isResultCurrent={check.isResultCurrent}
                mode={mode}
                onSaveInvalid={(refusedTree, errors) =>
                  setSaveRefusal({ tree: refusedTree, errors })
                }
                onExported={() => dispatch({ type: 'snapshotTaken' })}
                onSaved={(savedSlug) => {
                  setWorkOrigin('opened');
                  void refreshContentTypeSchema(queryClient, savedSlug);
                }}
              />
            </div>
          </div>
        </SchemaDragContext>
      )}
      <ConfirmDialog
        open={pendingStart !== null}
        title={copy.restartDialog.title}
        description={copy.restartDialog.description}
        cancelLabel={copy.restartDialog.cancel}
        confirmLabel={copy.restartDialog.confirm}
        confirmVariant="destructive"
        onConfirm={confirmRestart}
        onCancel={() => setPendingStart(null)}
        onCloseFocus={() => restoreFocus(new Event('focus'))}
      />
      {selectedField === null ? null : (
        <FieldPropertiesDialog
          tree={tree}
          field={selectedField}
          errors={currentErrors}
          onSetKey={(fieldId, key, value) => dispatch({ type: 'setFieldKey', fieldId, key, value })}
          onChangeType={(fieldId, fieldType) =>
            dispatch({ type: 'changeFieldType', fieldId, fieldType })
          }
          onChangeVariant={(fieldId, variant) =>
            dispatch({ type: 'changeFieldVariant', fieldId, variant })
          }
          onClose={() => {
            closedFieldId.current = selectedField.id;
            setSelectedFieldId(null);
          }}
          onCloseAutoFocus={focusClosedRow}
        />
      )}
      {isImportOpen ? (
        <ImportSchemaDialog
          onLoad={(loaded) => loadTree(loaded, 'imported')}
          onClose={() => setIsImportOpen(false)}
          onCloseAutoFocus={restoreFocus}
        />
      ) : null}
      {isOpenSchemaOpen ? (
        <OpenSchemaDialog
          onLoad={(loaded) => loadTree(loaded, 'opened')}
          onClose={() => setIsOpenSchemaOpen(false)}
          onCloseAutoFocus={restoreFocus}
        />
      ) : null}
    </div>
  );
}
