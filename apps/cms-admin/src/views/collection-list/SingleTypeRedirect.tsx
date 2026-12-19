import { FormAlert } from '@abyss/form-commons';
import { LoadError, PageHeader, TableSkeleton } from '@components/PageStates';
import { contentEditPath, contentNewPath } from '@config/App.routes';
import { useScreenText } from '@config/locales';
import { isForbidden, useCallerAccess } from '@features/access';
import { useDocumentListQuery } from '@features/content/api/Content.queries';
import { Navigate } from 'react-router';

/**
 * `/content/:slug` of a single type: sends the caller to the one document's
 * edit form, or to the create form when none exists yet (a reviewer, who
 * has no create form, sees that nothing is published).
 */
export function SingleTypeRedirect({
  slug,
  displayName,
  draftAndPublish,
}: {
  slug: string;
  displayName: string;
  draftAndPublish: boolean;
}) {
  const list = useScreenText('content').content.collection;
  const { isReadOnly } = useCallerAccess();
  const documents = useDocumentListQuery(slug, 1, undefined, draftAndPublish, true);

  // A cache still inside its stale time (a reviewer session) makes no mount fetch, so it counts as fresh.
  const hasFreshList =
    documents.isSuccess &&
    (documents.isFetchedAfterMount || !documents.isStale) &&
    !documents.isFetching &&
    !documents.isPlaceholderData;

  if (hasFreshList) {
    const [only] = documents.data.data;
    if (only === undefined && isReadOnly) {
      return (
        <div className="grid gap-6">
          <PageHeader title={list.title(displayName)} description={list.descriptionReadOnly} />
          <FormAlert tone="info">{list.nothingPublished}</FormAlert>
        </div>
      );
    }
    return (
      <Navigate
        replace
        to={only === undefined ? contentNewPath(slug) : contentEditPath(slug, only.documentId)}
      />
    );
  }
  return (
    <div className="grid gap-6">
      <PageHeader title={list.title(displayName)} description={null} />
      {documents.isError ? (
        isForbidden(documents.error) ? (
          <FormAlert tone="info">{list.forbidden}</FormAlert>
        ) : (
          <LoadError
            message={list.loadFailed}
            isRetrying={documents.isFetching}
            onRetry={() => void documents.refetch()}
          />
        )
      ) : (
        <TableSkeleton label={list.loading} />
      )}
    </div>
  );
}
