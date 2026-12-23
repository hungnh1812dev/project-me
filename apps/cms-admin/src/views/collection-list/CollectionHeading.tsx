import { Button } from '@abyss/form-commons';
import { PageHeader, TitleSkeleton } from '@components/PageStates';
import { contentNewPath } from '@config/App.routes';
import { useScreenText } from '@config/locales';
import type { useContentTypeQuery } from '@features/content/api/Content.queries';
import { Link } from 'react-router';

/** The list page's title (skeleton while the type loads), description and the Import / New document actions. */
export function CollectionHeading({
  slug,
  type,
  draftAndPublish,
  isReadOnly,
  canAddDocuments,
  onImport,
}: {
  slug: string;
  type: ReturnType<typeof useContentTypeQuery>;
  draftAndPublish: boolean;
  isReadOnly: boolean;
  canAddDocuments: boolean;
  onImport: (opener: HTMLElement) => void;
}) {
  const copy = useScreenText('content').content;
  const list = copy.collection;
  return (
    <PageHeader
      title={
        type.data === undefined ? (
          type.isPending ? (
            <TitleSkeleton label={copy.titleLoading} />
          ) : (
            copy.titleUnavailable
          )
        ) : (
          list.title(type.data.displayName)
        )
      }
      description={isReadOnly ? list.descriptionReadOnly : list.description(draftAndPublish)}
      action={
        canAddDocuments ? (
          <div className="flex flex-wrap gap-2">
            <Button type="button" onClick={(event) => onImport(event.currentTarget)}>
              {copy.bulk.import}
            </Button>
            <Button asChild variant="primary">
              <Link to={contentNewPath(slug)}>{list.newDocument}</Link>
            </Button>
          </div>
        ) : null
      }
    />
  );
}
