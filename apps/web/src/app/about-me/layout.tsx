import type { ReactNode } from 'react';

import { AboutMePageScroll } from '@/features/about-me/AboutMePageShell';

export default function AboutMeLayout({ children }: { children: ReactNode }) {
  return (
    <>
      <AboutMePageScroll />
      {children}
    </>
  );
}
