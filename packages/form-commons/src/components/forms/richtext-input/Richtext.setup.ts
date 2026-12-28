import Image, { type ImageOptions } from '@tiptap/extension-image';
import Link from '@tiptap/extension-link';
import TextAlign from '@tiptap/extension-text-align';
import { TextStyle as BaseTextStyle, Color } from '@tiptap/extension-text-style';
import type { Extensions } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';

import {
  RICHTEXT_LINK_NEW_TAB_REL,
  RICHTEXT_LINK_NEW_TAB_TARGET,
  RICHTEXT_LINK_PROTOCOLS,
  RICHTEXT_TEXT_COLORS,
} from '@/constants/Richtext.constants';

import { checkExternalImageAddress } from './RichtextAddress.rules';
import { GalleryDocument, RichtextGallery, type RichtextGalleryHost } from './RichtextGallery';

/** What an empty Tiptap document serializes to. */
const EMPTY_DOC_HTML = '<p></p>';

const PALETTE_HEXES: readonly string[] = RICHTEXT_TEXT_COLORS.flatMap((color) =>
  color.hex ? [color.hex] : [],
);
const RGB_COLOR = /^rgb\(\s*(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})\s*\)$/i;

/** The palette hex a CSS colour stands for (`#rrggbb` or `rgb(...)`), or null for any other colour. */
export function paletteHexOf(cssColor: string | null | undefined): string | null {
  const value = cssColor?.trim().toLowerCase();
  if (!value) return null;
  const rgb = RGB_COLOR.exec(value);
  const hex = rgb
    ? `#${rgb
        .slice(1, 4)
        .map((channel) => Number(channel).toString(16).padStart(2, '0'))
        .join('')}`
    : value;
  return PALETTE_HEXES.includes(hex) ? hex : null;
}

/**
 * ProseMirror assigns a `style` attribute through the CSSOM, which turns `#rrggbb` into
 * `rgb(...)`; the server reads only the hex form, so the span is built with `setAttribute`.
 */
const TextStyle = BaseTextStyle.extend({
  renderHTML({ HTMLAttributes }) {
    const span = document.createElement('span');
    Object.entries(HTMLAttributes as Record<string, string>).forEach(([name, value]) =>
      span.setAttribute(name, value),
    );
    return { dom: span, contentDOM: span };
  },
});

/** Text colour limited to the palette; written as `color: #rrggbb`, read back as the same hex. */
const PaletteTextColor = Color.extend({
  addGlobalAttributes() {
    return [
      {
        types: this.options.types,
        attributes: {
          color: {
            default: null,
            parseHTML: (element: HTMLElement) => paletteHexOf(element.style.color),
            renderHTML: (attributes: { color?: string | null }) => {
              const hex = paletteHexOf(attributes.color);
              return hex ? { style: `color: ${hex}` } : {};
            },
          },
        },
      },
    ];
  },
});

/**
 * A link keeps `target` only as `_blank` (read from stored or pasted HTML, written with
 * `rel="noopener noreferrer"`); any other `target` and any `rel` are dropped (RT-2).
 */
const NewTabLink = Link.extend({
  addAttributes() {
    return {
      ...this.parent?.(),
      target: {
        default: null,
        parseHTML: (element: HTMLElement) =>
          element.getAttribute('target') === RICHTEXT_LINK_NEW_TAB_TARGET
            ? RICHTEXT_LINK_NEW_TAB_TARGET
            : null,
        renderHTML: (attributes: { target?: string | null }) =>
          attributes.target === RICHTEXT_LINK_NEW_TAB_TARGET
            ? { target: RICHTEXT_LINK_NEW_TAB_TARGET, rel: RICHTEXT_LINK_NEW_TAB_REL }
            : {},
      },
      rel: {
        default: null,
        parseHTML: () => null,
        renderHTML: () => ({}),
      },
    };
  },
});

/**
 * A library image carries its media id; an external one has none and is kept, on paste or load,
 * only when its address passes `checkExternalImageAddress` (RT-4), stored in the form that rule returns. Embedded `data:` images are dropped.
 */
