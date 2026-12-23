import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import { FormAlert } from '@abyss/form-commons';
import { LoadError, PageDescription, TableSkeleton, TitleSkeleton } from '@components/PageStates';
import { useScreenText } from '@config/locales';
import { isForbidden, useCallerAccess } from '@features/access';
import { ItemOpenStateProvider, useItemOpenControls } from '@features/content';
import {
  useContentTypeQuery,
  useDocumentQuery,
  useSingleDocumentQuery,
} from '@features/content/api/Content.queries';
import { SINGLE_KIND } from '@features/content/Content.constants';
import { isMissing } from '@features/content/Content.errors';
import { toFormValues } from '@features/content/fields/Document.form';
import { buildFieldTree } from '@features/content/fields/FieldTree.rules';
import { PublishStateBadge } from '@features/content/items/PublishStateBadge';
import { useParams } from 'react-router';

import { DocumentForm } from './DocumentForm';
import { DocumentPanelHeader } from './DocumentPanelHeader';
import { PresenceBanner } from './PresenceBanner';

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
