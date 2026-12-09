import 'server-only';

import { cache } from 'react';

import { executeGraphql, requireRootField } from '@/apis/server/graphql/Graphql.server';
import { WebApiError } from '@/apis/WebApi.errors';
import { sanitizeRichtextOrNull } from '@/libs/SafeRichtext.server';

import { FOOTER_QUERY, type Footer } from './Footer.graphql';

/**
 * The site footer text, `description` sanitized; one read per render. Returns `null` when the read failed or the type is
 * unpublished: no text block and no quick links.
 */
export const loadFooter = cache(async (): Promise<Footer | null> => {
  try {
    const { footerText } = await executeGraphql<{ footerText: Footer }>(FOOTER_QUERY, {
      mock: 'footer',
      resolveData: requireRootField('footerText'),
    });
    return { ...footerText, description: sanitizeRichtextOrNull(footerText.description) };
  } catch (error) {
    if (error instanceof WebApiError) return null;
    throw error;
  }
});
