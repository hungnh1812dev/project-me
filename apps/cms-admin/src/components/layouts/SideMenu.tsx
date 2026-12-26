import { useId } from 'react';
import { Button, CONTROL_FOCUS_RING_ONLY_CLASSES } from '@abyss/form-commons';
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
import { Link, NavLink } from 'react-router';

import { useGuardedLinkClick } from './LeaveGuard';
import { useNavGroupOpenState } from './useNavGroupOpenState';

const SKELETON_ROW_COUNT = 3;

const NAV_ITEM_CLASS = `min-h-9 rounded-control px-3 py-2 text-sm leading-5 transition-colors duration-fast ${CONTROL_FOCUS_RING_ONLY_CLASSES}`;

const LINK_CLASS = `relative block break-words ${NAV_ITEM_CLASS} text-muted-foreground hover:bg-sidebar-hover hover:text-foreground aria-[current=page]:bg-nav-active aria-[current=page]:bg-(image:--gradient-nav-active) aria-[current=page]:font-medium aria-[current=page]:text-nav-active-foreground aria-[current=page]:shadow-primary aria-[current=page]:focus-visible:ring-offset-2 aria-[current=page]:focus-visible:ring-offset-card aria-[current=page]:focus-visible:outline-transparent`;

const GROUP_TOGGLE_CLASS = `flex w-full items-center gap-2 text-left hover:bg-sidebar-hover hover:text-foreground ${NAV_ITEM_CLASS}`;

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
    <div aria-busy="true" className="grid gap-1 px-3">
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
    <section aria-labelledby={headingId} className="grid gap-1 px-3">
      <h2 id={headingId} className="text-sm font-semibold text-foreground">
        {COMMON_TEXT.nav.welcomeTitle}
      </h2>
      <p className="text-sm text-muted-foreground">{COMMON_TEXT.nav.welcomeText}</p>
    </section>
  );
}

function ItemList({ items, onNavigate }: MenuProps & { items: readonly NavItem[] }) {
  const handleClick = useGuardedLinkClick();
  return (
    <ul className="grid gap-0.5">
      {items.map((item) => (
        <li key={item.path}>
          <NavLink
            to={item.path}
            title={item.label}
            onClick={(event) => handleClick(event, item.path, onNavigate)}
            className={LINK_CLASS}
          >
            {item.label}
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
  const isOpen = openState.isOpen(sub.id);
  const Icon = sub.icon;
  return (
    <div className="grid gap-0.5">
      <h3 className="text-xs text-muted-foreground">
        <button
          type="button"
          aria-expanded={isOpen}
          aria-controls={listId}
          onClick={() => openState.toggle(sub.id)}
          className={GROUP_TOGGLE_CLASS}
        >
          <Icon aria-hidden="true" className="size-4 shrink-0" />
          <span className="flex-1">{sub.label}</span>
          <ChevronDown
            aria-hidden="true"
            className={`duration-base size-4 shrink-0 transition-transform ease-enter ${isOpen ? '' : '-rotate-90'}`}
          />
        </button>
      </h3>
      <div id={listId} hidden={!isOpen} className="nav-group ml-5 border-l border-border pl-1">
        <ItemList items={items} onNavigate={onNavigate} />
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
  const Icon = section.icon;
  return (
    <section className="grid gap-1 border-t border-border pt-4 first:border-t-0 first:pt-0">
      <h2 className="flex items-center gap-2 px-3 text-xs font-medium text-muted-foreground">
        <Icon aria-hidden="true" className="size-4 shrink-0" />
        {section.label}
      </h2>
      {isLoading ? <SkeletonRows /> : null}
      {hasFailed ? (
        <div className="grid justify-items-start gap-1 px-3">
          <p className="text-sm text-destructive-strong">{COMMON_TEXT.nav.catalogError}</p>
          <Button variant="ghost" size="sm" onClick={() => menu.catalogFailure?.retry()}>
            {COMMON_TEXT.nav.retryCatalog}
          </Button>
        </div>
      ) : null}
      {subSections.length === 0 ? (
        <ItemList items={sectionItems} onNavigate={onNavigate} />
      ) : (
        subSections.map((sub) => {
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
        })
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
          <nav aria-label={COMMON_TEXT.nav.label} className="grid gap-5">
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
