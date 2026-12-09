import 'server-only';

import { cache } from 'react';

import { executeGraphql, requireRootField } from '@/apis/server/graphql/Graphql.server';
import { WebApiError } from '@/apis/WebApi.errors';
import { sanitizeRichtextOrNull } from '@/libs/SafeRichtext.server';

import {
  isCompleteConsentText,
  MODULE_CONSENT_QUERY,
  type ModuleConsentText,
} from './ModuleConsent.graphql';

/**
 * The consent banner text, `message` sanitized; one read per render. Returns `null` when the read failed or a
 * field is empty (the message after sanitizing): no text, no banner.
 */
export const loadModuleConsent = cache(async (): Promise<ModuleConsentText | null> => {
  try {
    const { consentText } = await executeGraphql<{ consentText: unknown }>(MODULE_CONSENT_QUERY, {
      mock: 'module-consent',
      resolveData: requireRootField('consentText'),
    });
    if (!isCompleteConsentText(consentText)) return null;
    const message = sanitizeRichtextOrNull(consentText.message);
    return message === null ? null : { ...consentText, message };
  } catch (error) {
    if (error instanceof WebApiError) return null;
    throw error;
  }
});
