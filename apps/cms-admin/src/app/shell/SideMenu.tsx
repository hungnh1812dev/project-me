import { useId } from 'react';
import { Button, CONTROL_FOCUS_RING_ONLY_CLASSES } from '@abyss/form-commons';
import { useGuardedLinkClick } from '@components/layouts/LeaveGuard';
import { APP_ICON_PATHS, APP_ROUTES } from '@config/App.routes';
import { COMMON_TEXT } from '@config/locales';
import {
  collectLeafIds,
  DATA_BACKED_SECTION_ID,
  NAV_SECTIONS,
  type NavItem,
  type NavItemsState,
  type NavSource,
} from '@config/NavSections.constants';
import { useCallerAccess } from '@features/access/useCallerAccess';
import { ChevronDown, type LucideIcon } from 'lucide-react';
import { Link, matchPath, NavLink, useLocation } from 'react-router';

import { useNavGroupOpenState } from './useNavGroupOpenState';

const SKELETON_ROW_COUNT = 3;

const NAV_ICON_STROKE_WIDTH = 1.75;

const NAV_ROW_CLASS = `group rounded-control text-sm leading-5 transition-colors duration-fast hover:bg-sidebar-hover hover:text-foreground ${CONTROL_FOCUS_RING_ONLY_CLASSES}`;

const FIRST_LEVEL_ROW_CLASS = `flex min-h-9 w-full items-start gap-2 p-2 text-left font-medium text-foreground ${NAV_ROW_CLASS}`;

/** Taller below `md`, where the menu is the touch sheet. */
const SECOND_LEVEL_ROW_CLASS = `block min-h-9 py-2 pr-2 pl-9 break-words text-muted-foreground md:min-h-8 md:py-1.5 ${NAV_ROW_CLASS}`;

const CURRENT_LINK_CLASS =
  'relative aria-[current=page]:bg-nav-active aria-[current=page]:font-semibold aria-[current=page]:text-nav-active-foreground aria-[current=page]:focus-visible:ring-offset-2 aria-[current=page]:focus-visible:ring-offset-card aria-[current=page]:focus-visible:outline-transparent';

const LINK_CLASS_BY_LEVEL = {
  first: `${FIRST_LEVEL_ROW_CLASS} ${CURRENT_LINK_CLASS}`,
  second: `${SECOND_LEVEL_ROW_CLASS} ${CURRENT_LINK_CLASS}`,
} as const;

interface MenuProps {
  /** Called after a link is chosen; the mobile sheet closes itself with it. */
  onNavigate?: (() => void) | undefined;
}

interface MenuState {
  isReady: boolean;
  isEmpty: boolean;
  items: readonly NavItem[];
  isCatalogLoading: boolean;
  catalogFailure: NavItemsState | undefined;
}

function useMenuState(nav: NavSource): MenuState {
  const caller = useCallerAccess();
  // The hook list is a module constant, so the call order never changes.
  // eslint-disable-next-line react-hooks/rules-of-hooks
  const dataBacked = nav.hooks.map((useNavItems) => useNavItems());
  const items = [...nav.items, ...dataBacked.flatMap((state) => state.items)].filter((item) =>
    caller.can(item.subject, item.action),
  );
  const isCatalogLoading = dataBacked.some((state) => state.isLoading);
  const catalogFailure = dataBacked.find((state) => state.hasFailed);
  return {
    isReady: caller.isReady,
    isEmpty:
      caller.isReady && !isCatalogLoading && catalogFailure === undefined && items.length === 0,
    items: caller.isReady ? items : [],
    isCatalogLoading,
    catalogFailure,
  };
}

export function AppNameLink() {
  const handleClick = useGuardedLinkClick();
  return (
    <Link
      to={APP_ROUTES.HOME}
      onClick={(event) => handleClick(event, APP_ROUTES.HOME)}
      className={`group duration-fast flex items-center gap-2.5 rounded-item py-1 text-sm font-medium transition-opacity hover:opacity-90 ${CONTROL_FOCUS_RING_ONLY_CLASSES}`}
    >
      <img
        src={APP_ICON_PATHS.ICON}
        alt=""
        width={28}
        height={28}
        className="size-7 rounded-item"
      />
      <span className="text-foreground">{COMMON_TEXT.app.name}</span>
    </Link>
  );
}

function SkeletonRows() {
  return (
    <div aria-busy="true" className="grid gap-1 pr-2 pl-9">
      <output className="sr-only">{COMMON_TEXT.nav.loading}</output>
      {Array.from({ length: SKELETON_ROW_COUNT }, (_, index) => (
        <div key={index} className="h-6 animate-pulse rounded-item bg-sidebar-hover" />
      ))}
    </div>
  );
}

function WelcomePanel() {
  const headingId = useId();
  return (
    <section aria-labelledby={headingId} className="grid gap-1 px-2">
      <h2 id={headingId} className="text-sm font-semibold text-foreground">
        {COMMON_TEXT.nav.welcomeTitle}
      </h2>
      <p className="text-sm text-muted-foreground">{COMMON_TEXT.nav.welcomeText}</p>
    </section>
  );
}

/** The icon of a first-level row; without one the slot stays, so labels keep one left edge. */
function RowIcon({ icon: Icon }: { icon: LucideIcon | undefined }) {
  if (!Icon) return <span aria-hidden="true" className="size-5 shrink-0" />;
  return (
    <Icon
      aria-hidden="true"
      strokeWidth={NAV_ICON_STROKE_WIDTH}
      className="size-5 shrink-0 text-muted-foreground group-hover:text-foreground group-aria-[current=page]:text-nav-active-foreground"
    />
  );
}

