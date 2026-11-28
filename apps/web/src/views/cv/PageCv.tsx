import { notFound } from 'next/navigation';

import { isOwnerViewingCv, loadCvPageText, parseCvDocumentId } from '@/features/cv/Cv.server';

import { PageCvClient } from './PageCv.client';

export interface PageCvProps {
  params: Promise<{ documentId: string }>;
}

/** The owner's shell: the CV and the profile load in the browser through the BFF (PS-10), so none is in this HTML. */
export default async function PageCv({ params }: PageCvProps) {
  const documentId = parseCvDocumentId((await params).documentId);
  if (documentId === null || !(await isOwnerViewingCv())) notFound();
  const { text, notFoundText } = await loadCvPageText();
  return <PageCvClient documentId={documentId} text={text} notFoundText={notFoundText} />;
}
