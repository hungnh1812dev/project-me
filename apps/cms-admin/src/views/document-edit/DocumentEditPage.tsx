import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Button, FormAlert, useToast } from '@abyss/form-commons';
import { LoadError, PageHeader, TableSkeleton, TitleSkeleton } from '@components/PageStates';
import { contentEditPath } from '@config/App.routes';
import { useScreenText } from '@config/locales';
import { useCallerAccess } from '@features/access';
import { ItemOpenStateProvider, useItemOpenControls } from '@features/content';
import type { DocumentRecord, DocumentTree } from '@features/content/api/Content.api';
import {
  CONTENT_QUERY_KEYS,
  invalidateDocumentQueries,
  useDocumentQuery,
} from '@features/content/api/Content.queries';
import { useContentApi } from '@features/content/api/ContentApi.context';
import {
  invalidItemChainsOf,
  isMissing,
  toSaveError,
  type SaveError,
} from '@features/content/Content.errors';
import {
  toDocumentTree,
  toFormValues,
  type FormValues,
} from '@features/content/fields/Document.form';
import { DynamicFormRenderer } from '@features/content/fields/DynamicFormRenderer';
import {
  buildFieldTree,
  withMaskedFields,
  type FieldNode,
} from '@features/content/fields/FieldTree.rules';
import { PublishStateBadge } from '@features/content/items/PublishStateBadge';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FormProvider, useForm, type FieldErrors } from 'react-hook-form';
import { useNavigate, useParams } from 'react-router';

import { DocumentActions } from './DocumentActions';
import { conflictDetailsOf, type ConflictDetails } from './merge/Conflict.rules';
import { ConflictMergeModal } from './merge/ConflictMergeModal';
import { maskedPathsOf, visibleEntries } from './merge/Merge.reducer';
import { PresenceBanner } from './PresenceBanner';

const DOCUMENT_TOAST_KEY = { saved: 'document-saved' } as const;

/**
 * `/content/:slug/new` and `/content/:slug/:documentId`: the dynamic
 * form of one document's draft. Creating goes to the edit route; saving an
 * existing draft sends its version (a stale one is a 409 that opens the merge modal).
 */
export function DocumentEditPage() {
  return (
    <ItemOpenStateProvider>
      <DocumentEditView />
    </ItemOpenStateProvider>
  );
}