function ItemList({
  items,
  level,
  onNavigate,
}: MenuProps & { items: readonly NavItem[]; level: keyof typeof LINK_CLASS_BY_LEVEL }) {
  const handleClick = useGuardedLinkClick();
  return (
    <ul className="grid gap-0.5">
      {items.map((item) => (
        <li key={item.path}>
          <NavLink
            to={item.path}
            title={item.label}
            onClick={(event) => handleClick(event, item.path, onNavigate)}
            className={LINK_CLASS_BY_LEVEL[level]}
          >
            {level === 'first' ? (
              <>
                <RowIcon icon={item.icon} />
                <span className="min-w-0 break-words">{item.label}</span>
              </>
            ) : (
              item.label
            )}
          </NavLink>
        </li>
      ))}
    </ul>
  );
}

type SectionDefinition = (typeof NAV_SECTIONS)[number];
type OpenState = ReturnType<typeof useNavGroupOpenState>;

interface SubGroupProps extends MenuProps {
  sub: { id: string; label: string; icon: LucideIcon };
  items: readonly NavItem[];
  openState: OpenState;
}

function SubGroup({ sub, items, openState, onNavigate }: SubGroupProps) {
  const listId = useId();
  const { pathname } = useLocation();
  const isOpen = openState.isOpen(sub.id);
  const isHidingCurrentPage =
    !isOpen && items.some((item) => matchPath({ path: item.path, end: false }, pathname) !== null);
  return (
    <div className="group/sub grid gap-0.5">
      <h3>
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls={listId}
          aria-current={isHidingCurrentPage ? 'true' : undefined}
          onClick={() => openState.toggle(sub.id)}
          className={`${FIRST_LEVEL_ROW_CLASS} aria-[current=true]:font-semibold`}
        >
          <RowIcon icon={sub.icon} />
          <span className="min-w-0 flex-1 break-words">{sub.label}</span>
          <span className="flex h-5 shrink-0 items-center gap-2 text-muted-foreground">
            {isHidingCurrentPage ? (
              <span aria-hidden="true" className="size-1.5 rounded-full bg-primary" />
            ) : null}
            <ChevronDown
              aria-hidden="true"
              className={`duration-base size-4 transition-transform ease-enter ${isOpen ? '' : '-rotate-90'}`}
            />
          </span>
        </button>
      </h3>
      <div id={listId} hidden={!isOpen} className="nav-group">
        <div className="group-not-last/sub:pb-2">
          <ItemList items={items} level="second" onNavigate={onNavigate} />
        </div>
      </div>
    </div>
  );
}

function MenuSection({
  section,
  menu,
  openState,
  onNavigate,
}: MenuProps & {
  section: SectionDefinition;
  menu: MenuState;
  openState: OpenState;
}) {
  const leafIds = collectLeafIds([section]);
  const sectionItems = menu.items.filter((item) => leafIds.includes(item.section));
  const isDataBacked = section.id === DATA_BACKED_SECTION_ID;
  const hasFailed = isDataBacked && menu.catalogFailure !== undefined;
  const isLoading = isDataBacked && menu.isCatalogLoading && !hasFailed;
  if (sectionItems.length === 0 && !hasFailed && !isLoading) return null;

  const subSections = 'subSections' in section ? section.subSections : [];
  return (
    <section className="grid gap-2">
      <h2 className="justify-self-start rounded-item bg-sidebar-heading px-2 py-0.75 text-sm leading-5 font-semibold text-foreground">
        {section.label}
      </h2>
      {isLoading ? <SkeletonRows /> : null}
      {hasFailed ? (
        <div className="grid justify-items-start gap-1 px-2">
          <p className="text-sm text-destructive-strong">{COMMON_TEXT.nav.catalogError}</p>
          <Button variant="ghost" size="sm" onClick={() => menu.catalogFailure?.retry()}>
            {COMMON_TEXT.nav.retryCatalog}
          </Button>
        </div>
      ) : null}
      {subSections.length === 0 ? (
        <ItemList items={sectionItems} level="first" onNavigate={onNavigate} />
      ) : (
        <div className="grid gap-0.5 empty:hidden">
          {subSections.map((sub) => {
            const subItems = sectionItems.filter((item) => item.section === sub.id);
            if (subItems.length === 0) return null;
            return (
              <SubGroup
                key={sub.id}
                sub={sub}
                items={subItems}
                openState={openState}
                onNavigate={onNavigate}
              />
            );
          })}
        </div>
      )}
    </section>
  );
}

/** Sections from `NAV_SECTIONS` filled with the visible items of `nav`. */
export function SideMenu({ nav, onNavigate }: MenuProps & { nav: NavSource }) {
  const menu = useMenuState(nav);
  const openState = useNavGroupOpenState();
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-y-auto p-2">
        {menu.isEmpty ? (
          <WelcomePanel />
        ) : (
          <nav aria-label={COMMON_TEXT.nav.label} className="grid gap-7">
            {menu.isReady ? (
              NAV_SECTIONS.map((section) => (
                <MenuSection
                  key={section.id}
                  section={section}
                  menu={menu}
                  openState={openState}
                  onNavigate={onNavigate}
                />
              ))
            ) : (
              <SkeletonRows />
            )}
          </nav>
        )}
      </div>
    </div>
  );
}
