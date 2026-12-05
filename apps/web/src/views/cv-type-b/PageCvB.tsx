import { Archivo, JetBrains_Mono, Space_Grotesk } from 'next/font/google';
import { notFound } from 'next/navigation';

import { isOwnerViewingCv, loadCvPageText, parseCvDocumentId } from '@/features/cv/Cv.server';

import { PageCvBClient } from './PageCvB.client';

// next/font needs literal options at module scope, so the face settings are written out per call.
const display = Archivo({
  subsets: ['latin', 'latin-ext', 'vietnamese'],
  display: 'swap',
  variable: '--cv-b-face-display',
});
const body = Space_Grotesk({
  subsets: ['latin', 'latin-ext', 'vietnamese'],
  display: 'swap',
  variable: '--cv-b-face-body',
});
const mono = JetBrains_Mono({
  subsets: ['latin', 'latin-ext', 'vietnamese'],
  display: 'swap',
  variable: '--cv-b-face-mono',
});

export interface PageCvBProps {
  params: Promise<{ documentId: string }>;
}

/** The owner's shell: the CV-B and the profile load in the browser through the BFF (PS-10), so none is in this HTML. */
export default async function PageCvB({ params }: PageCvBProps) {
  const documentId = parseCvDocumentId((await params).documentId);
  if (documentId === null || !(await isOwnerViewingCv())) notFound();
  const { text, notFoundText } = await loadCvPageText();
  return (
    <div data-wide-page className={`${display.variable} ${body.variable} ${mono.variable}`}>
      <PageCvBClient documentId={documentId} text={text} notFoundText={notFoundText} />
    </div>
  );
}
