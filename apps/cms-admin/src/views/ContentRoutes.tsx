import { CollectionListPage } from './collection-list/CollectionListPage';
import { SingleTypeRedirect } from './collection-list/SingleTypeRedirect';
import { DocumentEditPage, SingleDocumentPage } from './document-edit/DocumentEditPage';

/** `/content/:slug`: the collection list, or the one page of a single type. */
export function ContentListRoute() {
  return <CollectionListPage renderSingleType={(slug) => <SingleDocumentPage slug={slug} />} />;
}

/** `/content/:slug/new` and `/content/:slug/:documentId`: a single type's old address goes to its page. */
export function ContentEditRoute() {
  return (
    <DocumentEditPage renderSingleTypeAddress={(slug) => <SingleTypeRedirect slug={slug} />} />
  );
}
