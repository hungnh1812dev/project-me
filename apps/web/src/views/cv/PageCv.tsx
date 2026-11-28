import type { Metadata } from 'next';
import { notFound } from 'next/navigation';

import { LAST_RESORT_TEXT } from '@/configs/LastResort.constants';
import { Richtext } from '@/features/cv';
import { CV_ROBOTS_METADATA } from '@/features/cv/Cv.server';

import { PageCvClient } from './PageCv.client';
import { loadPageCv } from './PageCv.data';

export interface PageCvProps {
  params: Promise<{ documentId: string }>;
}

export async function generateMetadata({ params }: PageCvProps): Promise<Metadata> {
  const content = await loadPageCv((await params).documentId);
  if (content.state !== 'cv') return CV_ROBOTS_METADATA;
  const { name, position } = content.data.pageCvA;
  if (!name) return CV_ROBOTS_METADATA;
  return { ...CV_ROBOTS_METADATA, title: position ? `${name} - ${position}` : name };
}

export default async function PageCv({ params }: PageCvProps) {
  const content = await loadPageCv((await params).documentId);
  if (content.state === 'not-found') notFound();
  if (content.state === 'no-cv-live') {
    const { noCvText } = content.text ?? {};
    return noCvText ? <Richtext html={noCvText} /> : <p>{LAST_RESORT_TEXT.noCvLive}</p>;
  }
  return (
    <PageCvClient
      documentId={(await params).documentId}
      initialData={content.data}
      text={content.text}
    />
  );
}
