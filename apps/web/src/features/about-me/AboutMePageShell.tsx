'use client';

import { useEffect, useRef } from 'react';
import { usePathname } from 'next/navigation';

import { focusWithoutScroll, startPageScroll, stopPageScroll } from '@/lib/page/PageScroll';

import { isAboutMePath } from './AboutMe.rules';

/** The `id` of the page's one `main`: the target of the skip link and of the focus on a new page (AM-18). */
export const PAGE_MAIN_ID = 'page-main';

/** The first Tab stop of the four About me pages; it shows only while it has the focus. */
export function SkipToContent({ text }: { text: string }) {
  const pathname = usePathname();
  if (!isAboutMePath(pathname)) return null;
  return (
    <a
      href={`#${PAGE_MAIN_ID}`}
      className="bg-primary text-primary-foreground rounded-item focus-visible:ring-ring sr-only px-4 py-3 text-base font-semibold focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-50 focus-visible:ring-2 focus-visible:outline-none"
    >
      {text}
    </a>
  );
}

let hasOpenedPage = false;

/** Whether the browser itself loaded this page: the first page opened, at the address the document was loaded from. */
function isDocumentLoad(pathname: string): boolean {
  if (hasOpenedPage) return false;
  hasOpenedPage = true;
  const [navigation] = performance.getEntriesByType('navigation');
  return navigation === undefined || new URL(navigation.name).pathname === pathname;
}

/**
 * Runs the smooth page scroll while one of the four pages is open and moves the focus to the start of the
 * page it moves to (AM-17, AM-18). The first load keeps the focus, so the skip link stays the first Tab stop;
 * coming from another section of the site is not a first load.
 */
export function AboutMePageScroll(): null {
  const pathname = usePathname();
  const openedPathRef = useRef<string | null>(null);

  useEffect(() => {
    void startPageScroll();
    return stopPageScroll;
  }, []);

  useEffect(() => {
    const previousPath = openedPathRef.current;
    openedPathRef.current = pathname;
    if (previousPath === pathname || (previousPath === null && isDocumentLoad(pathname))) return;
    focusWithoutScroll(document.getElementById(PAGE_MAIN_ID));
  }, [pathname]);

  return null;
}
