import 'server-only';

import { cache } from 'react';

import { executeGraphql, requireRootField } from '@/apis/server/graphql/Graphql.server';
import { WebApiError } from '@/apis/WebApi.errors';
import type { PageMetadataRead } from '@/features/page-metadata/PageMetadata.graphql';

import {
  MODULE_STATUS_QUERY,
  type ModuleStatus,
  type ModuleStatusText,
} from './ModuleStatus.graphql';

const readModuleStatusText = cache(async (): Promise<ModuleStatusText | null> => {
  try {
    const { statusText } = await executeGraphql<ModuleStatus>(MODULE_STATUS_QUERY, {
      mock: 'module-status',
      resolveData: requireRootField('statusText'),
    });
    return statusText;
  } catch (error) {
    if (error instanceof WebApiError) return null;
    throw error;
  }
});

/**
 * The module status text; one request per render. `null` when the text could
 * not load, so the page still shows the status card (it needs no CV data).
 */
export async function loadModuleStatusText(): Promise<ModuleStatusText | null> {
  return readModuleStatusText();
}

/** The status page's stored `metadata` and `hideSearchEngine` (WEB-16), from the same one read; `undefined` when the read failed. */
export async function loadModuleStatusMetadata(): Promise<PageMetadataRead | undefined> {
  const text = await readModuleStatusText();
  return text === null
    ? undefined
    : { metadata: text.metadata, hideSearchEngine: text.hideSearchEngine ?? null };
}
