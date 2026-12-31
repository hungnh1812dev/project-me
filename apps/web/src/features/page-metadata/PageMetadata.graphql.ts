import { z } from 'zod';

import {
  PAGE_METADATA_LIMITS,
  PAGE_METADATA_TWITTER_CARDS,
  SITE_PATH_PATTERN,
} from '@/config/security/Security.constants';

/** What every page query embeds for its stored values: the `metadata` JSON value and `hideSearchEngine` (WEB-16, PS-20); a JSON value takes no sub-selection. */
export const PAGE_METADATA_SELECTION = 'metadata hideSearchEngine';

/**
 * The old selection of a page's `metadata` (`metadata { ${PAGE_METADATA_FIELDS} }`); kept until PMJ-6 moves
 * the last page queries to `PAGE_METADATA_SELECTION`, then removed.
 */
export const PAGE_METADATA_FIELDS = `title
    description
    image {
      url
      alt
    }
    openGraph {
      title
      description
    }
    canonical
    noindex`;

/** The old `metadata` value as read; removed with `PAGE_METADATA_FIELDS` in PMJ-6. */
export interface PageMetadataRead {
  title?: string | null;
  description?: string | null;
  image?: { url?: string | null; alt?: string | null } | null;
  openGraph?: { title?: string | null; description?: string | null } | null;
  canonical?: string | null;
  noindex?: boolean | null;
}

/** An image of a stored value: its address, its alt text, and the size the page's own drawn picture has. */
export interface PageMetadataImage {
  url: string;
  alt?: string;
  width?: number;
  height?: number;
}

export type PageMetadataTwitterCard = (typeof PAGE_METADATA_TWITTER_CARDS)[number];

/** The `metadata` value after the CM-18 checks, in the shape of the Next.js `Metadata` object: only keys that hold a valid value are present. */
export interface StoredPageMetadata {
  title?: string;
  description?: string;
  keywords?: string | string[];
  openGraph?: { title?: string; description?: string; images?: PageMetadataImage[] };
  twitter?: {
    card?: PageMetadataTwitterCard;
    title?: string;
    description?: string;
    images?: PageMetadataImage[];
  };
  alternates?: { canonical: string };
}

/** Whether a page is kept out of search: only the boolean `true` counts (WEB-16); `null` and absent are off. */
export function isHiddenFromSearch(value: unknown): boolean {
  return value === true;
}

const HTTPS_ADDRESS_START = /^https:\/\/[^/\\\s]/;
const LAST_C0_CONTROL_CODE = 0x1f;
const DELETE_CODE = 0x7f;

function hasControlCharacter(text: string): boolean {
  return [...text].some((character) => {
    const code = character.codePointAt(0) ?? 0;
    return code <= LAST_C0_CONTROL_CODE || code === DELETE_CODE;
  });
}

/** Plain text, trimmed, within `maxLength` code points and without a control character; an empty text is absent. */
function textOf(value: unknown, maxLength: number): string | undefined {
  const parsed = z.string().safeParse(value);
  if (!parsed.success) return undefined;
  const text = parsed.data.trim();
  return text !== '' && !hasControlCharacter(text) && [...text].length <= maxLength
    ? text
    : undefined;
}

function addressOf(value: unknown, isAddress: (text: string) => boolean): string | undefined {
  const text = textOf(value, PAGE_METADATA_LIMITS.addressMaxLength);
  return text !== undefined && isAddress(text) ? text : undefined;
}

const isSitePath = (text: string) => SITE_PATH_PATTERN.test(text);

/** An `https:` address with a host and no credentials, on one of `origins`. */
function isHttpsAddressOn(text: string, origins: readonly string[]): boolean {
  if (!HTTPS_ADDRESS_START.test(text)) return false;
  try {
    const url = new URL(text);
    return url.username === '' && url.password === '' && origins.includes(url.origin);
  } catch {
    return false;
  }
}

/** The own keys of a plain object; anything else, and any inherited key, is absent. */
function objectOf(value: unknown): Readonly<Record<string, unknown>> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value));
}

/** Keeps the keys that hold a value; the group is absent when none is left. */
function compact<Group extends object>(group: Group): Present<Group> | undefined {
  const kept = Object.entries(group).filter(([, value]) => value !== undefined);
  return kept.length > 0 ? (Object.fromEntries(kept) as Present<Group>) : undefined;
}

type Present<Group> = { [Key in keyof Group]?: Exclude<Group[Key], undefined> };

const isImageAddress = (allowedImageOrigins: readonly string[]) => (text: string) =>
  isSitePath(text) || isHttpsAddressOn(text, allowedImageOrigins);

