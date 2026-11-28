import type { ReactNode } from 'react';

import { CvSessionReload } from '@/features/cv';
import { CV_ROBOTS_METADATA, isOwnerViewingCv } from '@/features/cv/Cv.server';

/** Puts the robots meta tag on every render under `/cv`, the not-found one included. */
export const metadata = CV_ROBOTS_METADATA;

export default async function CvLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <CvSessionReload isRenderedForOwner={await isOwnerViewingCv()} />
      {children}
    </>
  );
}
