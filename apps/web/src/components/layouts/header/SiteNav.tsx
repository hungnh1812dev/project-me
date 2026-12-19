'use client';

import {
  useEffect,
  useId,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
  type MouseEvent,
  type MouseEventHandler,
  type ReactNode,
  type PointerEvent as ReactPointerEvent,
  type Ref,
} from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';

import { isSafeLinkTarget } from '@/config/security/SafeLinkTarget.rules';

import type { HeaderNav } from '../../../features/site-header/SiteHeader.graphql';
import { findActiveNavLink } from '../../../lib/page/NavActive.rules';

export interface NavEntry {
  title: string | null;
  link: string | null;
  subNavs?: NavEntry[] | null;
}

const TOUCH_POINTER = 'touch';

const NAV_LINK_CLASS =
  'rounded-full px-3 py-1.5 focus-visible:ring-ring pointer-coarse:inline-flex pointer-coarse:min-h-11 pointer-coarse:items-center text-sm font-medium transition-colors duration-150 focus-visible:ring-2 focus-visible:outline-none motion-reduce:transition-none';
const NAV_LINK_IDLE_CLASS = 'text-muted-foreground hover:text-foreground';
/** The current page (PS-12): the filled pill with the bolder weight and the card shadow, so it never rests on colour alone. */
const NAV_LINK_ACTIVE_CLASS = 'bg-nav-active text-nav-active-foreground font-semibold shadow-card';

interface TriggerProps {
  title: string;
  ref?: Ref<HTMLAnchorElement & HTMLButtonElement>;
  onClick?: MouseEventHandler<HTMLAnchorElement & HTMLButtonElement> | undefined;
  'aria-expanded'?: boolean;
  'aria-controls'?: string;
}

interface ActiveProps {
  /** True for the entry of the current page: sets `aria-current="page"` and, on the bar's own style, the active look. */
  isActive?: boolean;
}

/** A link of the bar; `className` replaces the bar's link style (the mobile drawer sets its own row style). */
export function NavLink({
  title,
  link,
  className,
  isActive = false,
  ref,
  onClick,
  ...rest
}: TriggerProps & ActiveProps & { link: string; className?: string }) {
  const aria = { ...rest, ...(isActive ? { 'aria-current': 'page' as const } : {}) };
  className ??= `${NAV_LINK_CLASS} ${isActive ? NAV_LINK_ACTIVE_CLASS : NAV_LINK_IDLE_CLASS}`;
  if (link.startsWith('/')) {
    return (
      <Link href={link} className={className} ref={ref} {...(onClick ? { onClick } : {})} {...aria}>
        {title}
      </Link>
    );
  }
  return (
    <a
      href={link}
      className={className}
      rel="noopener noreferrer"
      ref={ref}
      onClick={onClick}
      {...aria}
    >
      {title}
    </a>
  );
}

/** An entry with sub entries and no safe link: opens its list on click, tap, hover and focus. */
function NavLabel({ title, ref, onClick, ...aria }: TriggerProps) {
  return (
    <button
      type="button"
      className={`${NAV_LINK_CLASS} ${NAV_LINK_IDLE_CLASS}`}
      ref={ref}
      onClick={onClick}
      {...aria}
    >
      {title}
    </button>
  );
}

/** A nav entry shows with a title and a safe link, or (top level) with a title and a shown sub entry. Display only (D3). */
export function isNavEntryShown(entry: NavEntry): boolean {
  if (!entry.title) return false;
  if (entry.link && isSafeLinkTarget(entry.link)) return true;
  return (entry.subNavs ?? []).some(isNavEntryShown);
}