const MediaImage = Image.extend<ImageOptions & { placeholderSrc: string | null }>({
  addOptions() {
    return {
      inline: false,
      allowBase64: false,
      HTMLAttributes: {},
      resize: false,
      placeholderSrc: null,
      ...this.parent?.(),
    };
  },
  parseHTML() {
    const { placeholderSrc } = this.options;
    return [
      {
        tag: 'img[src]',
        getAttrs: (element: HTMLElement) => {
          const src = element.getAttribute('src') ?? '';
          if (/^data:/i.test(src.trim())) return false;
          if (element.hasAttribute('data-media-id')) return {};
          if (placeholderSrc !== null && src === placeholderSrc) return {};
          return checkExternalImageAddress(src).ok ? {} : false;
        },
      },
    ];
  },
  addAttributes() {
    return {
      ...this.parent?.(),
      src: {
        default: null,
        parseHTML: (element: HTMLElement) => {
          const src = element.getAttribute('src') ?? '';
          if (element.hasAttribute('data-media-id') || src === this.options.placeholderSrc)
            return src;
          const check = checkExternalImageAddress(src);
          return check.ok ? check.address : src;
        },
      },
      mediaId: {
        default: null,
        parseHTML: (element: HTMLElement) => element.getAttribute('data-media-id'),
        renderHTML: (attributes: { mediaId?: string | null }) =>
          attributes.mediaId ? { 'data-media-id': attributes.mediaId } : {},
      },
    };
  },
});

/** Toolbar tools; a host passes a subset to `RichtextInput` to narrow the toolbar and the accepted content. */
export const RICHTEXT_TOOLS = [
  'undo',
  'redo',
  'blockType',
  'bold',
  'italic',
  'underline',
  'strike',
  'code',
  'color',
  'alignment',
  'bulletList',
  'orderedList',
  'blockquote',
  'codeBlock',
  'horizontalRule',
  'link',
  'image',
  'gallery',
] as const;

export type RichtextTool = (typeof RICHTEXT_TOOLS)[number];

/**
 * Extensions kept to what cms-api `sanitizeRichtext` allows: paragraphs,
 * line breaks, rules, bold/italic/underline/strike, code, quotes, headings,
 * lists, links, palette text colour, library images, galleries of them, and `text-align` on paragraphs and headings. Add a tag here only after adding it to the server list.
 *
 * With `tools`, only the extensions of those tools load, so pasted content of the other
 * tools (a link, an image, a heading) is dropped by the schema; unset loads them all.
 */
export function buildRichtextExtensions(
  tools?: readonly RichtextTool[],
  getGalleryHost: () => RichtextGalleryHost = () => ({}),
  placeholderImageSrc: string | null = null,
): Extensions {
  const has = (tool: RichtextTool) => !tools || tools.includes(tool);
  return [
    StarterKit.configure({
      ...(has('gallery') ? { document: false as const } : {}),
      link: false,
      codeBlock: has('codeBlock') ? { HTMLAttributes: { class: null } } : false,
      heading: has('blockType') ? {} : false,
      bold: has('bold') ? {} : false,
      italic: has('italic') ? {} : false,
      underline: has('underline') ? {} : false,
      strike: has('strike') ? {} : false,
      code: has('code') ? {} : false,
      blockquote: has('blockquote') ? {} : false,
      horizontalRule: has('horizontalRule') ? {} : false,
      bulletList: has('bulletList') ? {} : false,
      orderedList: has('orderedList') ? {} : false,
      listItem: has('bulletList') || has('orderedList') ? {} : false,
      listKeymap: has('bulletList') || has('orderedList') ? {} : false,
      undoRedo: has('undo') || has('redo') ? {} : false,
    }),
    ...(has('link')
      ? [
          NewTabLink.configure({
            openOnClick: false,
            autolink: false,
            protocols: RICHTEXT_LINK_PROTOCOLS,
            HTMLAttributes: { class: null, target: null, rel: null },
          }),
        ]
      : []),
    TextAlign.configure({ types: ['paragraph', 'heading'] }),
    TextStyle,
    ...(has('color') ? [PaletteTextColor] : []),
    ...(has('image')
      ? [MediaImage.configure({ inline: true, placeholderSrc: placeholderImageSrc })]
      : []),
    ...(has('gallery')
      ? [GalleryDocument, RichtextGallery.configure({ getHost: getGalleryHost })]
      : []),
  ];
}

export const richtextExtensions = buildRichtextExtensions();

/** Empty editor content is stored as '' (no value), not '<p></p>'. */
export function normalizeRichtextHtml(html: string): string {
  return html === EMPTY_DOC_HTML ? '' : html;
}

/**
 * Without the empty paragraph Tiptap adds by itself after a last block that is no paragraph (a
 * list, a quote); one after a paragraph is the user's own and stays. For comparing only.
 */
export function withoutAddedBlank(html: string): string {
  if (!html.endsWith(EMPTY_DOC_HTML)) return html;
  const before = html.slice(0, -EMPTY_DOC_HTML.length);
  return before === '' || before.endsWith('</p>') ? html : before;
}
