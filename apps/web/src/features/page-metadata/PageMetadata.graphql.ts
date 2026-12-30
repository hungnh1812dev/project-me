import { z } from 'zod';

import { PAGE_METADATA_LIMITS, SITE_PATH_PATTERN } from '@/config/security/Security.constants';

/** The selection of a page's `metadata` field: every page query embeds it as `metadata { ${PAGE_METADATA_FIELDS} }` (WEB-16). */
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

/** The `metadata` value as the content API returns it: an absent key is `null`. Untrusted until `storedPageMetadataOf` has read it. */
export interface PageMetadataRead {
  title?: string | null;
  description?: string | null;
  image?: { url?: string | null; alt?: string | null } | null;
  openGraph?: { title?: string | null; description?: string | null } | null;
  canonical?: string | null;
  noindex?: boolean | null;
}

/** The `metadata` value after the CM-18 checks: only keys that hold a valid value are present. */
export interface StoredPageMetadata {
  title?: string;
  description?: string;
  image?: { url?: string; alt?: string };
  openGraph?: { title?: string; description?: string };
  canonical?: string;
  noindex?: boolean;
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
function groupOf<Key extends string>(
  group: Record<Key, string | undefined>,
): { [Name in Key]?: string } | undefined {
  const kept = Object.fromEntries(Object.entries(group).filter(([, value]) => value !== undefined));
  return Object.keys(kept).length > 0 ? (kept as { [Name in Key]?: string }) : undefined;
}

/**
 * Reads a `metadata` value with the CM-18 rules and caps again (WEB-16): each key that breaks a rule
 * is dropped on its own, so its default stays; an image address is kept only as a path on the site or
 * an `https:` address on one of `allowedImageOrigins` (D17). Never throws and never echoes the value.
 */
export function storedPageMetadataOf(
  value: unknown,
  allowedImageOrigins: readonly string[],
): StoredPageMetadata {
  const source = objectOf(value);
  const image = objectOf(source.image);
  const openGraph = objectOf(source.openGraph);
  const stored: StoredPageMetadata = {};
  const title = textOf(source.title, PAGE_METADATA_LIMITS.titleMaxLength);
  const description = textOf(source.description, PAGE_METADATA_LIMITS.descriptionMaxLength);
  const canonical = addressOf(source.canonical, isSitePath);
  const storedImage = groupOf({
    url: addressOf(
      image.url,
      (text) => isSitePath(text) || isHttpsAddressOn(text, allowedImageOrigins),
    ),
    alt: textOf(image.alt, PAGE_METADATA_LIMITS.imageAltMaxLength),
  });
  const storedOpenGraph = groupOf({
    title: textOf(openGraph.title, PAGE_METADATA_LIMITS.titleMaxLength),
    description: textOf(openGraph.description, PAGE_METADATA_LIMITS.descriptionMaxLength),
  });
  if (title !== undefined) stored.title = title;
  if (description !== undefined) stored.description = description;
  if (storedImage !== undefined) stored.image = storedImage;
  if (storedOpenGraph !== undefined) stored.openGraph = storedOpenGraph;
  if (canonical !== undefined) stored.canonical = canonical;
  if (typeof source.noindex === 'boolean') stored.noindex = source.noindex;
  return stored;
}

/** Whether a page is listed in the sitemap: unless its `noindex` is the boolean `true` (ABM-24, PS-20); takes the stored or the read value. */
export function isListedInSitemap(metadata: PageMetadataRead | null | undefined): boolean {
  return metadata?.noindex !== true;
}
