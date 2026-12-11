import { notFound } from 'next/navigation';

import { isOwnerViewingCv, loadCvPageText, parseCvDocumentId } from '@/features/cv/Cv.server';

import { PageCvBClient } from './PageCvB.client';
import { PRINT_FONT_VARIABLE } from './PrintFont';

export interface PageCvBProps {
  params: Promise<{ documentId: string }>;
}

/** The owner's shell: the CV-B and the profile load in the browser through the BFF (PS-10), so none is in this HTML. */
export default async function PageCvB({ params }: PageCvBProps) {
  const documentId = parseCvDocumentId((await params).documentId);
  if (documentId === null || !(await isOwnerViewingCv())) notFound();
  const { text, notFoundText } = await loadCvPageText();
  return (
    <div data-wide-page className={PRINT_FONT_VARIABLE}>
      <PageCvBClient documentId={documentId} text={text} notFoundText={notFoundText} />
    </div>
  );
}
