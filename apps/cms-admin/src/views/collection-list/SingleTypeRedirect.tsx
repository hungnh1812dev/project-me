import { contentListPath } from '@config/App.routes';
import { Navigate } from 'react-router';

/**
 * The old single-type addresses (`/content/:slug/:documentId`,
 * `/content/:slug/new`) land on the type's one page, `/content/:slug`.
 */
export function SingleTypeRedirect({ slug }: { slug: string }) {
  return <Navigate replace to={contentListPath(slug)} />;
}
