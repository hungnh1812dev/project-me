import 'server-only';

import type { Metadata } from 'next';
import { connection } from 'next/server';

import { getServerEnv } from '@/config/env/Server.env';
import { LAST_RESORT_TEXT } from '@/config/fallback/LastResort.constants';
import { ABOUT_ME_PAGE_PATHS } from '@/config/http/Api.endpoints';
import { loadSiteHeader } from '@/features/site-header/SiteHeader.server';
import { hasText } from '@/lib/text/TextTemplate.rules';

import { plainTextOf } from './AboutMe.rules';
import { breadcrumbJsonLd } from './StructuredData';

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

/**
 * The title, description, canonical address, Open Graph and Twitter tags of one page, with absolute
 * addresses on `WEB_ORIGIN` (AM-19). Off the production stack the page stays out of search and keeps
 * its sharing tags (PS-4). The origin and stack are read per request, never at build.
 */
export async function pageMetadataOf(input: PageMetadataInput): Promise<Metadata> {
  await connection();
  const { appEnv, webOrigin } = getServerEnv();
  const { path, title } = input;
  const description = descriptionOf(input.description);
  const url = absoluteUrlOf(webOrigin, path);
  const image = absoluteUrlOf(webOrigin, input.imageUrl ?? `${path}/${SHARE_IMAGE_FILE}`);
  const images = [
    {
      url: image,
      ...(input.imageUrl === undefined || input.imageUrl === null ? SHARE_IMAGE_SIZE : {}),
      ...(hasText(input.imageAlt) ? { alt: input.imageAlt } : {}),
    },
  ];
  return {
    ...(title !== null ? { title } : {}),
    ...(description !== undefined ? { description } : {}),
    alternates: { canonical: url },
    openGraph: {
      type: 'website',
      url,
      ...(title !== null ? { title } : {}),
      ...(description !== undefined ? { description } : {}),
      images,
    },
    twitter: {
      card: 'summary_large_image',
      ...(title !== null ? { title } : {}),
      ...(description !== undefined ? { description } : {}),
      images: images.map(({ url: imageUrl, alt }) =>
        alt === undefined ? imageUrl : { url: imageUrl, alt },
      ),
    },
    ...(appEnv !== 'production' ? { robots: { index: false, follow: false } } : {}),
  };
}

/**
 * The `BreadcrumbList` of a page under `/about-me` (AM-19): the site name at `/about-me`, then each
 * named step. A step with no text is left out. Runs in the page render, which is already per request.
 */
export async function breadcrumbOf(
  steps: readonly { name: string | null; path: string }[],
): Promise<ReturnType<typeof breadcrumbJsonLd>> {
  const { webOrigin } = getServerEnv();
  const siteHeader = await loadSiteHeader();
  const root = {
    name: siteHeader?.header.appName ?? LAST_RESORT_TEXT.appName,
    path: ABOUT_ME_PAGE_PATHS.ABOUT_ME,
  };
  const named = steps.flatMap((step) =>
    hasText(step.name) ? [{ name: step.name, path: step.path }] : [],
  );
  return breadcrumbJsonLd(
    [root, ...named].map(({ name, path }) => ({ name, url: absoluteUrlOf(webOrigin, path) })),
  );
}

/** Absolute address of a page on `WEB_ORIGIN`, for structured data. */
export function pageUrlOf(path: string): string {
  return absoluteUrlOf(getServerEnv().webOrigin, path);
}
