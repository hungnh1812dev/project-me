import 'server-only';

import type { Metadata } from 'next';
import { connection } from 'next/server';

import { allowedImageOrigins, getServerEnv } from '@/config/env/Server.env';
import { LAST_RESORT_TEXT } from '@/config/fallback/LastResort.constants';
import { loadSiteHeader } from '@/features/site-header/SiteHeader.server';
import { hasText, plainTextOf } from '@/lib/text/TextTemplate.rules';

import { storedPageMetadataOf, type StoredPageMetadata } from './PageMetadata.graphql';

/** The share picture of every page is the file `opengraph-image` beside its route. */
export const SHARE_IMAGE_FILE = 'opengraph-image';
export const SHARE_IMAGE_SIZE = { width: 1200, height: 630 } as const;
const DESCRIPTION_MAX_LENGTH = 160;
/** Longest text of a page title and of each line drawn on the share picture. */
export const TITLE_MAX_LENGTH = 70;
export const SHARE_LINE_MAX_LENGTH = 90;
const ELLIPSIS = '…';
const TITLE_SEPARATOR = ' - ';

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

/** The site metadata of layer 3 (`header.metadata`) and the site name, from the one per-request header read. */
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
 * name for the title (WEB-16 layers 3 and 4). Sets nothing else, so no canonical, robots or Open Graph
 * tag reaches a page that sets none.
 */
export async function siteMetadataOf(): Promise<Metadata> {
  const { appName, site } = await readSiteMetadata(imageOriginsOf(getServerEnv().webOrigin));
  return {
    title: site.title ?? appName,
    ...(site.description !== undefined ? { description: site.description } : {}),
  };
}

/**
 * The title, description, canonical address, Open Graph and Twitter tags and robots of one page,
 * with absolute addresses on `WEB_ORIGIN` (AM-19, WEB-16). Each value takes the first layer with
 * text: the page's stored `metadata`, its code defaults, the site metadata, the app name. Off the
 * production stack the page stays out of search and keeps its sharing tags (PS-4); on it a stored
 * `noindex` only adds `noindex, follow`. The origin and stack are read per request, never at build.
 */
export async function pageMetadataOf(input: PageMetadataInput): Promise<Metadata> {
  await connection();
  const { appEnv, webOrigin } = getServerEnv();
  const imageOrigins = imageOriginsOf(webOrigin);
  const { path, hasOwnShareImage = true } = input;
  const stored = storedPageMetadataOf(input.stored, imageOrigins);
  const { appName, site } = await readSiteMetadata(imageOrigins);
  const defaultDescription = descriptionOf(input.description);
  const title = firstTextOf(stored.title, input.title, site.title) ?? appName;
  const description = firstTextOf(stored.description, defaultDescription, site.description);
  const openGraphTitle =
    firstTextOf(
      stored.openGraph?.title,
      stored.title,
      input.title,
      site.openGraph?.title,
      site.title,
    ) ?? appName;
  const openGraphDescription = firstTextOf(
    stored.openGraph?.description,
    stored.description,
    defaultDescription,
    site.openGraph?.description,
    site.description,
  );
  const url = absoluteUrlOf(webOrigin, stored.canonical ?? path);
  const images = shareImagesOf(input, stored, site, hasOwnShareImage, webOrigin);
  return {
    title,
    ...(description !== undefined ? { description } : {}),
    alternates: { canonical: url },
    openGraph: {
      type: 'website',
      url,
      title: openGraphTitle,
      ...(openGraphDescription !== undefined ? { description: openGraphDescription } : {}),
      ...(images.length > 0 ? { images } : {}),
    },
    twitter: {
      card: 'summary_large_image',
      title: openGraphTitle,
      ...(openGraphDescription !== undefined ? { description: openGraphDescription } : {}),
      ...(images.length > 0
        ? {
            images: images.map(({ url: imageUrl, alt }) =>
              alt === undefined ? imageUrl : { url: imageUrl, alt },
            ),
          }
        : {}),
    },
    ...robotsOf(appEnv, stored),
  };
}

interface ShareImage {
  url: string;
  alt?: string;
  width?: number;
  height?: number;
}

/** The share picture: the stored image, else the page's own (drawn or its cover), else the site image; none when no layer has one. The alt text goes with its image. */
function shareImagesOf(
  input: PageMetadataInput,
  stored: StoredPageMetadata,
  site: StoredPageMetadata,
  hasOwnShareImage: boolean,
  webOrigin: string,
): ShareImage[] {
  const altOf = (alt: string | null | undefined) => (hasText(alt) ? { alt: alt.trim() } : {});
  if (stored.image?.url !== undefined) {
    return [{ url: absoluteUrlOf(webOrigin, stored.image.url), ...altOf(stored.image.alt) }];
  }
  if (hasOwnShareImage) {
    const cover = hasText(input.imageUrl) ? input.imageUrl : null;
    return [
      {
        url: absoluteUrlOf(webOrigin, cover ?? `${input.path}/${SHARE_IMAGE_FILE}`),
        ...(cover === null ? SHARE_IMAGE_SIZE : {}),
        ...altOf(stored.image?.alt ?? input.imageAlt),
      },
    ];
  }
  if (site.image?.url !== undefined) {
    return [{ url: absoluteUrlOf(webOrigin, site.image.url), ...altOf(site.image.alt) }];
  }
  return [];
}

/** The robots rule, last and above every stored value: off production never indexed; on it `noindex` keeps the links followed. */
function robotsOf(appEnv: string, stored: StoredPageMetadata): Metadata {
  if (appEnv !== 'production') return { robots: { index: false, follow: false } };
  return stored.noindex === true ? { robots: { index: false, follow: true } } : {};
}
