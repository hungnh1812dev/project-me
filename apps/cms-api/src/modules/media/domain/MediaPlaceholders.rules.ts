import { API_PREFIX } from '../../../common/constants/Api.constants';
import {
  MEDIA_KINDS,
  MEDIA_PLACEHOLDER_EXTENSION,
  MEDIA_PLACEHOLDER_ROUTE,
  type MediaKind,
} from './Media.constants';
import {
  REVIEWER_EMBEDDED_MEDIA_KEYS,
  REVIEWER_MEDIA_VIEW_KEYS,
  type EmbeddedMedia,
  type MediaView,
  type ReviewerEmbeddedMedia,
  type ReviewerMediaView,
} from './Media.entity';
import { allowedMediaTypeOf, originalFileNameOf } from './MediaUpload.rules';
import { IMG_TAG, withSrc } from './RichtextImages.rules';

const SVG_OPEN =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 240" role="img" aria-label="Preview hidden">';
const SVG_BACKGROUND = '<rect width="320" height="240" fill="#e5e7eb"/>';
const GLYPH_FILL = '#9ca3af';

/** One glyph per kind, drawn in shapes only: no script, no text, no external reference. */
const GLYPHS = {
  image: `<path d="M90 170l45-60 35 45 25-30 35 45z" fill="${GLYPH_FILL}"/><circle cx="120" cy="85" r="14" fill="${GLYPH_FILL}"/>`,
  pdf: `<path d="M118 60h60l26 26v94H118z" fill="${GLYPH_FILL}"/><path d="M134 120h56M134 140h56M134 160h40" stroke="#e5e7eb" stroke-width="6"/>`,
  video: `<rect x="90" y="70" width="140" height="100" rx="10" fill="${GLYPH_FILL}"/><path d="M148 100l36 20-36 20z" fill="#e5e7eb"/>`,
  audio: `<path d="M100 100h30l40-30v100l-40-30h-30z" fill="${GLYPH_FILL}"/><path d="M190 95q22 25 0 50" stroke="${GLYPH_FILL}" stroke-width="8" fill="none"/>`,
} as const satisfies Record<MediaKind, string>;

const placeholderSvgOf = (kind: MediaKind): string =>
  `${SVG_OPEN}${SVG_BACKGROUND}${GLYPHS[kind]}</svg>`;

/** The placeholder image of one kind, the body of `GET /media-placeholders/<kind>.svg`. */
export const MEDIA_PLACEHOLDER_SVGS: Readonly<Record<MediaKind, string>> = Object.freeze(
  Object.fromEntries(MEDIA_KINDS.map((kind) => [kind, placeholderSvgOf(kind)])) as Record<
    MediaKind,
    string
  >,
);

/** What a reviewer receives for every media URL; the path is relative to the API host. */
export function mediaPlaceholderUrlOf(kind: MediaKind): string {
  return `/${API_PREFIX}/${MEDIA_PLACEHOLDER_ROUTE}/${kind}.${MEDIA_PLACEHOLDER_EXTENSION}`;
}

/** `image.svg` -> `image`; `undefined` for any other name (also the kind's own prototype keys). */
export function placeholderKindOfFileName(fileName: string): MediaKind | undefined {
  const suffix = `.${MEDIA_PLACEHOLDER_EXTENSION}`;
  if (!fileName.endsWith(suffix)) return undefined;
  const stem = fileName.slice(0, -suffix.length);
  return MEDIA_KINDS.find((kind) => kind === stem);
}

/** The placeholder URL for a file of this MIME type; an unknown type shows the image placeholder. */
export function placeholderUrlOfMimeType(mimeType: string): string {
  return mediaPlaceholderUrlOf(allowedMediaTypeOf(mimeType)?.kind ?? 'image');
}

const SRCSET_ATTRIBUTES = /\s(?:srcset|sizes)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]*)/gi;

/** Every `<img>` points at the image placeholder; `srcset` and `sizes` are dropped. */
export function withPlaceholderImages(html: string): string {
  const url = mediaPlaceholderUrlOf('image');
  return html.replace(IMG_TAG, (tag) => withSrc(tag.replace(SRCSET_ATTRIBUTES, ''), url));
}

/** A media file with its URLs swapped for placeholders; no other field changes. */
export function withPlaceholderUrls<
  T extends { mimeType: string; url: string; thumbnailUrl: string | null },
>(file: T): T {
  const url = placeholderUrlOfMimeType(file.mimeType);
  return { ...file, url, thumbnailUrl: file.thumbnailUrl === null ? null : url };
}

/** The reviewer view of a document-embedded file: placeholder URLs, original name, allowlisted fields only. */
export function reviewerEmbeddedMediaOf(file: EmbeddedMedia): ReviewerEmbeddedMedia {
  const shown = withPlaceholderUrls(file);
  return {
    ...pickKeys(shown, REVIEWER_EMBEDDED_MEDIA_KEYS),
    fileName: originalFileNameOf(file.fileName),
  };
}

function pickKeys<T extends object, K extends keyof T>(source: T, keys: readonly K[]): Pick<T, K> {
  return Object.fromEntries(keys.map((key) => [key, source[key]])) as Pick<T, K>;
}

/** The reviewer view of a library file: original name, MIME, size, dimensions and alt; no provider, hash, stored name or preset flag. */
export function reviewerMediaViewOf(view: MediaView): ReviewerMediaView {
  return {
    ...pickKeys(view, REVIEWER_MEDIA_VIEW_KEYS),
    fileName: originalFileNameOf(view.fileName),
  };
}
