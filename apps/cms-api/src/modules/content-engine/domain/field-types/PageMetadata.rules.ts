import { z } from 'zod';

import { PAGE_METADATA_LIMITS, SITE_PATH_PATTERN } from '../ContentEngine.constants';

const HTTPS_PROTOCOL = 'https:';
const LAST_C0_CONTROL_CODE = 0x1f;
const DELETE_CODE = 0x7f;

export interface PageMetadata {
  title?: string | undefined;
  description?: string | undefined;
  image?: { url?: string | undefined; alt?: string | undefined } | undefined;
  openGraph?: { title?: string | undefined; description?: string | undefined } | undefined;
  canonical?: string | undefined;
  noindex?: boolean | undefined;
}

function hasControlCharacter(text: string): boolean {
  return [...text].some((char) => {
    const code = char.codePointAt(0) ?? 0;
    return code <= LAST_C0_CONTROL_CODE || code === DELETE_CODE;
  });
}

const isSitePath = (text: string) => SITE_PATH_PATTERN.test(text);

function isHttpsUrl(text: string): boolean {
  // The URL parser takes `https:///host` and `https:\\host` as `https://host`; the stored text must not.
  if (!/^https:\/\/[^/\\\s]/.test(text)) return false;
  try {
    const url = new URL(text);
    return (
      url.protocol === HTTPS_PROTOCOL &&
      url.hostname !== '' &&
      url.username === '' &&
      url.password === ''
    );
  } catch {
    return false;
  }
}

/** Plain text, trimmed, within `maxLength` code points, without a control character. */
const textOf = (maxLength: number) =>
  z
    .string()
    .transform((text) => text.trim())
    .refine((text) => !hasControlCharacter(text) && [...text].length <= maxLength);

const addressOf = (isAddress: (text: string) => boolean) =>
  textOf(PAGE_METADATA_LIMITS.addressMaxLength).refine((text) => text === '' || isAddress(text));

const pageMetadataSchema = z.strictObject({
  title: textOf(PAGE_METADATA_LIMITS.titleMaxLength).optional(),
  description: textOf(PAGE_METADATA_LIMITS.descriptionMaxLength).optional(),
  image: z
    .strictObject({
      url: addressOf((text) => isHttpsUrl(text) || isSitePath(text)).optional(),
      alt: textOf(PAGE_METADATA_LIMITS.imageAltMaxLength).optional(),
    })
    .optional(),
  openGraph: z
    .strictObject({
      title: textOf(PAGE_METADATA_LIMITS.titleMaxLength).optional(),
      description: textOf(PAGE_METADATA_LIMITS.descriptionMaxLength).optional(),
    })
    .optional(),
  canonical: addressOf(isSitePath).optional(),
  noindex: z.boolean().optional(),
});

/** Keeps the keys that hold a value: an empty text is absent. */
function withoutEmptyValues<T extends object>(group: T): Partial<T> {
  return Object.fromEntries(
    Object.entries(group).filter(([, value]) => value !== undefined && value !== ''),
  ) as Partial<T>;
}

/**
 * Checks and normalizes the value of a `metadata` field (CM-18): trimmed
 * texts, empty texts and empty groups dropped, `null` when nothing is left.
 * `undefined` = the value does not fit; never echoes the value.
 */
export function coercePageMetadata(value: unknown): PageMetadata | null | undefined {
  if (value === null) return null;
  const parsed = pageMetadataSchema.safeParse(value);
  if (!parsed.success) return undefined;
  const { image, openGraph, ...own } = parsed.data;
  const result: PageMetadata = withoutEmptyValues(own);
  const keptImage = withoutEmptyValues(image ?? {});
  const keptOpenGraph = withoutEmptyValues(openGraph ?? {});
  if (Object.keys(keptImage).length > 0) result.image = keptImage;
  if (Object.keys(keptOpenGraph).length > 0) result.openGraph = keptOpenGraph;
  return Object.keys(result).length > 0 ? result : null;
}
