/** Link schemes the editor accepts; same set as the server allowlist. */
export const RICHTEXT_LINK_PROTOCOLS = ['http', 'https', 'mailto', 'tel'];

/** Longest link address the editor and the server accept, in characters. */
export const RICHTEXT_URL_MAX_LENGTH = 2048;

/** Longest `alt` of an external image, in characters; the media alt cap (cms-api `ALT_MAX_LENGTH`). */
export const RICHTEXT_IMAGE_ALT_MAX_LENGTH = 500;

/** A link opened in a new tab is stored with this `target` and `rel` (RT-2). */
export const RICHTEXT_LINK_NEW_TAB_TARGET = '_blank';
export const RICHTEXT_LINK_NEW_TAB_REL = 'noopener noreferrer';

/** Text colour palette; same entries as the server's `richtextTextColors`. `default` has no hex and clears the colour. */
export const RICHTEXT_TEXT_COLORS = [
  { name: 'default', hex: null },
  { name: 'gray', hex: '#475569' },
  { name: 'red', hex: '#b91c1c' },
  { name: 'orange', hex: '#c2410c' },
  { name: 'amber', hex: '#b45309' },
  { name: 'green', hex: '#15803d' },
  { name: 'teal', hex: '#0f766e' },
  { name: 'blue', hex: '#1d4ed8' },
  { name: 'violet', hex: '#6d28d9' },
  { name: 'pink', hex: '#be185d' },
] as const;

/** A gallery holds 2 to 20 library images (RT-5); one image stays a plain image, extra images are dropped. */
export const RICHTEXT_GALLERY_MIN_IMAGES = 2;
export const RICHTEXT_GALLERY_MAX_IMAGES = 20;
