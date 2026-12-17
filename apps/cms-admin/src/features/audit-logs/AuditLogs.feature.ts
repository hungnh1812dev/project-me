import { defineApiService } from '@apis/client/ApiService.setup';

import type { Feature } from '../Features.registry';
import { createAuditLogsApi } from './AuditLogs.api';
import { AuditLogsApiProvider } from './AuditLogsApi.context';

export const auditLogsFeature: Feature = {
  apiServices: [defineApiService(createAuditLogsApi, AuditLogsApiProvider)],
};
