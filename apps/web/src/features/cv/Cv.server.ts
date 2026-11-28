import 'server-only';

import { cache } from 'react';
import type { Metadata } from 'next';

import { executeGraphql, requireRootField } from '@/apis/server/graphql/Graphql.server';
import { sanitizeRichtextOnServer } from '@/libs/SafeRichtext.server';

import { CV_COMMON_TEXT_QUERY, sanitizedOrNull, type CvCommonText } from './Cv.graphql';

/** The meta tag of every `/cv` response, the not-found one included (public-site PS-5). */
export const CV_ROBOTS_METADATA: Metadata = {
  robots: { index: false, follow: false, noarchive: true, nosnippet: true },
};

const CV_DOCUMENT_ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The one UUID check of the page and the BFF: the id, or `null` when `value` is not a UUID. */
export function parseCvDocumentId(value: unknown): string | null {
  return typeof value === 'string' && CV_DOCUMENT_ID_PATTERN.test(value) ? value : null;
}

/**
 * The labels of every CV page, `noCvText` sanitized; `text` is `null` when the read failed
 * (`executeGraphql` logged it), so one failure never fails the page (public-site PS-2). One read
 * per render.
 */
export const loadCvPageText = cache(async (): Promise<{ text: CvCommonText | null }> => {
  try {
    const { cvCommonText } = await executeGraphql<{ cvCommonText: CvCommonText }>(
      CV_COMMON_TEXT_QUERY,
      { mock: 'cv-common-text', resolveData: requireRootField('cvCommonText') },
    );
    return {
      text: {
        ...cvCommonText,
        noCvText: sanitizedOrNull(cvCommonText.noCvText, sanitizeRichtextOnServer),
      },
    };
  } catch {
    return { text: null };
  }
});
