/** Page sizes the library offers (API max 100). */
export const MEDIA_PAGE_SIZES = [10, 20, 50, 100] as const;

export const MEDIA_DEFAULT_PAGE_SIZE = 10;

/** Wait after the last keystroke before the search runs. */
export const MEDIA_SEARCH_DEBOUNCE_MS = 300;

/** Longest alt text the API accepts (characters); mirrors cms-api ALT_MAX_LENGTH. */
export const MEDIA_ALT_MAX_LENGTH = 500;

/** Kinds in display order; `MediaKind` is derived from it. */
export const MEDIA_KINDS = ['image', 'video', 'audio', 'pdf'] as const;

export type MediaKind = (typeof MEDIA_KINDS)[number];

/** Types the API accepts (SPEC D12); mirrors `mediaUpload.allowedMimeTypes` of the public constants. */
export const MEDIA_ALLOWED_MIME_TYPES: readonly string[] = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
  'application/pdf',
  'video/mp4',
  'audio/mpeg',
  'audio/mp4',
  'audio/x-m4a',
  'audio/wav',
  'audio/ogg',
];

/**
 * Types some browsers report instead of the allowlisted one. A client-side convenience only: the
 * table is not part of the shared contract and the API decides by the file's bytes.
 */
export const MEDIA_MIME_ALIASES: Readonly<Record<string, string>> = {
  'audio/mp3': 'audio/mpeg',
  'audio/x-mpeg': 'audio/mpeg',
  'audio/x-wav': 'audio/wav',
  'audio/wave': 'audio/wav',
  'audio/vnd.wave': 'audio/wav',
  'audio/m4a': 'audio/x-m4a',
};

/** Allowlisted type of a file whose browser reports no type, by lower-cased extension. */
export const MEDIA_TYPE_BY_EXTENSION: Readonly<Record<string, string>> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  gif: 'image/gif',
  avif: 'image/avif',
  pdf: 'application/pdf',
  mp4: 'video/mp4',
  mp3: 'audio/mpeg',
  m4a: 'audio/x-m4a',
  wav: 'audio/wav',
  ogg: 'audio/ogg',
};

/** The allowlisted types an editor may place inline: images only. */
export const MEDIA_IMAGE_MIME_TYPES: readonly string[] = MEDIA_ALLOWED_MIME_TYPES.filter((type) =>
  type.startsWith('image/'),
);

/** The empty filter value: every type. */
export const MEDIA_MIME_ALL = '';

/**
 * Type-family filters, then PDF; then one value per file format (`MEDIA_MIME_FILTER_VALUES`): the
 * allowlisted types an extension names, so a type no extension names (`audio/mp4`) is not offered
 * and the API lists its files under the type that is.
 */
const MEDIA_MIME_FAMILY_FILTERS = ['image/*', 'video/*', 'audio/*', 'application/pdf'] as const;

/** Values of the type filter in display order; labels live in the media copy. */
export const MEDIA_MIME_FILTER_VALUES: readonly string[] = [
  MEDIA_MIME_ALL,
  ...MEDIA_MIME_FAMILY_FILTERS,
  ...MEDIA_ALLOWED_MIME_TYPES.filter(
    (type) =>
      !(MEDIA_MIME_FAMILY_FILTERS as readonly string[]).includes(type) &&
      Object.values(MEDIA_TYPE_BY_EXTENSION).includes(type),
  ),
];

const PDF_MIME_TYPE = 'application/pdf';

/** Kind of a filter value or file type: the family of its prefix, or `pdf`. */
function kindOfMimeType(mimeType: string): MediaKind | undefined {
  if (mimeType === PDF_MIME_TYPE) return 'pdf';
  return MEDIA_KINDS.find((kind) => mimeType.startsWith(`${kind}/`));
}

/** Kinds a field allows: unknown values are dropped; none left means every kind. */
export function allowedKindsOf(values: readonly string[]): readonly MediaKind[] {
  const known = MEDIA_KINDS.filter((kind) => values.includes(kind));
  return known.length === 0 ? MEDIA_KINDS : known;
}

/** The allowlisted MIME types of the given kinds; every kind gives the allowlist itself. */
export function mimeTypesOfKinds(kinds: readonly MediaKind[]): readonly string[] {
  if (MEDIA_KINDS.every((kind) => kinds.includes(kind))) return MEDIA_ALLOWED_MIME_TYPES;
  return MEDIA_ALLOWED_MIME_TYPES.filter((type) => {
    const kind = kindOfMimeType(type);
    return kind !== undefined && kinds.includes(kind);
  });
}

/** The type-filter values of the allowed kinds, "All" first. */
export function mimeFilterValuesOf(kinds: readonly MediaKind[]): readonly string[] {
  return MEDIA_MIME_FILTER_VALUES.filter((value) => {
    if (value === MEDIA_MIME_ALL) return true;
    const kind = kindOfMimeType(value);
    return kind !== undefined && kinds.includes(kind);
  });
}

const BYTES_PER_MEGABYTE = 1024 * 1024;

/** Largest upload per kind (SPEC §6); mirrors `mediaUpload.maxBytesByKind`. */
export const MEDIA_MAX_BYTES_BY_KIND: Readonly<Record<MediaKind, number>> = {
  image: 10 * BYTES_PER_MEGABYTE,
  pdf: 20 * BYTES_PER_MEGABYTE,
  video: 100 * BYTES_PER_MEGABYTE,
  audio: 50 * BYTES_PER_MEGABYTE,
};

/** Extensions added to `accept` so a picker lists files whose type the system does not know. */
const MEDIA_ACCEPT_EXTENSIONS = ['.mp3', '.m4a', '.wav', '.ogg'];

/** `accept` of the upload picker, derived from the allowlist. */
export const MEDIA_ACCEPT = [...MEDIA_ALLOWED_MIME_TYPES, ...MEDIA_ACCEPT_EXTENSIONS].join(',');

/** Files sent at the same time by one upload. */
export const MAX_PARALLEL_UPLOADS = 2;

/** Files one upload batch may hold (the API allows 60 uploads per hour per user). */
export const MAX_FILES_PER_BATCH = 20;

/**
 * Longest wait for an upload or a file replace (sending plus server
 * processing). Kept below the proxy's 5 min so the client reports the timeout.
 */
export const MEDIA_UPLOAD_TIMEOUT_MS = 4 * 60 * 1000;

/** Permission subject of the library. */
export const MEDIA_SUBJECT = 'media';