function DocumentEditView() {
  const copy = useScreenText('content').content;
  const { slug = '', documentId } = useParams();
  const api = useContentApi();
  const type = useQuery({
    queryKey: CONTENT_QUERY_KEYS.type(slug),
    queryFn: () => api.getContentType(slug),
  });
  const draftAndPublish = type.data?.draftAndPublish ?? false;
  const draft = useDocumentQuery(slug, documentId, draftAndPublish, type.isSuccess);
  const { isReadOnly } = useCallerAccess();
  const fields = useMemo(
    () => (type.data === undefined ? [] : buildFieldTree(type.data.fields)),
    [type.data],
  );
  const rootFieldNames = useMemo(
    () =>
      (type.data?.fields ?? [])
        .filter((f) => !f.system && !f.path.includes('.'))
        .map((f) => f.path),
    [type.data],
  );
  const { reset, rememberNewOpenItems, rekeyRememberedItems } = useItemOpenControls();
  const createdScope = useRef<string | null>(null);
  const isRekeyPending = useRef(false);
  const scope = `${slug}:${documentId ?? 'new'}`;

  // Another document starts with every item closed; the document just created keeps its open items.
  useEffect(() => {
    if (createdScope.current === scope) {
      createdScope.current = null;
      return;
    }
    reset();
  }, [scope, reset]);

  // After a write, the open new items take the uids of the draft that loads next.
  useEffect(() => {
    if (!isRekeyPending.current || draft.data === undefined) return;
    isRekeyPending.current = false;
    rekeyRememberedItems(toFormValues(fields, draft.data));
  }, [draft.data, fields, rekeyRememberedItems]);

  const handleWritten = (createdDocumentId: string | null) => {
    if (createdDocumentId !== null) createdScope.current = `${slug}:${createdDocumentId}`;
    rememberNewOpenItems();
    isRekeyPending.current = true;
  };

  const description = isReadOnly ? copy.descriptionReadOnly : copy.description;
  const displayName = type.data?.displayName;
  const title =
    displayName === undefined ? (
      type.isPending ? (
        <TitleSkeleton label={copy.titleLoading} />
      ) : (
        copy.titleUnavailable
      )
    ) : documentId === undefined ? (
      copy.newTitle(displayName)
    ) : (
      copy.editTitle(displayName)
    );

  // A reviewer has no create form: its only way to a document is an existing one.
  if (isReadOnly && documentId === undefined && type.isSuccess) {
    return (
      <div className="grid gap-6">
        <PageHeader title={title} description={description} />
        <FormAlert tone="info">{copy.documentNotFound}</FormAlert>
      </div>
    );
  }
  if (type.isPending || (documentId !== undefined && draft.isPending && !draft.isError)) {
    return (
      <div className="grid gap-6">
        <PageHeader title={title} description={description} />
        <TableSkeleton label={copy.loading} />
      </div>
    );
  }
  const failed = type.isError ? type : draft.isError ? draft : null;
  if (failed !== null) {
    return (
      <div className="grid gap-6">
        <PageHeader title={title} description={description} />
        {isMissing(failed.error) ? (
          <FormAlert tone="info">
            {failed === type ? copy.typeNotFound : copy.documentNotFound}
          </FormAlert>
        ) : (
          <LoadError
            message={copy.loadFailed}
            isRetrying={failed.isFetching}
            onRetry={() => void failed.refetch()}
          />
        )}
      </div>
    );
  }

  return (
    <div className="grid gap-6">
      <PageHeader
        title={title}
        description={description}
        badge={
          draftAndPublish && draft.data?.publishState !== undefined ? (
            <PublishStateBadge state={draft.data.publishState} />
          ) : undefined
        }
      />
      {documentId === undefined || isReadOnly ? null : (
        <PresenceBanner slug={slug} documentId={documentId} />
      )}
      {fields.length === 0 ? (
        <FormAlert tone="info">{copy.noFields}</FormAlert>
      ) : (
        <DocumentForm
          // A new type, document or saved version starts the form from its own data.
          key={`${slug}:${documentId ?? 'new'}:${draft.data?.version ?? 0}`}
          slug={slug}
          fields={fields}
          draftAndPublish={draftAndPublish}
          rootFieldNames={rootFieldNames}
          record={draft.data ?? null}
          onReload={() => void draft.refetch()}
          onWritten={handleWritten}
        />
      )}
    </div>
  );
}

function DocumentForm({
  slug,
  fields: typeFields,
  draftAndPublish,
  rootFieldNames,
  record,
  onReload,
  onWritten,
}: {
  slug: string;
  fields: FieldNode[];
  draftAndPublish: boolean;
  rootFieldNames: readonly string[];
  record: DocumentRecord | null;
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
  const form = useForm<FormValues>({ defaultValues: initial, shouldFocusError: false });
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

  const save = useMutation({
    mutationFn: (values: FormValues) => {
      if (record === null) {
        return api.createDocument(slug, toDocumentTree(fields, values, null, masked));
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
        void navigate(contentEditPath(slug, written.documentId), {
          replace: true,
        });
        return;
      }
      await invalidateDocumentQueries(queryClient, slug, record.documentId);
    },
    onError: (failure) => {
      const saveError = toSaveError(failure, content);
      setError(saveError);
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
      api.updateDocument(slug, record?.documentId ?? '', input.version, input.tree),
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
        noValidate
        className="grid gap-6"
        onSubmit={(event) => {
          void form.handleSubmit((values) => save.mutate(values), showRefusedFields)(event);
        }}
      >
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
        <fieldset disabled={readOnly} className="m-0 min-w-0 border-0 p-0">
          <DynamicFormRenderer fields={fields} masked={masked} />
        </fieldset>
        {readOnly ? null : (
          <div className="sticky bottom-0 z-10 rounded-t-surface border-t border-border bg-card/95 px-6 py-4 shadow-bar-top backdrop-blur-md">
            <DocumentActions
              slug={slug}
              record={record}
              draftAndPublish={draftAndPublish}
              rootFieldNames={rootFieldNames}
              isFormDirty={form.formState.isDirty}
              isSaving={save.isPending}
              onFailure={showActionFailure}
            />
          </div>
        )}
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
