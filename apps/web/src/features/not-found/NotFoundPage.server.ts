import 'server-only';

import { cache } from 'react';

import { executeGraphql, requireRootField } from '@/apis/server/graphql/Graphql.server';
import { WebApiError } from '@/apis/WebApi.errors';
import { sanitizeRichtextOrNull } from '@/libs/SafeRichtext.server';

import { NOT_FOUND_PAGE_QUERY, type NotFoundPage, type NotFoundText } from './NotFoundPage.graphql';

/** The not-found page text, `description` sanitized; one request per render. `null` when it could not load or the description is empty after sanitizing (the page then shows the last-resort text). */
export const loadNotFoundText = cache(async (): Promise<NotFoundText | null> => {
  try {
    const { notFoundText } = await executeGraphql<NotFoundPage>(NOT_FOUND_PAGE_QUERY, {
      mock: 'not-found-page',
      resolveData: requireRootField('notFoundText'),
    });
    const description = sanitizeRichtextOrNull(notFoundText.description);
    return description === null ? null : { ...notFoundText, description };
  } catch (error) {
    if (error instanceof WebApiError) return null;
    throw error;
  }
});
