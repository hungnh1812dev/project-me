import { useEffect, useRef, useState } from 'react';
import type { NavSource } from '@config/NavSections.constants';

import { MobileMenu } from './MobileMenu';
import { AppNameLink } from './SideMenu';
import { UserMenu } from './UserMenu';

/** True once `sentinelRef`, an element at the top of the scrolled content, has left the view. */
function useIsScrolled() {
  const sentinelRef = useRef<HTMLDivElement>(null);
  const [isScrolled, setIsScrolled] = useState(false);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel || typeof IntersectionObserver === 'undefined') return undefined;
    const observer = new IntersectionObserver(([entry]) => {
      if (entry) setIsScrolled(!entry.isIntersecting);
    });
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, []);

  return { sentinelRef, isScrolled };
}

/** Sticky top bar on every width: app name and menu sheet below `md`, the user menu at the right. A hairline shows once content scrolls under it. */
export function TopBar({ nav }: { nav: NavSource }) {
  const { sentinelRef, isScrolled } = useIsScrolled();
  return (
    <>
      <div ref={sentinelRef} aria-hidden="true" className="-mb-px h-px" />
      <header
        className={`duration-fast sticky top-0 z-20 flex h-(--top-bar-height) items-center justify-between gap-3 border-b bg-header px-4 transition-colors lg:px-6 ${isScrolled ? 'border-border' : 'border-transparent'}`}
      >
        <div className="flex items-center gap-3 md:hidden">
          <AppNameLink />
          <MobileMenu nav={nav} />
        </div>
        <div className="ml-auto flex items-center gap-3">
          <UserMenu />
        </div>
      </header>
    </>
  );
}
