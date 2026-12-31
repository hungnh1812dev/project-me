import { z } from 'zod';

import {
  PAGE_METADATA_LIMITS,
  PAGE_METADATA_TWITTER_CARDS,
  SITE_PATH_PATTERN,
} from '../ContentEngine.constants';

const HTTPS_PROTOCOL = 'https:';
const LAST_C0_CONTROL_CODE = 0x1f;
const DELETE_CODE = 0x7f;

export type PageMetadataImage = string | { url: string; alt?: string | undefined };

export interface PageMetadata {
  title?: string | undefined;
  description?: string | undefined;
  keywords?: string | string[] | undefined;
  openGraph?:
    | {
        title?: string | undefined;
        description?: string | undefined;
        images?: PageMetadataImage | PageMetadataImage[] | undefined;
      }
    | undefined;
  twitter?:
    | {
        card?: (typeof PAGE_METADATA_TWITTER_CARDS)[number] | undefined;
        title?: string | undefined;
        description?: string | undefined;
        images?: PageMetadataImage | PageMetadataImage[] | undefined;
      }
    | undefined;
  alternates?: { canonical?: string | undefined } | undefined;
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

const imageUrlSchema = addressOf((text) => isHttpsUrl(text) || isSitePath(text));

const imageSchema = z.union([
  imageUrlSchema,
  z.strictObject({
    url: imageUrlSchema,
    alt: textOf(PAGE_METADATA_LIMITS.imageAltMaxLength).optional(),
  }),
]);

const imagesSchema = z.union([
  imageSchema,
  z.array(imageSchema).max(PAGE_METADATA_LIMITS.imagesMaxEntries),
]);

const keywordSchema = textOf(PAGE_METADATA_LIMITS.keywordMaxLength);

export const pageMetadataSchema = z.strictObject({
  title: textOf(PAGE_METADATA_LIMITS.titleMaxLength).optional(),
  description: textOf(PAGE_METADATA_LIMITS.descriptionMaxLength).optional(),
  keywords: z
    .union([keywordSchema, z.array(keywordSchema).max(PAGE_METADATA_LIMITS.keywordsMaxEntries)])
    .optional(),
  openGraph: z
    .strictObject({
      title: textOf(PAGE_METADATA_LIMITS.titleMaxLength).optional(),
      description: textOf(PAGE_METADATA_LIMITS.descriptionMaxLength).optional(),
      images: imagesSchema.optional(),
    })
    .optional(),
  twitter: z
    .strictObject({
      card: z.enum(PAGE_METADATA_TWITTER_CARDS).optional(),
      title: textOf(PAGE_METADATA_LIMITS.titleMaxLength).optional(),
      description: textOf(PAGE_METADATA_LIMITS.descriptionMaxLength).optional(),
      images: imagesSchema.optional(),
    })
    .optional(),
  alternates: z.strictObject({ canonical: addressOf(isSitePath).optional() }).optional(),
});

type ParsedImage = z.infer<typeof imageSchema>;

/** Drops an image with no address and an empty `alt`; `undefined` = nothing left. */
function keptImage(image: ParsedImage): PageMetadataImage | undefined {
  if (typeof image === 'string') return image === '' ? undefined : image;
  if (image.url === '') return undefined;
  return image.alt ? { url: image.url, alt: image.alt } : { url: image.url };
}

/** One image stays one image, a list stays a list; empty entries go, an empty list is absent. */
function keptImages(
  images: z.infer<typeof imagesSchema>,
): PageMetadataImage | PageMetadataImage[] | undefined {
  if (!Array.isArray(images)) return keptImage(images);
  const kept = images.map(keptImage).filter((image) => image !== undefined);
  return kept.length > 0 ? kept : undefined;
}

function keptKeywords(keywords: string | string[]): string | string[] | undefined {
  if (!Array.isArray(keywords)) return keywords === '' ? undefined : keywords;
  const kept = keywords.filter((keyword) => keyword !== '');
  return kept.length > 0 ? kept : undefined;
}

/** Keeps the keys that hold a value; `undefined` when none is left. */
function withoutEmptyValues<T extends object>(group: T): Partial<T> | undefined {
  const kept = Object.fromEntries(
    Object.entries(group).filter(([, value]) => value !== undefined && value !== ''),
  ) as Partial<T>;
  return Object.keys(kept).length > 0 ? kept : undefined;
}

/**
 * Checks and normalizes the value of a `metadata` field (CM-18): trimmed
 * texts, empty texts, lists and groups dropped, `null` when nothing is left.
 * `undefined` = the value does not fit; never echoes the value.
 */
export function coercePageMetadata(value: unknown): PageMetadata | null | undefined {
  if (value === null) return null;
  const parsed = pageMetadataSchema.safeParse(value);
  if (!parsed.success) return undefined;
  const { title, description, keywords, openGraph, twitter, alternates } = parsed.data;
  const result: PageMetadata = {
    ...withoutEmptyValues({
      title,
      description,
      keywords: keywords === undefined ? undefined : keptKeywords(keywords),
    }),
  };
  const keptOpenGraph = withoutEmptyValues({
    title: openGraph?.title,
    description: openGraph?.description,
    images: openGraph?.images === undefined ? undefined : keptImages(openGraph.images),
  });
  const keptTwitter = withoutEmptyValues({
    card: twitter?.card,
    title: twitter?.title,
    description: twitter?.description,
    images: twitter?.images === undefined ? undefined : keptImages(twitter.images),
  });
  const keptAlternates = withoutEmptyValues({ canonical: alternates?.canonical });
  if (keptOpenGraph) result.openGraph = keptOpenGraph;
  if (keptTwitter) result.twitter = keptTwitter;
  if (keptAlternates) result.alternates = keptAlternates;
  return Object.keys(result).length > 0 ? result : null;
}
