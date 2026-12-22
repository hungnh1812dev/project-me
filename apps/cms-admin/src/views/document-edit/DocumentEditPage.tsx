import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { flushSync } from 'react-dom';
import { Button, FormAlert, useToast } from '@abyss/form-commons';
import { LoadError, PageDescription, TableSkeleton, TitleSkeleton } from '@components/PageStates';
import { contentEditPath } from '@config/App.routes';
import { useScreenText } from '@config/locales';
import { isForbidden, useCallerAccess } from '@features/access';
import { ItemOpenStateProvider, useItemOpenControls } from '@features/content';
import type { DocumentRecord, DocumentTree } from '@features/content/api/Content.api';
import {
  invalidateDocumentQueries,
  useContentTypeQuery,
  useDocumentQuery,
  useSingleDocumentQuery,
} from '@features/content/api/Content.queries';
import { useContentApi } from '@features/content/api/ContentApi.context';
import { SINGLE_KIND } from '@features/content/Content.constants';
import {
  invalidItemChainsOf,
  isMissing,
  isSingleExistsFailure,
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
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { FormProvider, useForm, type FieldErrors } from 'react-hook-form';
import { useNavigate, useParams } from 'react-router';

import { DocumentActions } from './DocumentActions';
import { DocumentPanelHeader } from './DocumentPanelHeader';
import { conflictDetailsOf, type ConflictDetails } from './merge/Conflict.rules';
import { ConflictMergeModal } from './merge/ConflictMergeModal';
import { maskedPathsOf, visibleEntries } from './merge/Merge.reducer';
import { PresenceBanner } from './PresenceBanner';

const DOCUMENT_TOAST_KEY = {
  saved: 'document-saved',
  singleExists: 'document-single-exists',
} as const;

/**
 * `/content/:slug/new` and `/content/:slug/:documentId`: the dynamic
 * form of one collection document's draft. Creating goes to the edit route; saving an
 * existing draft sends its version (a stale one is a 409 that opens the merge modal).
 * A single type's old address of this shape goes to `/content/:slug`.
 */
export function DocumentEditPage({
  renderSingleTypeAddress,
}: {
  /** What a single type's old address shows (a view imports no other view, so the route wiring passes it). */
  renderSingleTypeAddress?: (slug: string) => ReactNode;
}) {
  const { slug = '', documentId } = useParams();
  return (
    <ItemOpenStateProvider>
      <DocumentEditView
        slug={slug}
        documentId={documentId}
        isSingle={false}
        renderSingleTypeAddress={renderSingleTypeAddress}
      />
    </ItemOpenStateProvider>
  );
}

/**
 * `/content/:slug` of a single type: its one document, no document id and no list
 * request. The edit form, or the create form when it has none (a reader sees that
 * nothing is published).
 */
export function SingleDocumentPage({ slug }: { slug: string }) {
  return (
    <ItemOpenStateProvider>
      <DocumentEditView slug={slug} documentId={undefined} isSingle />
    </ItemOpenStateProvider>
  );
}

function DocumentEditView({
  slug,
  documentId,
  isSingle,
  renderSingleTypeAddress,
}: {
  slug: string;
  documentId: string | undefined;
  isSingle: boolean;
  renderSingleTypeAddress?: ((slug: string) => ReactNode) | undefined;
}) {
  const copy = useScreenText('content').content;
  const type = useContentTypeQuery(slug);
  const draftAndPublish = type.data?.draftAndPublish ?? false;
  const isOldSingleAddress = !isSingle && type.data?.kind === SINGLE_KIND;
  const collectionDraft = useDocumentQuery(
    slug,
    documentId,
    draftAndPublish,
    type.isSuccess && !isOldSingleAddress,
  );
  const singleDraft = useSingleDocumentQuery(slug, draftAndPublish, type.isSuccess && isSingle);
  const draft = isSingle ? singleDraft : collectionDraft;
  const savedDocumentId = isSingle ? draft.data?.documentId : documentId;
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
  const scope = `${slug}:${savedDocumentId ?? 'new'}`;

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
    ) : (
      copy.collection.title(displayName)
    );

  if (isOldSingleAddress) return renderSingleTypeAddress?.(slug) ?? null;

  const isDocumentLoading = isSingle
    ? !type.isError && draft.isPending
    : documentId !== undefined && draft.isPending && !draft.isError;
  const hasNoDocument = isSingle
    ? draft.isSuccess && draft.data === null
    : documentId === undefined;
  // A reviewer has no create form: its only way to a document is an existing one.
  if (isReadOnly && hasNoDocument && type.isSuccess) {
    return (
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
        <DocumentPanelHeader title={title} />
        <PageDescription>{description}</PageDescription>
        <FormAlert tone="info">
          {isSingle ? copy.collection.nothingPublished : copy.documentNotFound}
        </FormAlert>
      </div>
    );
  }
  if (type.isPending || isDocumentLoading) {
    return (
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
        <DocumentPanelHeader title={title} />
        <PageDescription>{description}</PageDescription>
        <TableSkeleton label={copy.loading} />
      </div>
    );
  }
  const failed = type.isError ? type : draft.isError ? draft : null;
  if (failed !== null) {
    return (
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
        <DocumentPanelHeader title={title} />
        <PageDescription>{description}</PageDescription>
        {isSingle && failed === draft && isForbidden(failed.error) ? (
          <FormAlert tone="info">{copy.collection.forbidden}</FormAlert>
        ) : isMissing(failed.error) ? (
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

  const badge =
    draftAndPublish && draft.data?.publishState !== undefined ? (
      <PublishStateBadge state={draft.data.publishState} />
    ) : undefined;
  const intro = (
    <>
      <PageDescription>{description}</PageDescription>
      {savedDocumentId === undefined || isReadOnly ? null : (
        <PresenceBanner slug={slug} documentId={isSingle ? undefined : savedDocumentId} />
      )}
    </>
  );
  if (fields.length === 0) {
    return (
      <div className="grid grid-cols-[minmax(0,1fr)] gap-6">
        <DocumentPanelHeader title={title} badge={badge} />
        {intro}
        <FormAlert tone="info">{copy.noFields}</FormAlert>
      </div>
    );
  }

  return (
    <DocumentForm
      // A new type, document or saved version starts the form from its own data.
      key={`${scope}:${draft.data?.version ?? 0}`}
      slug={slug}
      isSingle={isSingle}
      fields={fields}
      draftAndPublish={draftAndPublish}
      rootFieldNames={rootFieldNames}
      record={draft.data ?? null}
      header={{ title, badge }}
      intro={intro}
      onReload={() => void draft.refetch()}
      onWritten={handleWritten}
    />
  );
}

function DocumentForm({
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
        <fieldset disabled={readOnly} className="m-0 min-w-0 border-0 p-0">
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
