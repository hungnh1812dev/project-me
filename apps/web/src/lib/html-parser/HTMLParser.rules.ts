import DOMPurify, { type Config } from 'isomorphic-dompurify';

import {
  RICHTEXT_GALLERY_MAX_IMAGES,
  RICHTEXT_IMAGE_ALT_MAX_LENGTH,
  RICHTEXT_TEXT_ALIGNMENTS,
  RICHTEXT_TEXT_COLOR_HEXES,
  RICHTEXT_URL_MAX_LENGTH,
} from '@/config/security/Security.constants';

/**
 * HTML allowlist for rendering (SPEC D13, render part; D34 one owner). It mirrors the
 * storage-side config in apps/cms-api/src/modules/content-engine/domain/
 * field-types/RichtextSanitizer.rules.ts: same tags, link attributes,
 * URL schemes, palette colour on span, alignment on p/h1-h6 and img rules
 * (D13). Change both together.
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
// Allowed per element, by isTagKept, not for the whole document.
const CONDITIONAL_TAGS = ['SPAN', 'IMG', 'DIV'];
const GALLERY_ATTRIBUTE = 'data-gallery';
const ALIGNABLE_TAGS = ['P', 'H1', 'H2', 'H3', 'H4', 'H5', 'H6'];
const ATTRIBUTES_BY_TAG: Record<string, readonly string[]> = {
  A: ['href', 'title', 'target', 'rel'],
  SPAN: ['style'],
  IMG: ['src', 'alt', 'data-media-id'],
  DIV: [GALLERY_ATTRIBUTE],
  ...Object.fromEntries(ALIGNABLE_TAGS.map((tag) => [tag, ['style']])),
};
const ALLOWED_ATTRIBUTES = [...new Set(Object.values(ATTRIBUTES_BY_TAG).flat())];
const ALLOWED_URL_SCHEMES = ['http', 'https', 'mailto', 'tel'];

// DOMPurify's own default shape (scheme list, or a relative URL), narrowed to
// the cms-api schemes.
const ALLOWED_URL_PATTERN = new RegExp(
  `^(?:(?:${ALLOWED_URL_SCHEMES.join('|')}):|[^a-z]|[a-z+.\\-]+(?:[^a-z+.\\-:]|$))`,
  'i',
);

// Browsers drop tabs and newlines and read a backslash as a slash, so these all
// mean "another host"; sanitize-html normalizes the same way.
const LAST_IGNORED_CHAR_CODE = 0x20;
const PROTOCOL_RELATIVE_URL = /^[/\\]{2}/;
const NEW_TAB_TARGET = '_blank';
const NEW_TAB_LINK_REL = 'noopener noreferrer';

// Longest `style` value read; longer ones are dropped, which also bounds regex work.
const MAX_STYLE_LENGTH = 64;
const PALETTE_HEXES: ReadonlySet<string> = new Set(RICHTEXT_TEXT_COLOR_HEXES);
const COLOR_STYLE = /^\s*color\s*:\s*(#[0-9a-f]{6})\s*(?:;\s*)?$/i;
const ALIGN_STYLE = new RegExp(
  `^\\s*text-align\\s*:\\s*(${RICHTEXT_TEXT_ALIGNMENTS.join('|')})\\s*(?:;\\s*)?$`,
  'i',
);
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const CONFIG: Config = {
  ALLOWED_TAGS,
  ALLOWED_ATTR: ALLOWED_ATTRIBUTES,
  ALLOWED_URI_REGEXP: ALLOWED_URL_PATTERN,
  // DOMPurify already discards script, style and noscript content.
  ADD_FORBID_CONTENTS: ['textarea', 'option'],
  ALLOW_DATA_ATTR: false,
  ALLOW_ARIA_ATTR: false,
};

// DOMPurify hooks are global to the instance, so the origins of the call in progress sit here
// (sanitize is synchronous, so no call can see another call's origins).
let activeImageOrigins: readonly string[] = [];
let isConfigured = false;

function withoutIgnoredChars(value: string | undefined): string | undefined {
  return value
    ?.split('')
    .filter((char) => char.charCodeAt(0) > LAST_IGNORED_CHAR_CODE)
    .join('');
}

function paletteColorOf(style: string | null): string | undefined {
  if (!style || style.length > MAX_STYLE_LENGTH) return undefined;
  const hex = COLOR_STYLE.exec(style)?.[1]?.toLowerCase();
  return hex && PALETTE_HEXES.has(hex) ? hex : undefined;
}

function alignmentOf(style: string | null): string | undefined {
  if (!style || style.length > MAX_STYLE_LENGTH) return undefined;
  return ALIGN_STYLE.exec(style)?.[1]?.toLowerCase();
}

/** RT-4: an external image is an absolute `https:` URL with a host, no credentials, within the URL cap; the raw src must start with the parsed origin so a browser reads it the same way. Mirrors cms-api. */
function isAllowedExternalImageSrc(src: string): boolean {
  if (src.length > RICHTEXT_URL_MAX_LENGTH) return false;
  try {
    const url = new URL(src);
    return (
      url.protocol === 'https:' &&
      !!url.hostname &&
      !url.username &&
      !url.password &&
      src.startsWith(`${url.origin}/`)
    );
  } catch {
    return false;
  }
}

