import 'server-only';

import type { Metadata } from 'next';
import { connection } from 'next/server';

import { allowedImageOrigins, getServerEnv } from '@/config/env/Server.env';
import { LAST_RESORT_TEXT } from '@/config/fallback/LastResort.constants';
import { PAGE_METADATA_LIMITS } from '@/config/security/Security.constants';
import { loadSiteHeader } from '@/features/site-header/SiteHeader.server';
import { hasText, plainTextOf } from '@/lib/text/TextTemplate.rules';

import {
  isHiddenFromSearch,
  storedPageMetadataOf,
  type PageMetadataImage,
  type StoredPageMetadata,
} from './PageMetadata.graphql';

/** The share picture of every page is the file `opengraph-image` beside its route. */
export const SHARE_IMAGE_FILE = 'opengraph-image';
export const SHARE_IMAGE_SIZE = { width: 1200, height: 630 } as const;
const DESCRIPTION_MAX_LENGTH = 160;
/** Longest text of a page title and of each line drawn on the share picture. */
export const TITLE_MAX_LENGTH = 70;
export const SHARE_LINE_MAX_LENGTH = 90;
const ELLIPSIS = '…';
const TITLE_SEPARATOR = ' - ';
const DEFAULT_TWITTER_CARD = 'summary_large_image';

export interface PageMetadataInput {
  /** The page's own address on the site, e.g. `/about-me/projects`. */
  path: string;
  title: string | null;
  /** Plain text or richtext; tags are removed and the text is cut to a search snippet. */
  description: string | null | undefined;
  /** The address of the share picture when it is not the drawn one; absolute, or a path on the site. */
  imageUrl?: string | null;
  /** Alternative text of the share picture. */
  imageAlt?: string | null;
  /** The `metadata` value the page's own query read; checked here again (WEB-16), never trusted. */
  stored?: unknown;
  /** The `hideSearchEngine` value the page's own query read; only the boolean `true` counts (WEB-16). */
  hideSearchEngine?: unknown;
  /** Whether the page has a share picture of its own, drawn or its cover; `false` for a page that has none. Default `true`. */
  hasOwnShareImage?: boolean;
}

/** The title from the parts that have text, joined by one separator; `null` with none. */
export function titleOf(...parts: (string | null | undefined)[]): string | null {
  const title = parts.filter(hasText).join(TITLE_SEPARATOR);
  return title === '' ? null : cappedTextOf(title, TITLE_MAX_LENGTH);
}

