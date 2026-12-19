import { isSafeLinkTarget } from '@/config/security/SafeLinkTarget.rules';

const ROOT_PATH = '/';
const NOT_A_PATH_CHARS = ['?', '#'];

/** The part of a nav entry the rule reads; a `NavEntry` fits. */
export interface ActiveNavEntry {
  link: string | null;
  subNavs?: ActiveNavEntry[] | null;
}

function isPathLink(link: string): boolean {
  return (
    link.startsWith(ROOT_PATH) &&
    isSafeLinkTarget(link) &&
    !NOT_A_PATH_CHARS.some((char) => link.includes(char))
  );
}

function matchesPath(link: string, pathname: string): boolean {
  if (pathname === link) return true;
  return link !== ROOT_PATH && pathname.startsWith(`${link}/`);
}

function collectLinks(entries: ActiveNavEntry[]): string[] {
  return entries.flatMap((entry) => [
    ...(entry.link === null ? [] : [entry.link]),
    ...collectLinks(entry.subNavs ?? []),
  ]);
}

/**
 * The one link to mark as the current page (PS-12): the longest same-origin
 * path link equal to the path or a parent of it; `/` matches only `/`. The
 * first in stored order wins a tie. An external link, or one with a query or
 * fragment, is never marked. `null` when no link matches.
 */
export function findActiveNavLink(entries: ActiveNavEntry[], pathname: string): string | null {
  let active: string | null = null;
  for (const link of collectLinks(entries)) {
    if (!isPathLink(link) || !matchesPath(link, pathname)) continue;
    if (active === null || link.length > active.length) active = link;
  }
  return active;
}
