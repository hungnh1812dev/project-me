'use client';

import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import { SiteIcon } from '@/components/SiteIcon';
import { jumpToSection } from '@/lib/page/PageScroll';

import type { MenuGroupView } from '../PageProjectPersonal.graphql';

/** Slack in pixels so a page that ends a pixel short of the window bottom still counts as at its end. */
const PAGE_END_SLACK_PX = 2;
const DESKTOP_QUERY = '(min-width: 1024px)';

/**
 * The anchor of the section being read: the last one whose top is above a marking line that sweeps from
 * the space under the header (page start) to the window bottom (page end), so a short section before the
 * last is still marked on the way down; the last of all at the end of the page (AM-14).
 */
export function currentAnchorOf(anchors: readonly string[]): string | null {
  if (anchors.length === 0) return null;
  const maxScrollPx = document.documentElement.scrollHeight - window.innerHeight;
  const isAtPageEnd = window.scrollY >= maxScrollPx - PAGE_END_SLACK_PX;
  if (isAtPageEnd) return anchors.at(-1) ?? null;
  const progress = Math.min(Math.max(window.scrollY / maxScrollPx, 0), 1);
  let current = anchors[0] ?? null;
  for (const anchor of anchors) {
    const section = document.getElementById(anchor);
    if (section === null) continue;
    const offset = parseFloat(getComputedStyle(section).scrollMarginTop) || 0;
    const markingLine = offset + (window.innerHeight - offset) * progress;
    if (section.getBoundingClientRect().top <= markingLine + 1) current = anchor;
  }
  return current;
}

function useCurrentAnchor(anchors: readonly string[]): string | null {
  const [current, setCurrent] = useState<string | null>(anchors[0] ?? null);
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      setCurrent(currentAnchorOf(anchors));
    };
    const schedule = () => {
      if (frame === 0) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule);
    return () => {
      window.removeEventListener('scroll', schedule);
      window.removeEventListener('resize', schedule);
      if (frame !== 0) cancelAnimationFrame(frame);
    };
  }, [anchors]);
  return current;
}

const LINK_BASE_CLASS =
  'focus-visible:ring-ring rounded-item flex min-h-11 items-center border-l-2 py-2 pr-2 pl-3 text-base leading-snug focus-visible:ring-2 focus-visible:outline-none';
const LINK_IDLE_CLASS = 'text-muted-foreground hover:text-foreground border-transparent';
const LINK_CURRENT_CLASS = 'text-foreground border-primary bg-muted font-semibold';

/**
 * The section menu (AM-14): from `lg` a list at the left that stays in view; below it a bar under the site
 * header that names the current section and opens the list. Every entry is a plain `#anchor` link, and the
 * bar is a `<details>`, so both work without script.
 */
export function SectionMenu({ label, groups }: { label: string | null; groups: MenuGroupView[] }) {
  const entries = groups.flatMap((group) => group.entries);
  const anchors = entries.map((entry) => entry.anchor);
  const currentAnchor = useCurrentAnchor(anchors);
  const currentEntry = entries.find((entry) => entry.anchor === currentAnchor);
  const [isOpen, setIsOpen] = useState(false);
  const isDesktopRef = useRef(false);

  useEffect(() => {
    const query = window.matchMedia(DESKTOP_QUERY);
    const sync = () => {
      isDesktopRef.current = query.matches;
      if (query.matches) setIsOpen(true);
    };
    sync();
    query.addEventListener('change', sync);
    return () => query.removeEventListener('change', sync);
  }, []);

  if (entries.length === 0) return null;
  const navLabel = label ?? currentEntry?.label ?? '';
  return (
    <details
      open={isOpen}
      onToggle={(event) => setIsOpen(event.currentTarget.open)}
      className="border-border bg-card/95 sticky top-16 z-30 -mx-4 border-b px-4 backdrop-blur-sm sm:-mx-6 sm:px-6 lg:top-24 lg:z-auto lg:mx-0 lg:max-h-[calc(100dvh-8rem)] lg:self-start lg:overflow-y-auto lg:border-b-0 lg:bg-transparent lg:px-0 lg:backdrop-blur-none lg:[&::details-content]:block lg:[&::details-content]:[content-visibility:visible]"
    >
      <summary className="focus-visible:ring-ring flex min-h-12 cursor-pointer list-none items-center justify-between gap-3 text-base font-semibold focus-visible:ring-2 focus-visible:outline-none lg:hidden [&::-webkit-details-marker]:hidden">
        <span className="flex min-w-0 flex-col">
          {label !== null ? (
            <span className="text-muted-foreground text-xs font-normal">{label}</span>
          ) : null}
          <span className="truncate">{currentEntry?.label}</span>
        </span>
        <SiteIcon
          name="chevronDown"
          className={`size-5 shrink-0 transition-transform ${isOpen ? 'rotate-180' : ''}`}
        />
      </summary>
      <nav
        aria-label={navLabel}
        data-lenis-prevent=""
        className="max-h-[60dvh] overflow-y-auto pb-3 lg:max-h-none lg:pb-0"
      >
        <div className="flex flex-col gap-4">
          {groups.map((group) => (
            <div key={`${group.heading ?? ''}-${group.entries[0]?.anchor}`}>
              {group.heading !== null ? (
                <p className="text-muted-foreground px-3 pb-1 text-xs font-semibold tracking-wide uppercase">
                  {group.heading}
                </p>
              ) : null}
              <ul>
                {group.entries.map((entry) => {
                  const isCurrent = entry.anchor === currentAnchor;
                  return (
                    <li key={entry.anchor}>
                      <a
                        href={`#${entry.anchor}`}
                        {...(isCurrent ? { 'aria-current': 'location' as const } : {})}
                        onClick={(event) => {
                          event.preventDefault();
                          // The open list is part of the layout: close it first so the jump measures the final page.
                          if (!isDesktopRef.current) flushSync(() => setIsOpen(false));
                          jumpToSection(entry.anchor);
                        }}
                        className={`${LINK_BASE_CLASS} ${isCurrent ? LINK_CURRENT_CLASS : LINK_IDLE_CLASS}`}
                      >
                        {entry.label}
                      </a>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      </nav>
    </details>
  );
}
