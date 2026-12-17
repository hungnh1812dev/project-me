import { createApiContext } from '@apis/client/ApiContext.setup';

import type { AuditLogsApi } from './AuditLogs.api';

export const [AuditLogsApiProvider, useAuditLogsApi] = createApiContext<AuditLogsApi>('AuditLogs');
