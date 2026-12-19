'use client';

import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogTitle,
  DialogTrigger,
} from '@abyss/form-commons';

import { MOBILE_NAV_TEXT } from '../../../config/fallback/LastResort.constants';
import { findActiveNavLink } from '../../../lib/page/NavActive.rules';
import { SiteIcon } from '../../SiteIcon';
import { isNavEntryShown, NavLink, type NavEntry } from './SiteNav';

/** Must equal Tailwind `md`: the width from which the header bar shows the entries instead of the drawer. */
const DESKTOP_NAV_MEDIA_QUERY = '(min-width: 48rem)';

const ICON_BUTTON_CLASS =
  'text-foreground hover:bg-muted focus-visible:ring-ring inline-flex size-11 shrink-0 items-center justify-center rounded-full focus-visible:ring-2 focus-visible:outline-none';
const PANEL_CLASS =
  'top-0 right-0 left-auto flex h-dvh max-h-none w-72 max-w-[calc(100%-3rem)] translate-x-0 translate-y-0 flex-col gap-0 rounded-none rounded-l-surface p-0 transition-transform duration-(--duration-base) ease-out starting:translate-x-full data-[state=open]:animate-none motion-reduce:transition-none';
const ROW_CLASS = 'text-foreground flex min-h-11 items-center rounded-full text-sm font-medium';
/** The current page (PS-12): the filled pill with the bolder weight and the card shadow, never colour alone. */
const ACTIVE_ROW_CLASS = 'bg-nav-active text-nav-active-foreground font-semibold shadow-card';
const IDLE_ROW_CLASS = 'hover:bg-muted';

function DrawerEntry({
  entry,
  activeLink,
  isSub,
  onNavigate,
}: {
  entry: NavEntry;
  activeLink: string | null;
  isSub: boolean;
  onNavigate: () => void;
}) {
  if (!isNavEntryShown(entry) || !entry.title) return null;
  const subEntries = (entry.subNavs ?? []).filter(isNavEntryShown);
  const indentClass = isSub ? 'pl-6' : 'pl-4';
  const hasLink = entry.link !== null && isNavEntryShown({ ...entry, subNavs: null });
  const isActive = entry.link !== null && entry.link === activeLink;
  return (
    <li>
      {hasLink && entry.link ? (
        <NavLink
          title={entry.title}
          link={entry.link}
          className={`${ROW_CLASS} ${indentClass} ${isActive ? ACTIVE_ROW_CLASS : IDLE_ROW_CLASS}`}
          isActive={isActive}
          onClick={onNavigate}
        />
      ) : (
        <span className={`${ROW_CLASS} text-muted-foreground ${indentClass} ${IDLE_ROW_CLASS}`}>
          {entry.title}
        </span>
      )}
      {subEntries.length > 0 ? (
        <ul className="flex flex-col">
          {subEntries.map((sub, index) => (
            <DrawerEntry
              key={`${sub.link}-${index}`}
              entry={sub}
              activeLink={activeLink}
              isSub
              onNavigate={onNavigate}
            />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

function DrawerNavList({ navs, onNavigate }: { navs: NavEntry[]; onNavigate: () => void }) {
  const activeLink = findActiveNavLink(navs, usePathname());
  return (
    <ul className="bg-muted border-border rounded-surface m-3 flex flex-col gap-1 overflow-y-auto border p-2">
      {navs.map((entry, index) => (
        <DrawerEntry
          key={`${entry.link}-${index}`}
          entry={entry}
          activeLink={activeLink}
          isSub={false}
          onNavigate={onNavigate}
        />
      ))}
    </ul>
  );
}

/** The header's menu button on phones and the side panel it opens with the same entries as the bar (PS-6). */
export function MobileNavDrawer({ navs, appName }: { navs: NavEntry[]; appName: string }) {
  const [isOpen, setIsOpen] = useState(false);
  const pathname = usePathname();
  const [openedAtPathname, setOpenedAtPathname] = useState(pathname);
  if (openedAtPathname !== pathname) {
    setOpenedAtPathname(pathname);
    setIsOpen(false);
  }

  useEffect(() => {
    if (!isOpen) return;
    const query = window.matchMedia(DESKTOP_NAV_MEDIA_QUERY);
    const closeWhenDesktop = () => {
      if (query.matches) setIsOpen(false);
    };
    query.addEventListener('change', closeWhenDesktop);
    return () => query.removeEventListener('change', closeWhenDesktop);
  }, [isOpen]);

  if (!navs.some(isNavEntryShown)) return null;
  const close = () => setIsOpen(false);

  return (
    <Dialog open={isOpen} onOpenChange={setIsOpen}>
      <DialogTrigger asChild>
        <button
          type="button"
          className={`${ICON_BUTTON_CLASS} print:hidden`}
          aria-label={MOBILE_NAV_TEXT.openMenu}
        >
          <SiteIcon name="menu" className="size-5" />
        </button>
      </DialogTrigger>
      <DialogContent className={`${PANEL_CLASS} print:hidden`} aria-describedby={undefined}>
        <div className="border-border flex items-center justify-between gap-3 border-b py-2 pr-2 pl-4">
          <DialogTitle className="text-sm">{appName}</DialogTitle>
          <DialogClose asChild>
            <button
              type="button"
              className={ICON_BUTTON_CLASS}
              aria-label={MOBILE_NAV_TEXT.closeMenu}
            >
              <SiteIcon name="close" className="size-5" />
            </button>
          </DialogClose>
        </div>
        <DrawerNavList navs={navs} onNavigate={close} />
      </DialogContent>
    </Dialog>
  );
}
