import type { ApiService } from '@apis/client/ApiService.setup';

import { accessFeature } from './access/Access.feature';
import { auditLogsFeature } from './audit-logs/AuditLogs.feature';
import { authFeature } from './auth/Auth.feature';
import { backupsFeature } from './backups/Backups.feature';
import { contentTypesFeature } from './content-types/ContentTypes.feature';
import { contentFeature } from './content/Content.feature';
import { mediaFeature } from './media/Media.feature';
import { reviewerFeature } from './reviewer/Reviewer.feature';
import { securityFeature } from './security/Security.feature';
import { statusFeature } from './status/Status.feature';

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
