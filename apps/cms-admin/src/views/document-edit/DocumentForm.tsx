import { useMemo, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { Button, FormAlert, useToast } from '@abyss/form-commons';
import { contentEditPath } from '@config/App.routes';
import { useScreenText } from '@config/locales';
import { useCallerAccess } from '@features/access';
import { useItemOpenControls } from '@features/content';
import type { DocumentRecord, DocumentTree } from '@features/content/api/Content.api';
import { invalidateDocumentQueries } from '@features/content/api/Content.queries';
import { useContentApi } from '@features/content/api/ContentApi.context';
import { FIELD_TYPE } from '@features/content/Content.constants';
import {
  invalidItemChainsOf,
  isSingleExistsFailure,
  refusedRootFieldOf,
  toSaveError,
  type SaveError,
} from '@features/content/Content.errors';
import {
  toDocumentTree,
  toFormValues,
  type FormValues,
} from '@features/content/fields/Document.form';
import { DynamicFormRenderer } from '@features/content/fields/DynamicFormRenderer';
import { withMaskedFields, type FieldNode } from '@features/content/fields/FieldTree.rules';
import { useIsMutating, useMutation, useQueryClient } from '@tanstack/react-query';
import { FormProvider, useForm, type FieldErrors } from 'react-hook-form';
import { useNavigate } from 'react-router';

import { DocumentActions, documentWriteKey } from './DocumentActions';
import { DocumentPanelHeader } from './DocumentPanelHeader';
import { conflictDetailsOf, type ConflictDetails } from './merge/Conflict.rules';
import { ConflictMergeModal } from './merge/ConflictMergeModal';
import { maskedPathsOf, visibleEntries } from './merge/Merge.reducer';

const DOCUMENT_TOAST_KEY = {
  saved: 'document-saved',
  singleExists: 'document-single-exists',
} as const;

/** The form of one loaded draft (or the create form): save, merge a conflict, run the document actions. */
export function DocumentForm({
  slug,
  isSingle,
  fields: typeFields,
  draftAndPublish,
  rootFieldNames,
  record,
  header,
  intro,
  onReload,
  onWritten,
}: {
  slug: string;
  isSingle: boolean;
  fields: FieldNode[];
  draftAndPublish: boolean;
  rootFieldNames: readonly string[];
  record: DocumentRecord | null;
  /** The panel header's name and status; its actions are the form's own. */
  header: { title: ReactNode; badge: ReactNode };
  /** The description line, then the presence banner when shown. */
  intro: ReactNode;
  onReload: () => void;
  /** A save or merge write succeeded; `createdDocumentId` is set when it created the document. */
  onWritten: (createdDocumentId: string | null) => void;
}) {
  const content = useScreenText('content');
  const copy = content.content;
  const api = useContentApi();
  const { showToast } = useToast();
  const { isReadOnly: readOnly } = useCallerAccess();
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const masked = useMemo<ReadonlySet<string>>(() => new Set(record?.maskedFields ?? []), [record]);
  const fields = useMemo(
    () => withMaskedFields(typeFields, record?.maskedFields ?? []),
    [typeFields, record],
  );
  const initial = useMemo(() => toFormValues(fields, record), [fields, record]);
  const form = useForm<FormValues>({
    mode: 'onTouched',
    defaultValues: initial,
    shouldFocusError: false,
  });
  const { openChain } = useItemOpenControls();
  const formRef = useRef<HTMLFormElement>(null);
  const [error, setError] = useState<SaveError | null>(null);
  const [conflict, setConflict] = useState<ConflictDetails | null>(null);
  const [mergeOpen, setMergeOpen] = useState(false);
  const [mergeError, setMergeError] = useState<string | null>(null);

  /** The form's own refusal: open the items holding refused fields, then focus the first one in page order. */
  const showRefusedFields = (errors: FieldErrors<FormValues>) => {
    flushSync(() => {
      for (const chain of invalidItemChainsOf(errors)) openChain(chain, form.getValues());
    });
    formRef.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  };

  const showSavedToast = () =>
    showToast({ tone: 'success', title: copy.saved, key: DOCUMENT_TOAST_KEY.saved });

  // A write ends by loading the new draft, which starts the form again: an edit made before that would be lost.
  const isWriting = useIsMutating({ mutationKey: documentWriteKey(slug) }) > 0;

  const save = useMutation({
    mutationKey: documentWriteKey(slug),
    mutationFn: (values: FormValues) => {
      if (record === null) {
        const tree = toDocumentTree(fields, values, null, masked);
        return isSingle ? api.createSingle(slug, tree) : api.createDocument(slug, tree);
      }
      if (isSingle) {
        return api.updateSingle(
          slug,
          record.version,
          toDocumentTree(fields, values, initial, masked),
        );
      }
      return api.updateDocument(
        slug,
        record.documentId,
        record.version,
        toDocumentTree(fields, values, initial, masked),
      );
    },
    onSuccess: async (written) => {
      setError(null);
      showSavedToast();
      onWritten(record === null ? written.documentId : null);
      if (record === null) {
        await invalidateDocumentQueries(queryClient, slug);
        if (isSingle) return;
        void navigate(contentEditPath(slug, written.documentId), {
          replace: true,
        });
        return;
      }
      await invalidateDocumentQueries(queryClient, slug, record.documentId);
    },
    onError: (failure) => {
      const saveError = toSaveError(failure, content);
      if (isSingle && isSingleExistsFailure(failure)) {
        // The page loads the document that exists; its form replaces this one, so the message is a toast.
        showToast({
          tone: 'warning',
          title: saveError.message,
          key: DOCUMENT_TOAST_KEY.singleExists,
        });
        void invalidateDocumentQueries(queryClient, slug);
        return;
      }
      setError(saveError);
      const refusedRoot = refusedRootFieldOf(failure);
      if (
        refusedRoot !== undefined &&
        fields.some((node) => node.name === refusedRoot && node.type === FIELD_TYPE.METADATA)
      ) {
        form.setError(refusedRoot, { type: 'server', message: copy.pageMetadata.refusedByServer });
      }
      if (saveError.refusedItems !== undefined) openChain(saveError.refusedItems, form.getValues());
      const details = conflictDetailsOf(failure);
      // Only worth a merge when there is a difference the role may see.
      const decidable =
        details !== null && visibleEntries(details, maskedPathsOf(details, masked)).length > 0;
      setConflict(decidable ? details : null);
      setMergeOpen(decidable);
      setMergeError(null);
    },
  });

  const resolve = useMutation({
    mutationFn: (input: { tree: DocumentTree; version: number }) =>
      isSingle
        ? api.updateSingle(slug, input.version, input.tree)
        : api.updateDocument(slug, record?.documentId ?? '', input.version, input.tree),
    onSuccess: async () => {
      setError(null);
      setConflict(null);
      setMergeOpen(false);
      onWritten(null);
      await invalidateDocumentQueries(queryClient, slug, record?.documentId);
      showSavedToast();
    },
    onError: (failure) => {
      const details = conflictDetailsOf(failure);
      if (details !== null) {
        // Someone saved again while merging: diff against that version.
        setConflict(details);
        setMergeError(null);
        return;
      }
      setMergeError(toSaveError(failure, content).message);
    },
  });

  const showActionFailure = (failure: unknown) => {
    setError(toSaveError(failure, content));
    setConflict(null);
    setMergeOpen(false);
  };

  return (
    <FormProvider {...form}>
      <form
        ref={formRef}
        data-page-width="form"
        noValidate
        className="grid grid-cols-[minmax(0,1fr)] gap-6"
        onSubmit={(event) => {
          void form.handleSubmit((values) => save.mutate(values), showRefusedFields)(event);
        }}
      >
        <DocumentPanelHeader
          title={header.title}
          badge={header.badge}
          actions={
            readOnly ? undefined : (
              <DocumentActions
                slug={slug}
                isSingle={isSingle}
                record={record}
                draftAndPublish={draftAndPublish}
                rootFieldNames={rootFieldNames}
                isFormDirty={form.formState.isDirty}
                isSaving={save.isPending}
                onFailure={showActionFailure}
              />
            )
          }
        />
        {intro}
        {error === null ? null : (
          <div className="grid justify-items-start gap-3">
            <FormAlert tone={error.tone}>{error.message}</FormAlert>
            {error.conflict ? (
              <div className="flex flex-wrap gap-2">
                {conflict === null ? null : (
                  <Button type="button" variant="primary" onClick={() => setMergeOpen(true)}>
                    {copy.errors.reviewConflict}
                  </Button>
                )}
                <Button type="button" onClick={onReload}>
                  {copy.errors.reload}
                </Button>
              </div>
            ) : null}
          </div>
        )}
        {/* A reviewer reads only: inputs are disabled and there is no Save. */}
        <fieldset
          disabled={readOnly || isWriting}
          // The rich text editor is not a form control, so `disabled` alone leaves it editable.
          inert={isWriting}
          className="m-0 min-w-0 border-0 p-0"
        >
          <DynamicFormRenderer fields={fields} masked={masked} />
        </fieldset>
      </form>
      {conflict !== null && mergeOpen ? (
        <ConflictMergeModal
          details={conflict}
          fields={fields}
          formMasked={masked}
          isSaving={resolve.isPending}
          error={mergeError}
          onResolve={(tree, version) => resolve.mutate({ tree, version })}
          onUseSaved={() => {
            setMergeOpen(false);
            setConflict(null);
            setError(null);
            onReload();
          }}
          onClose={() => setMergeOpen(false)}
        />
      ) : null}
    </FormProvider>
  );
}
