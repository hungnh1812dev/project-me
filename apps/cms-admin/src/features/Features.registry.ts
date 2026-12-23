import type { ApiService } from '@lib/ApiService.setup';

import { accessFeature } from './access/api/AccessApi.context';
import { auditLogsFeature } from './audit-logs/AuditLogsApi.context';
import { authFeature } from './auth/Auth.feature';
import { backupsFeature } from './backups/BackupsApi.context';
import { contentTypesFeature } from './content-types/ContentTypesApi.context';
import { contentFeature } from './content/api/ContentApi.context';
import { mediaFeature } from './media/api/MediaApi.context';
import { reviewerFeature } from './reviewer/ReviewerApi.context';
import { securityFeature } from './security/SecurityApi.context';
import { statusFeature } from './status/HealthApi.context';

/** What a feature contributes to the app; its pages and nav links are in `views/Views.registry.ts`. */
export interface Feature {
  apiServices?: readonly ApiService[];
}

/**
 * Every feature folder, keyed by folder name. Adding a feature is one line
 * here.
 */
export const FEATURES: Readonly<Record<string, Feature>> = {
  auth: authFeature,
  status: statusFeature,
  access: accessFeature,
  media: mediaFeature,
  reviewer: reviewerFeature,
  backups: backupsFeature,
  'audit-logs': auditLogsFeature,
  content: contentFeature,
  'content-types': contentTypesFeature,
  security: securityFeature,
};

export const FEATURE_LIST: readonly Feature[] = Object.values(FEATURES);