/** `text` cut at the last word before `maxLength` with an ellipsis; text within the limit stays. */
export function cappedTextOf(text: string, maxLength: number): string {
  if (text.length <= maxLength) return text;
  const cut = text.slice(0, maxLength - ELLIPSIS.length);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > 0 ? cut.slice(0, lastSpace) : cut).trimEnd()}${ELLIPSIS}`;
}

/** A search snippet: the text of `html`, capped at the description limit. */
export function descriptionOf(html: string | null | undefined): string | undefined {
  const text = plainTextOf(html);
  return text === '' ? undefined : cappedTextOf(text, DESCRIPTION_MAX_LENGTH);
}

/** Makes an address absolute on the site's origin; an address that already has one stays. */
function absoluteUrlOf(origin: string, address: string): string {
  return new URL(address, origin).toString();
}

/** Absolute address of a page on `WEB_ORIGIN`, for structured data. */
export function pageUrlOf(path: string): string {
  return absoluteUrlOf(getServerEnv().webOrigin, path);
}

/** The first of `candidates` that has text; `undefined` with none. */
function firstTextOf(...candidates: (string | null | undefined)[]): string | undefined {
  return candidates.find(hasText);
}

/** The site metadata of layer 1 (`header.metadata`) and the site name, from the one per-request header read. */
async function readSiteMetadata(
  imageOrigins: readonly string[],
): Promise<{ appName: string; site: StoredPageMetadata }> {
  const siteHeader = await loadSiteHeader();
  return {
    appName: siteHeader?.header.appName ?? LAST_RESORT_TEXT.appName,
    site: storedPageMetadataOf(siteHeader?.header.metadata, imageOrigins),
  };
}

function imageOriginsOf(webOrigin: string): string[] {
  return [webOrigin, ...allowedImageOrigins()];
}

/**
 * The title and description of the root layout: the site metadata (`header.metadata`), else the app
 * name for the title (WEB-16 layer 1 and the last-resort text). Sets nothing else, so no canonical,
 * robots or Open Graph tag reaches a page that sets none.
 */
export async function siteMetadataOf(): Promise<Metadata> {
  const { appName, site } = await readSiteMetadata(imageOriginsOf(getServerEnv().webOrigin));
  return {
    title: site.title ?? appName,
    ...(site.description !== undefined ? { description: site.description } : {}),
  };
}

/** The code defaults of a page as a `Metadata` part (layer 2): only keys the page has a value for, texts capped like stored ones (AM-19). */
function defaultsOf(input: PageMetadataInput): StoredPageMetadata {
  const title = firstTextOf(input.title);
  const description = descriptionOf(input.description);
  const image = defaultImageOf(input);
  return {
    ...(title !== undefined ? { title: cappedTextOf(title, TITLE_MAX_LENGTH) } : {}),
    ...(description !== undefined ? { description } : {}),
    ...(image !== undefined ? { openGraph: { images: [image] } } : {}),
    twitter: { card: DEFAULT_TWITTER_CARD },
  };
}

/** The page's own share picture: its cover, else the drawn picture beside its route; none for a page with no picture of its own. */
function defaultImageOf(input: PageMetadataInput): PageMetadataImage | undefined {
  if (input.hasOwnShareImage === false) return undefined;
  const cover = firstTextOf(input.imageUrl);
  const alt = firstTextOf(input.imageAlt);
  return {
    url: cover ?? `${input.path}/${SHARE_IMAGE_FILE}`,
    ...(cover === undefined ? SHARE_IMAGE_SIZE : {}),
    ...(alt !== undefined
      ? { alt: cappedTextOf(alt.trim(), PAGE_METADATA_LIMITS.imageAltMaxLength) }
      : {}),
  };
}

/** The site layer without its `alternates`: the site's canonical belongs to `/` only (PS-20). */
function siteLayerOf(site: StoredPageMetadata): StoredPageMetadata {
  const layer = { ...site };
  delete layer.alternates;
  return layer;
}

/** Makes the addresses of share pictures absolute on the site's origin. */
function absoluteImagesOf(images: PageMetadataImage[], origin: string): PageMetadataImage[] {
  return images.map((image) => ({ ...image, url: absoluteUrlOf(origin, image.url) }));
}

/**
 * The head tags of one page: the site values, the page's code defaults and its stored `metadata`
 * spread one level, the later layer replacing a top-level key whole (WEB-16 "Layers"); then the fixed
 * rules, which a stored value never sets: canonical and `og:url` absolute on `WEB_ORIGIN`, the Open
 * Graph type, the share texts, the default Twitter card and robots. Off the production stack the page
 * stays out of search and keeps its sharing tags (PS-4); on it `hideSearchEngine` adds `noindex, follow`.
 * The origin and stack are read per request, never at build.
 */
export async function pageMetadataOf(input: PageMetadataInput): Promise<Metadata> {
  await connection();
  const { appEnv, webOrigin } = getServerEnv();
  const imageOrigins = imageOriginsOf(webOrigin);
  const { appName, site } = await readSiteMetadata(imageOrigins);
  const stored = storedPageMetadataOf(input.stored, imageOrigins);
  const merged: StoredPageMetadata = { ...siteLayerOf(site), ...defaultsOf(input), ...stored };
  const url = absoluteUrlOf(webOrigin, merged.alternates?.canonical ?? input.path);
  const title = merged.title ?? appName;
  const { openGraph, twitter } = merged;
  const description = openGraph?.description ?? merged.description;
  const openGraphImages = absoluteImagesOf(openGraph?.images ?? [], webOrigin);
  const twitterImages = absoluteImagesOf(twitter?.images ?? [], webOrigin);
  return {
    title,
    ...(merged.description !== undefined ? { description: merged.description } : {}),
    ...(merged.keywords !== undefined ? { keywords: merged.keywords } : {}),
    alternates: { canonical: url },
    openGraph: {
      type: 'website',
      url,
      title: openGraph?.title ?? title,
      ...(description !== undefined ? { description } : {}),
      ...(openGraphImages.length > 0 ? { images: openGraphImages } : {}),
    },
    twitter: {
      card: twitter?.card ?? DEFAULT_TWITTER_CARD,
      ...(twitter?.title !== undefined ? { title: twitter.title } : {}),
      ...(twitter?.description !== undefined ? { description: twitter.description } : {}),
      ...(twitterImages.length > 0 ? { images: twitterImages } : {}),
    },
    ...robotsOf(appEnv, input.hideSearchEngine),
  };
}

/** The robots rule, last and above every stored value: off production never indexed; on it a hidden page keeps its links followed. */
function robotsOf(appEnv: string, hideSearchEngine: unknown): Metadata {
  if (appEnv !== 'production') return { robots: { index: false, follow: false } };
  return isHiddenFromSearch(hideSearchEngine) ? { robots: { index: false, follow: true } } : {};
}
