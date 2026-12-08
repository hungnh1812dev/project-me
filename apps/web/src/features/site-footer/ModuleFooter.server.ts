import 'server-only';

import { cache } from 'react';

import { executeGraphql, requireRootField } from '@/apis/server/graphql/Graphql.server';
import { WebApiError } from '@/apis/WebApi.errors';

import { MODULE_FOOTER_QUERY, type ModuleFooterText } from './ModuleFooter.graphql';

/**
 * The site footer text; one read per render. Returns `null` when the read failed or the type is
 * unpublished: no text block and no quick links.
 */
export const loadModuleFooter = cache(async (): Promise<ModuleFooterText | null> => {
  try {
    const { footerText } = await executeGraphql<{ footerText: ModuleFooterText }>(
      MODULE_FOOTER_QUERY,
      { mock: 'module-footer', resolveData: requireRootField('footerText') },
    );
    return footerText;
  } catch (error) {
    if (error instanceof WebApiError) return null;
    throw error;
  }
});