/** An img with a `data-media-id` follows the library rule (one exact image origin, scheme and port included, no credentials, within the URL cap); one without follows the external rule (RT-4). */
function isAllowedImage(element: Element, imageOrigins: readonly string[]): boolean {
  const mediaId = element.getAttribute('data-media-id');
  if (mediaId === null) {
    return isAllowedExternalImageSrc((element.getAttribute('src') ?? '').trim());
  }
  if (!mediaId || !UUID.test(mediaId)) return false;
  try {
    const src = (element.getAttribute('src') ?? '').trim();
    if (src.length > RICHTEXT_URL_MAX_LENGTH) return false;
    const url = new URL(src);
    // The prefix check rejects `https:host/x` and `https:/host/x`, which parse as
    // absolute here but resolve against the page in a browser.
    return (
      !url.username &&
      !url.password &&
      imageOrigins.some((origin) => url.origin === origin && src.startsWith(`${origin}/`))
    );
  } catch {
    return false;
  }
}

/** A span without a palette colour, a div without `data-gallery` and an img without a valid source are removed (a span or div keeps its content). */
function isTagKept(element: Element, imageOrigins: readonly string[]): boolean {
  switch (element.nodeName) {
    case 'SPAN':
      return paletteColorOf(element.getAttribute('style')) !== undefined;
    case 'IMG':
      return isAllowedImage(element, imageOrigins);
    case 'DIV':
      return element.hasAttribute(GALLERY_ATTRIBUTE);
    default:
      return true;
  }
}

function keepOnlyAllowedAttributes(node: Element): void {
  const allowed = ATTRIBUTES_BY_TAG[node.nodeName] ?? [];
  for (const { name } of Array.from(node.attributes)) {
    if (!allowed.includes(name)) node.removeAttribute(name);
  }
}

function normalizeStyle(node: Element): void {
  const style = node.getAttribute('style');
  const color = node.nodeName === 'SPAN' ? paletteColorOf(style) : undefined;
  const align = ALIGNABLE_TAGS.includes(node.nodeName) ? alignmentOf(style) : undefined;
  if (color) node.setAttribute('style', `color: ${color}`);
  else if (align) node.setAttribute('style', `text-align: ${align}`);
  else node.removeAttribute('style');
}

function normalizeImage(node: Element): void {
  const src = (node.getAttribute('src') ?? '').trim();
  const alt = node.getAttribute('alt');
  const mediaId = node.getAttribute('data-media-id')?.toLowerCase();
  for (const { name } of Array.from(node.attributes)) node.removeAttribute(name);
  node.setAttribute('src', src);
  if (alt !== null) {
    const keptAlt =
      mediaId === undefined
        ? Array.from(alt).slice(0, RICHTEXT_IMAGE_ALT_MAX_LENGTH).join('')
        : alt;
    node.setAttribute('alt', keptAlt);
  }
  if (mediaId !== undefined) node.setAttribute('data-media-id', mediaId);
}

/** RT-2: `target` survives only as `_blank`, always with `rel="noopener noreferrer"`; any other `target` goes with its `rel`. Mirrors cms-api. */
function applyNewTabRule(node: Element): void {
  const target = node.getAttribute('target');
  if (target === null) return;
  node.removeAttribute('rel');
  if (target.trim().toLowerCase() === NEW_TAB_TARGET) {
    node.setAttribute('target', NEW_TAB_TARGET);
    node.setAttribute('rel', NEW_TAB_LINK_REL);
  } else {
    node.removeAttribute('target');
  }
}

function applyLinkRules(node: Element): void {
  const href = withoutIgnoredChars(node.getAttribute('href') ?? undefined);
  const rawHref = node.getAttribute('href');
  if (
    (href !== undefined && PROTOCOL_RELATIVE_URL.test(href)) ||
    (rawHref !== null && rawHref.length > RICHTEXT_URL_MAX_LENGTH)
  ) {
    node.removeAttribute('href');
  }
  applyNewTabRule(node);
}

function isLibraryImage(node: Element): boolean {
  return node.nodeName === 'IMG' && node.hasAttribute('data-media-id');
}

/** RT-6: each outermost gallery is rebuilt from its direct library `img` children only (no text, other tag or nested gallery), keeps the first RICHTEXT_GALLERY_MAX_IMAGES and is dropped when empty. Mirrors cms-api. */
function rebuildGalleries(root: DocumentFragment): void {
  const galleries = Array.from(root.querySelectorAll(`div[${GALLERY_ATTRIBUTE}]`));
  for (const gallery of galleries) {
    if (!root.contains(gallery)) continue;
    const images = Array.from(gallery.children)
      .filter(isLibraryImage)
      .slice(0, RICHTEXT_GALLERY_MAX_IMAGES);
    if (images.length === 0) {
      gallery.remove();
      continue;
    }
    gallery.setAttribute(GALLERY_ATTRIBUTE, '');
    gallery.replaceChildren(...images);
  }
}

function configurePurifier(): void {
  if (isConfigured) return;
  isConfigured = true;
  DOMPurify.addHook('uponSanitizeElement', (node, data) => {
    if (node.nodeType !== 1 || !CONDITIONAL_TAGS.includes(node.nodeName)) return;
    data.allowedTags[data.tagName] = isTagKept(node as Element, activeImageOrigins);
  });
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    keepOnlyAllowedAttributes(node);
    if (node.nodeName === 'A') applyLinkRules(node);
    if (node.hasAttribute('style')) normalizeStyle(node);
    if (node.nodeName === 'IMG') normalizeImage(node);
  });
}

/** Sanitizes HTML with the D13 render allowlist; an image stays only on one of `imageOrigins`. Same result on the server and in the browser. */
export function sanitizeHtml(content: string, imageOrigins: readonly string[]): string {
  configurePurifier();
  activeImageOrigins = imageOrigins;
  try {
    const fragment = DOMPurify.sanitize(content, { ...CONFIG, RETURN_DOM_FRAGMENT: true });
    if (!fragment) return '';
    rebuildGalleries(fragment);
    const holder = fragment.ownerDocument.createElement('div');
    holder.appendChild(fragment);
    return holder.innerHTML;
  } finally {
    activeImageOrigins = [];
  }
}
