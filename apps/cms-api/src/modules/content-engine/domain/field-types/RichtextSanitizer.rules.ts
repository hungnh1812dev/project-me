import sanitizeHtml from 'sanitize-html';

import {
  RICHTEXT_ALLOWED_URL_SCHEMES,
  RICHTEXT_GALLERY_MAX_IMAGES,
  RICHTEXT_IMAGE_ALT_MAX_LENGTH,
  RICHTEXT_TEXT_ALIGNMENTS,
  RICHTEXT_TEXT_COLORS,
  RICHTEXT_URL_MAX_LENGTH,
} from '../ContentEngine.constants';

/**
 * Cleans richtext HTML before it is stored (SPEC D13, storage part).
 * Allowlist only: anything not listed (script, style, iframe, event handler
 * attributes, javascript:/data: URLs, ...) is dropped. The web sanitizes
 * again when rendering. Tags match what the Tiptap editor can produce.
 */
const ALLOWED_TAGS = [
  'p',
  'br',
  'hr',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'code',
  'pre',
  'blockquote',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'ul',
  'ol',
  'li',
  'a',
  'span',
  'img',
  'div',
];

/** Tags whose inner text is dropped together with the tag. */
const DISCARD_CONTENT_TAGS = ['script', 'style', 'textarea', 'option', 'noscript'];

/** A tag that is not allowed, so `discard` mode drops the tag and keeps its text. */
const UNWRAPPED_TAG = 'unwrapped';

