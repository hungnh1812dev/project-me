import 'server-only';

import createDOMPurify from 'dompurify';
import { JSDOM } from 'jsdom';

import { allowedImageOrigins } from '@/configs/Server.env';
import { sanitizeRichtextWith, withRichtextRules } from '@/utils/SafeRichtext.rules';

// Kept out of SafeRichtext.rules.ts so that jsdom never reaches a client chunk.
let serverPurifier: ReturnType<typeof createDOMPurify> | undefined;

/** Server-side sanitizer: DOMPurify over a jsdom window. */
export function sanitizeRichtextOnServer(html: string): string {
  serverPurifier ??= withRichtextRules(
    createDOMPurify(new JSDOM('').window),
    allowedImageOrigins(),
  );
  return sanitizeRichtextWith(serverPurifier, html);
}

/** The sanitized richtext, or `null` when nothing is left of it (an empty value counts as no text). */
export function sanitizeRichtextOrNull(html: string | null | undefined): string | null {
  if (typeof html !== 'string') return null;
  const sanitized = sanitizeRichtextOnServer(html).trim();
  return sanitized === '' ? null : sanitized;
}
