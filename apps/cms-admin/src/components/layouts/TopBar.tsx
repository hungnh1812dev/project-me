import type { NavSource } from '@config/NavSections.constants';

import { MobileMenu } from './MobileMenu';
import { AppNameLink } from './SideMenu';
import { UserMenu } from './UserMenu';

/** Sticky top bar on every width: app name and menu sheet below `md`, the user menu at the right. */
export function TopBar({ nav }: { nav: NavSource }) {
  return (
    <header className="sticky top-0 z-20 flex h-(--top-bar-height) items-center justify-between gap-3 border-b border-border bg-card/85 px-4 shadow-card backdrop-blur-md sm:px-6 forced-colors:border-b">
      <div className="flex items-center gap-3 md:hidden">
        <AppNameLink />
        <MobileMenu nav={nav} />
      </div>
      <div className="ml-auto flex items-center gap-3">
        <UserMenu />
      </div>
    </header>
  );
}