const ALIGNABLE_TAGS = ['p', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6'];

const PALETTE_HEXES: ReadonlySet<string> = new Set(
  RICHTEXT_TEXT_COLORS.flatMap((color) => (color.hex ? [color.hex] : [])),
);
/** Longest `style` value read; longer ones are dropped, which also bounds regex work. */
const MAX_STYLE_LENGTH = 64;
const COLOR_STYLE = /^\s*color\s*:\s*(#[0-9a-f]{6})\s*(?:;\s*)?$/i;
const ALIGN_STYLE = new RegExp(
  `^\\s*text-align\\s*:\\s*(${RICHTEXT_TEXT_ALIGNMENTS.join('|')})\\s*(?:;\\s*)?$`,
  'i',
);
const NEW_TAB_TARGET = '_blank';
const NEW_TAB_REL = 'noopener noreferrer';
const GALLERY_ATTRIBUTE = 'data-gallery';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface RichtextSanitizeContext {
  /** Origins (`https://host`, or `http://host:port` for the local provider) an `img` src must match exactly; none = no image is kept. */
  readonly imageOrigins?: readonly string[] | undefined;
}

function withoutStyle(attribs: sanitizeHtml.Attributes): sanitizeHtml.Attributes {
  const { style: _style, ...rest } = attribs;
  return rest;
}

/** RT-2: `target` survives only as `_blank`, always with `rel="noopener noreferrer"` (no window.opener leak); any other `target` goes with its `rel`. */
function withNewTabRule(attribs: sanitizeHtml.Attributes): sanitizeHtml.Attributes {
  if (attribs.href !== undefined && attribs.href.length > RICHTEXT_URL_MAX_LENGTH) {
    const { href: _href, ...withoutHref } = attribs;
    return withNewTabRule(withoutHref);
  }
  if (attribs.target === undefined) return attribs;
  const { target, rel: _rel, ...rest } = attribs;
  return target.trim().toLowerCase() === NEW_TAB_TARGET
    ? { ...rest, target: NEW_TAB_TARGET, rel: NEW_TAB_REL }
    : rest;
}

function paletteColorOf(style: string | undefined): string | undefined {
  const hex =
    style && style.length <= MAX_STYLE_LENGTH
      ? COLOR_STYLE.exec(style)?.[1]?.toLowerCase()
      : undefined;
  return hex && PALETTE_HEXES.has(hex) ? hex : undefined;
}

/** Schemes a configured image origin may have; the src must match the origin exactly, scheme included. */
const IMAGE_ORIGIN_PROTOCOLS: ReadonlySet<string> = new Set(['https:', 'http:']);

function isAllowedImageSrc(src: string | undefined, origins: ReadonlySet<string>): boolean {
  if (!src) return false;
  const trimmed = src.trim();
  if (trimmed.length > RICHTEXT_URL_MAX_LENGTH) return false;
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return false;
  }
  // The prefix check rejects `https:host/x` and `https:/host/x`: they parse as absolute here
  // but a browser resolves them against the page, and the raw src is what gets stored.
  return (
    !url.username &&
    !url.password &&
    origins.has(url.origin) &&
    trimmed.startsWith(`${url.origin}/`)
  );
}

/** RT-4: an external image is an absolute `https:` URL with a host, no credentials, within the URL cap; the raw src must start with the parsed origin so a browser reads it the same way. */
function isAllowedExternalImageSrc(src: string): boolean {
  if (src.length > RICHTEXT_URL_MAX_LENGTH) return false;
  let url: URL;
  try {
    url = new URL(src);
  } catch {
    return false;
  }
  return (
    url.protocol === 'https:' &&
    !!url.hostname &&
    !url.username &&
    !url.password &&
    src.startsWith(`${url.origin}/`)
  );
}

function externalImageAttributes(
  src: string,
  alt: string | undefined,
): sanitizeHtml.Attributes | null {
  if (!isAllowedExternalImageSrc(src)) return null;
  const kept: sanitizeHtml.Attributes = { src };
  if (alt !== undefined)
    kept.alt = Array.from(alt).slice(0, RICHTEXT_IMAGE_ALT_MAX_LENGTH).join('');
  return kept;
}

function toOriginSet(origins: readonly string[] = []): ReadonlySet<string> {
  const result = new Set<string>();
  for (const origin of origins) {
    try {
      const url = new URL(origin);
      if (IMAGE_ORIGIN_PROTOCOLS.has(url.protocol)) result.add(url.origin);
    } catch {
      // a malformed configured origin allows nothing
    }
  }
  return result;
}

function buildOptions(context: RichtextSanitizeContext): sanitizeHtml.IOptions {
  const origins = toOriginSet(context.imageOrigins);
  const transformTags: sanitizeHtml.IOptions['transformTags'] = {
    a: (tagName, attribs) => ({ tagName, attribs: withNewTabRule(attribs) }),
    span: (tagName, attribs) => {
      const hex = paletteColorOf(attribs.style);
      return hex
        ? { tagName, attribs: { style: `color: ${hex}` } }
        : { tagName: UNWRAPPED_TAG, attribs: {} };
    },
    // A plain div stays a bare `div` here: sanitize-html closes a div mapped to a disallowed tag with the wrong name,
    // so rebuildGalleries unwraps the plain divs.
    div: (tagName, attribs) => ({
      tagName,
      attribs: attribs[GALLERY_ATTRIBUTE] === undefined ? {} : { [GALLERY_ATTRIBUTE]: '' },
    }),
    img: (tagName, attribs) => {
      const src = attribs.src?.trim();
      const mediaId = attribs['data-media-id'];
      if (mediaId === undefined) {
        return { tagName, attribs: (src && externalImageAttributes(src, attribs.alt)) || {} };
      }
      if (!src || !isAllowedImageSrc(src, origins) || !mediaId || !UUID.test(mediaId)) {
        return { tagName, attribs: {} };
      }
      const kept: sanitizeHtml.Attributes = { src };
      if (attribs.alt !== undefined) kept.alt = attribs.alt;
      kept['data-media-id'] = mediaId.toLowerCase();
      return { tagName, attribs: kept };
    },
  };
  for (const tag of ALIGNABLE_TAGS) {
    transformTags[tag] = (tagName, attribs) => {
      const align =
        attribs.style && attribs.style.length <= MAX_STYLE_LENGTH
          ? ALIGN_STYLE.exec(attribs.style)?.[1]?.toLowerCase()
          : undefined;
      return {
        tagName,
        attribs: align ? { style: `text-align: ${align}` } : withoutStyle(attribs),
      };
    };
  }
  return {
    allowedTags: ALLOWED_TAGS,
    allowedAttributes: {
      a: ['href', 'title', 'target', 'rel'],
      span: ['style'],
      img: ['src', 'alt', 'data-media-id'],
      div: [GALLERY_ATTRIBUTE],
      ...Object.fromEntries(ALIGNABLE_TAGS.map((tag) => [tag, ['style']])),
    },
    allowedSchemes: [...RICHTEXT_ALLOWED_URL_SCHEMES],
    allowedSchemesAppliedToAttributes: ['href'],
    allowProtocolRelative: false,
    // transformTags already rewrote every style to its canonical form; the library's own rewrite would drop the space.
    parseStyleAttributes: false,
    disallowedTagsMode: 'discard',
    nonTextTags: DISCARD_CONTENT_TAGS,
    transformTags,
    // An img that failed the library or external image rule has no src left: drop it.
    exclusiveFilter: (frame) => frame.tag === 'img' && !frame.attribs.src,
  };
}

const ANY_TAG = /<(\/?)([a-z][a-z0-9]*)\b[^>]*>/gi;
const VOID_TAGS: ReadonlySet<string> = new Set(['img', 'br', 'hr']);
const LIBRARY_IMAGE = /\sdata-media-id="/;
const GALLERY_OPEN = `<div ${GALLERY_ATTRIBUTE}="">`;

/**
 * RT-6: the first pass keeps every `div[data-gallery]` wherever it stands; this pass rebuilds each
 * outermost gallery from its direct library `img` children only (no text, no other tag, no nested
 * gallery), keeps the first RICHTEXT_GALLERY_MAX_IMAGES and drops a gallery left empty.
 * A plain div (no `data-gallery`) is unwrapped here: its tags go; outside a gallery its content stays, inside one
 * its library `img` children count as direct children of the gallery (as in the web HTMLParser).
 * It reads the first pass's output, where every attribute value is quoted and `<`, `>` are escaped.
 */
function rebuildGalleries(html: string): string {
  const openTags: string[] = [];
  const plainDivDepths = new Set<number>();
  let plainDivsInGallery = 0;
  let galleryDepth = -1;
  let images: string[] = [];
  let output = '';
  let copiedUpTo = 0;
  for (const match of html.matchAll(ANY_TAG)) {
    const [tag, closing, name = ''] = match;
    const isInsideGallery = galleryDepth >= 0;
    if (closing) {
      const depth = openTags.length - 1;
      openTags.pop();
      if (plainDivDepths.delete(depth)) {
        if (isInsideGallery) {
          plainDivsInGallery -= 1;
        } else {
          output += html.slice(copiedUpTo, match.index);
          copiedUpTo = match.index + tag.length;
        }
      } else if (isInsideGallery && openTags.length === galleryDepth) {
        const kept = images.slice(0, RICHTEXT_GALLERY_MAX_IMAGES);
        output += kept.length > 0 ? `${GALLERY_OPEN}${kept.join('')}</div>` : '';
        copiedUpTo = match.index + tag.length;
        galleryDepth = -1;
      }
    } else if (!VOID_TAGS.has(name.toLowerCase())) {
      openTags.push(name);
      if (name === 'div' && !tag.includes(GALLERY_ATTRIBUTE)) {
        if (isInsideGallery) {
          plainDivsInGallery += 1;
        } else {
          output += html.slice(copiedUpTo, match.index);
          copiedUpTo = match.index + tag.length;
        }
        plainDivDepths.add(openTags.length - 1);
      } else if (!isInsideGallery && name === 'div') {
        output += html.slice(copiedUpTo, match.index);
        galleryDepth = openTags.length - 1;
        images = [];
      }
    } else if (
      name === 'img' &&
      isInsideGallery &&
      openTags.length - plainDivsInGallery === galleryDepth + 1 &&
      LIBRARY_IMAGE.test(tag)
    ) {
      images.push(tag);
    }
  }
  return output + html.slice(copiedUpTo);
}

export function sanitizeRichtext(html: string, context: RichtextSanitizeContext = {}): string {
  return rebuildGalleries(sanitizeHtml(html, buildOptions(context)));
}
