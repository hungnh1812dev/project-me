import { notFound } from 'next/navigation';

/** `/cv/b` lists nothing: a CV-B is served on `/cv/b/<documentId>` only (public-site PS-9). */
export default function CvBIndexPage(): never {
  notFound();
}
