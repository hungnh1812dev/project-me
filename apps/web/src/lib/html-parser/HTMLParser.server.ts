import 'server-only';

import { allowedImageOrigins } from '@/config/env/Server.env';

import { sanitizeHtml } from './HTMLParser.rules';

/** True when anything is left of `content` after sanitizing (loaders drop a part of the page without text). */
export function hasHtmlText(content: string | null | undefined): boolean {
  if (typeof content !== 'string') return false;
  return sanitizeHtml(content, allowedImageOrigins()).trim() !== '';
}