/** One header.navs item (or sub item). An entry without a safe link but with a shown sub entry is a label. */
function NavItem({
  entry,
  activeLink,
  children,
}: {
  entry: NavEntry;
  activeLink: string | null;
  children?: ReactNode;
}) {
  const [isSubNavOpen, setIsSubNavOpen] = useState(false);
  const itemRef = useRef<HTMLLIElement>(null);
  const triggerRef = useRef<(HTMLAnchorElement & HTMLButtonElement) | null>(null);
  const isRestoringFocusRef = useRef(false);
  const isFirstTouchTapRef = useRef(false);
  const subNavId = useId();
  const hasSubNav = Boolean(children);
  const pathname = usePathname();
  const [openedAtPathname, setOpenedAtPathname] = useState(pathname);
  if (openedAtPathname !== pathname) {
    setOpenedAtPathname(pathname);
    setIsSubNavOpen(false);
  }

  useEffect(() => {
    if (!isSubNavOpen) return;
    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (!itemRef.current?.contains(event.target as Node)) setIsSubNavOpen(false);
    };
    document.addEventListener('pointerdown', closeOnOutsidePointer);
    return () => document.removeEventListener('pointerdown', closeOnOutsidePointer);
  }, [isSubNavOpen]);

  if (!isNavEntryShown(entry) || !entry.title) return null;
  const hasSafeLink = entry.link !== null && isSafeLinkTarget(entry.link);

  const closeOnEscape = (event: KeyboardEvent) => {
    if (event.key !== 'Escape' || !isSubNavOpen) return;
    setIsSubNavOpen(false);
    isRestoringFocusRef.current = true;
    triggerRef.current?.focus();
    isRestoringFocusRef.current = false;
  };
  const openWhenFocusEnters = (event: FocusEvent<HTMLDivElement>) => {
    if (isRestoringFocusRef.current) return;
    if (!event.currentTarget.contains(event.relatedTarget)) setIsSubNavOpen(true);
  };
  const closeWhenFocusLeaves = (event: FocusEvent<HTMLDivElement>) => {
    if (!event.currentTarget.contains(event.relatedTarget)) setIsSubNavOpen(false);
  };
  const rememberTouchTap = (event: ReactPointerEvent<HTMLDivElement>) => {
    isFirstTouchTapRef.current = event.pointerType === TOUCH_POINTER && !isSubNavOpen;
  };
  const openOnLabelClick = () => setIsSubNavOpen(true);
  const openOnFirstTouchTap = (event: MouseEvent<HTMLAnchorElement & HTMLButtonElement>) => {
    if (!isFirstTouchTapRef.current) return;
    isFirstTouchTapRef.current = false;
    event.preventDefault();
    setIsSubNavOpen(true);
  };
  const triggerProps = {
    title: entry.title,
    ref: triggerRef,
    ...(hasSubNav ? { 'aria-expanded': isSubNavOpen, 'aria-controls': subNavId } : {}),
  };

  return (
    <li
      ref={itemRef}
      className="group relative"
      data-subnav-open={hasSubNav && isSubNavOpen ? '' : undefined}
    >
      <div
        role="presentation"
        onKeyDown={hasSubNav ? closeOnEscape : undefined}
        onFocus={hasSubNav ? openWhenFocusEnters : undefined}
        onBlur={hasSubNav ? closeWhenFocusLeaves : undefined}
        onMouseEnter={hasSubNav ? () => setIsSubNavOpen(true) : undefined}
        onMouseLeave={hasSubNav ? () => setIsSubNavOpen(false) : undefined}
        onPointerDown={hasSubNav ? rememberTouchTap : undefined}
      >
        {hasSafeLink && entry.link ? (
          <NavLink
            {...triggerProps}
            link={entry.link}
            isActive={entry.link === activeLink}
            onClick={hasSubNav ? openOnFirstTouchTap : undefined}
          />
        ) : hasSubNav ? (
          <NavLabel {...triggerProps} onClick={openOnLabelClick} />
        ) : (
          <span className={`${NAV_LINK_CLASS} ${NAV_LINK_IDLE_CLASS}`}>{entry.title}</span>
        )}
        {hasSubNav ? <div id={subNavId}>{children}</div> : null}
      </div>
    </li>
  );
}

function SubNav({
  entries,
  activeLink,
  isAlignedToEnd,
}: {
  entries: NavEntry[];
  activeLink: string | null;
  isAlignedToEnd: boolean;
}) {
  const sideClass = isAlignedToEnd ? 'right-0' : 'left-0';
  return (
    <ul
      className={`border-border bg-card absolute top-full ${sideClass} rounded-surface shadow-raised z-10 mt-2 hidden max-w-[calc(100vw-2rem)] min-w-40 flex-col gap-1 border p-2 group-data-subnav-open:flex`}
    >
      {entries.map((entry, index) => (
        <NavItem key={`${entry.link}-${index}`} entry={entry} activeLink={activeLink} />
      ))}
    </ul>
  );
}

/** Header links: the shown `header.navs` items, each with its `subNavs`. */
export function SiteNav({ navs }: { navs: HeaderNav[] | null }) {
  const activeLink = findActiveNavLink(navs ?? [], usePathname());
  return (
    <ul className="bg-muted border-border flex items-center gap-1 rounded-full border p-1">
      {(navs ?? []).map((entry, index) => (
        <NavItem key={`${entry.link}-${index}`} entry={entry} activeLink={activeLink}>
          {entry.subNavs && entry.subNavs.some(isNavEntryShown) ? (
            <SubNav
              entries={entry.subNavs}
              activeLink={activeLink}
              isAlignedToEnd={index >= (navs ?? []).length / 2}
            />
          ) : null}
        </NavItem>
      ))}
    </ul>
  );
}
