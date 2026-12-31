/** Header names the proxy and Next.js agree on for the per-request nonce. */
export const CSP_HEADER = 'Content-Security-Policy';
export const NONCE_HEADER = 'x-nonce';

/** Bytes of randomness in a nonce (128 bits, base64 encoded). */
export const NONCE_BYTES = 16;

/** Cloudinary delivery origin for images (SPEC D17: `img-src`). */
export const CLOUDINARY_IMAGE_ORIGIN = 'https://res.cloudinary.com';

/** Palette hexes a richtext `span` may carry as `color` (SPEC D13); mirrors cms-api `richtextTextColors`. */
export const RICHTEXT_TEXT_COLOR_HEXES = [
  '#475569',
  '#b91c1c',
  '#c2410c',
  '#b45309',
  '#15803d',
  '#0f766e',
  '#1d4ed8',
  '#6d28d9',
  '#be185d',
] as const;

/** `text-align` values kept on richtext paragraphs and headings; mirrors cms-api `richtextTextAlignments`. */
export const RICHTEXT_TEXT_ALIGNMENTS = ['left', 'center', 'right', 'justify'] as const;

/** Longest richtext URL kept: a link `href` or an external image `src` (RT-4); mirrors cms-api `RICHTEXT_URL_MAX_LENGTH`. */
export const RICHTEXT_URL_MAX_LENGTH = 2048;

/** Longest `alt` kept on an external richtext image; mirrors cms-api `RICHTEXT_IMAGE_ALT_MAX_LENGTH`. */
export const RICHTEXT_IMAGE_ALT_MAX_LENGTH = 500;

/** Request header the proxy sets so the root layout knows the tag manager is on for this request. */
export const TAG_MANAGER_ID_HEADER = 'x-tag-manager-id';

/** Request header the proxy sets on `/cv` paths so the root layout can drop the footer heading from the CV reading order. */
export const CV_PAGE_HEADER = 'x-cv-page';

/** Request headers that mark a prefetch; the layout also skips the consent gate on them (the proxy runs on them too). */
export const PREFETCH_HEADERS = { ROUTER: 'next-router-prefetch', PURPOSE: 'purpose' } as const;
export const PREFETCH_PURPOSE_VALUE = 'prefetch';

/** Tag manager and GA4 (no Ads) sources the CSP adds where the tag is on; no `frame-src`: no noscript iframe. */
export const TAG_MANAGER_CSP_SOURCES = {
  'script-src': ['https://www.googletagmanager.com'],
  'img-src': ['https://www.googletagmanager.com', 'https://*.google-analytics.com'],
  'connect-src': [
    'https://www.googletagmanager.com',
    'https://*.google-analytics.com',
    'https://*.analytics.google.com',
  ],
} as const satisfies Record<string, readonly string[]>;

const SELF = "'self'";
const NONE = "'none'";

export const CSP_KEYWORDS = {
  SELF,
  NONE,
  HTTPS_SCHEME: 'https:',
  STRICT_DYNAMIC: "'strict-dynamic'",
  UNSAFE_INLINE: "'unsafe-inline'",
  UNSAFE_EVAL: "'unsafe-eval'",
} as const;

/** Most images kept in one richtext gallery (RT-6); mirrors cms-api `RICHTEXT_GALLERY_MAX_IMAGES`. */
export const RICHTEXT_GALLERY_MAX_IMAGES = 20;

/** Caps of the stored page metadata texts (CM-18), checked again on read (WEB-16); mirrors cms-api `pageMetadataLimits`. */
export const PAGE_METADATA_LIMITS = {
  titleMaxLength: 70,
  descriptionMaxLength: 160,
  imageAltMaxLength: 160,
  addressMaxLength: 2048,
  keywordsMaxEntries: 20,
  keywordMaxLength: 100,
  imagesMaxEntries: 4,
} as const;

/** Values of `twitter.card` a stored value may hold (CM-18); mirrors cms-api `pageMetadataTwitterCards`. */
export const PAGE_METADATA_TWITTER_CARDS = ['summary', 'summary_large_image'] as const;

/** The dotted key paths a stored value may hold (CM-18 "Keys"); mirrors cms-api `pageMetadataKeyPaths`. */
export const PAGE_METADATA_KEY_PATHS = [
  'title',
  'description',
  'keywords',
  'openGraph.title',
  'openGraph.description',
  'openGraph.images',
  'twitter.card',
  'twitter.title',
  'twitter.description',
  'twitter.images',
  'alternates.canonical',
] as const;

/** A path on this site: one leading `/`, not `//`, no `\`, whitespace or `#` (CM-18); mirrors cms-api `sitePathPattern`. */
export const SITE_PATH_PATTERN = /^\/(?!\/)[^\\\s#]*$/;