/** One image given as an address or as `{ url, alt }`; an entry with no valid address is absent, a bad `alt` is dropped alone. */
function imageOf(
  entry: unknown,
  allowedImageOrigins: readonly string[],
): PageMetadataImage | undefined {
  const isAddress = isImageAddress(allowedImageOrigins);
  if (typeof entry === 'string') {
    const url = addressOf(entry, isAddress);
    return url === undefined ? undefined : { url };
  }
  const source = objectOf(entry);
  const url = addressOf(source.url, isAddress);
  if (url === undefined) return undefined;
  const alt = textOf(source.alt, PAGE_METADATA_LIMITS.imageAltMaxLength);
  return alt === undefined ? { url } : { url, alt };
}

/** One image or a list of images, as a list; a list over the cap drops the whole key, within it an entry that fails is dropped alone. */
function imagesOf(
  value: unknown,
  allowedImageOrigins: readonly string[],
): PageMetadataImage[] | undefined {
  const entries: unknown[] = Array.isArray(value) ? value : [value];
  if (entries.length > PAGE_METADATA_LIMITS.imagesMaxEntries) return undefined;
  const kept = entries
    .map((entry) => imageOf(entry, allowedImageOrigins))
    .filter((image) => image !== undefined);
  return kept.length > 0 ? kept : undefined;
}

/** One keyword, or a list of keywords as a list; a list over the cap drops the whole key, within it an entry that fails is dropped alone. */
function keywordsOf(value: unknown): string | string[] | undefined {
  if (!Array.isArray(value)) return textOf(value, PAGE_METADATA_LIMITS.keywordMaxLength);
  if (value.length > PAGE_METADATA_LIMITS.keywordsMaxEntries) return undefined;
  const kept = value
    .map((entry) => textOf(entry, PAGE_METADATA_LIMITS.keywordMaxLength))
    .filter((keyword) => keyword !== undefined);
  return kept.length > 0 ? kept : undefined;
}

function twitterCardOf(value: unknown): PageMetadataTwitterCard | undefined {
  return PAGE_METADATA_TWITTER_CARDS.find((card) => card === value);
}

/**
 * Reads a `metadata` value with the CM-18 rules and caps again (WEB-16): each key that breaks a rule
 * is dropped on its own, so the key of the layer below stays; an object or list left empty is absent;
 * an image address is kept only as a path on the site or an `https:` address on one of
 * `allowedImageOrigins` (D17); the keys of the shape stored before 2026-12-31 (`image`, `canonical`,
 * `noindex`) are ignored. Never throws and never echoes the value.
 */
export function storedPageMetadataOf(
  value: unknown,
  allowedImageOrigins: readonly string[],
): StoredPageMetadata {
  const source = objectOf(value);
  const openGraph = objectOf(source.openGraph);
  const twitter = objectOf(source.twitter);
  const canonical = addressOf(objectOf(source.alternates).canonical, isSitePath);
  const stored: StoredPageMetadata = {};
  const title = textOf(source.title, PAGE_METADATA_LIMITS.titleMaxLength);
  const description = textOf(source.description, PAGE_METADATA_LIMITS.descriptionMaxLength);
  const keywords = keywordsOf(source.keywords);
  const storedOpenGraph = compact({
    title: textOf(openGraph.title, PAGE_METADATA_LIMITS.titleMaxLength),
    description: textOf(openGraph.description, PAGE_METADATA_LIMITS.descriptionMaxLength),
    images: imagesOf(openGraph.images, allowedImageOrigins),
  });
  const storedTwitter = compact({
    card: twitterCardOf(twitter.card),
    title: textOf(twitter.title, PAGE_METADATA_LIMITS.titleMaxLength),
    description: textOf(twitter.description, PAGE_METADATA_LIMITS.descriptionMaxLength),
    images: imagesOf(twitter.images, allowedImageOrigins),
  });
  if (title !== undefined) stored.title = title;
  if (description !== undefined) stored.description = description;
  if (keywords !== undefined) stored.keywords = keywords;
  if (storedOpenGraph !== undefined) stored.openGraph = storedOpenGraph;
  if (storedTwitter !== undefined) stored.twitter = storedTwitter;
  if (canonical !== undefined) stored.alternates = { canonical };
  return stored;
}

/** Whether a page is listed in the sitemap: unless its `noindex` is the boolean `true` (ABM-24, PS-20); removed in PMJ-6 with its last callers. */
export function isListedInSitemap(metadata: PageMetadataRead | null | undefined): boolean {
  return metadata?.noindex !== true;
}
