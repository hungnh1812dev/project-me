import { createApiContext } from '@lib/ApiContext.setup';
import { defineApiService } from '@lib/ApiService.setup';

import type { Feature } from '../Features.registry';
import { createAuditLogsApi, type AuditLogsApi } from './AuditLogs.api';

export const [AuditLogsApiProvider, useAuditLogsApi] = createApiContext<AuditLogsApi>('AuditLogs');

export const auditLogsFeature: Feature = {
  apiServices: [defineApiService(createAuditLogsApi, AuditLogsApiProvider)],
};
