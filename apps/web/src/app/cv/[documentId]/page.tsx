import { notFound } from 'next/navigation';

/** `/cv/<anything>` but `/cv/b/<documentId>` is the not-found page: one answer for every miss (public-site PS-5). */
export default function CvUnknownPage(): never {
  notFound();
}
