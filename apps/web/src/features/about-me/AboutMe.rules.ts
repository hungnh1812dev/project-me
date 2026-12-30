import { ABOUT_ME_PAGE_PATHS } from '@/config/http/Api.endpoints';
import { isSafeLinkTarget } from '@/config/security/SafeLinkTarget.rules';
import { hasText } from '@/lib/text/TextTemplate.rules';

/** A File Library picture as the content API returns it. */
export interface AboutMeMedia {
  url: string | null;
  alt: string | null;
  width: number | null;
  height: number | null;
}

/** The selection of a File Library picture in a page query: the one place that names these fields. */
export const MEDIA_QUERY_FIELDS = 'url\n        alt\n        width\n        height';

/** A `documentId` is a UUID; any other segment of a project address is a 404 before a read (AM-7, AM-9). */
const DOCUMENT_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export function documentIdOf(value: unknown): string | null {
  return typeof value === 'string' && DOCUMENT_ID_PATTERN.test(value) ? value : null;
}

export interface AboutMeProjectImage {
  image: AboutMeMedia | null;
  caption: string | null;
}

export interface AboutMeWorkItem {
  title: string | null;
  description: string | null;
}

/** One `page-project` document (AM-2): its card and its page. */
export interface AboutMeProject {
  documentId: string;
  name: string | null;
  sortOrder: number | null;
  summary: string | null;
  introduction: string | null;
  role: string | null;
  liveLink: string | null;
  cover: AboutMeMedia | null;
  techStack: unknown;
  challenge: string | null;
  approach: string | null;
  outcome: string | null;
  images: AboutMeProjectImage[] | null;
  work: AboutMeWorkItem[] | null;
}

/** The `labels` component of `page-about-me`, used on all project pages (AM-2). */
export interface AboutMeLabels {
  role: string | null;
  technologies: string | null;
  challenge: string | null;
  approach: string | null;
  outcome: string | null;
  work: string | null;
  openLiveSite: string | null;
  allProjects: string | null;
  nextProject: string | null;
  previousCard: string | null;
  nextCard: string | null;
}

/** Anchors of the `/about-me` sections that others link to (AM-3, AM-9): a link exists only while its section does. */
export const ABOUT_ME_SECTION_ANCHORS = { PROJECTS: 'projects', SKILLS: 'skills' } as const;

/**
 * The projects that show, in their place (AM-4): only those with a `name`, lowest `sortOrder` first,
 * no `sortOrder` last. The sort is stable, so of two with the same `sortOrder` the one the API lists first
 * (the older one) stays first.
 */
export function shownProjectsOf<T extends Pick<AboutMeProject, 'name' | 'sortOrder'>>(
  projects: readonly T[] | null | undefined,
): T[] {
  const placeOf = ({ sortOrder }: T) => sortOrder ?? Number.MAX_SAFE_INTEGER;
  return (projects ?? [])
    .filter(({ name }) => hasText(name))
    .sort((first, second) => placeOf(first) - placeOf(second));
}

/** The address to link to, or `null` when it is empty or not safe (D28 point 4, AM-5, AM-7). */
export function safeLinkOf(value: string | null | undefined): string | null {
  if (!hasText(value)) return null;
  const target = value.trim();
  return isSafeLinkTarget(target) ? target : null;
}

const TAG = /<[^>]*>/g;
const BLOCK_END = /<\/(?:p|div|li|h[1-6]|blockquote|pre|ul|ol)>|<br\s*\/?>|<hr\s*\/?>/gi;
const WHITESPACE = /\s+/g;
const ENTITY = /&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi;
const NAMED_ENTITIES: Readonly<Record<string, string>> = {
  amp: '&',
  lt: '<',
  gt: '>',
  quot: '"',
  apos: "'",
  nbsp: ' ',
};
const DECIMAL_RADIX = 10;
const HEX_RADIX = 16;
const MAX_CODE_POINT = 0x10ffff;

function decodeEntity(entity: string, decimal?: string, hex?: string, name?: string): string {
  if (name !== undefined) return NAMED_ENTITIES[name.toLowerCase()] ?? entity;
  const code =
    decimal !== undefined ? parseInt(decimal, DECIMAL_RADIX) : parseInt(hex ?? '', HEX_RADIX);
  return code > 0 && code <= MAX_CODE_POINT ? String.fromCodePoint(code) : entity;
}

/**
 * The text of a richtext value without tags, for a page description or structured data (AM-2, AM-19).
 * Block ends become a space, entities are decoded once (after the tags are gone, so `&lt;b&gt;`
 * stays the text "<b>"), and runs of white space collapse to one space.
 */
export function plainTextOf(html: string | null | undefined): string {
  if (typeof html !== 'string') return '';
  return html
    .replace(BLOCK_END, ' ')
    .replace(TAG, '')
    .replace(ENTITY, decodeEntity)
    .replace(WHITESPACE, ' ')
    .trim();
}

/** Whether a pathname is one of the four About me pages (AM-1). */
export function isAboutMePath(pathname: string): boolean {
  return (
    pathname === ABOUT_ME_PAGE_PATHS.ABOUT_ME ||
    pathname.startsWith(`${ABOUT_ME_PAGE_PATHS.ABOUT_ME}/`)
  );
}
