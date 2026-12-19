import { createApiContext } from '@lib/ApiContext.setup';

import type { AuditLogsApi } from './AuditLogs.api';

export const [AuditLogsApiProvider, useAuditLogsApi] = createApiContext<AuditLogsApi>('AuditLogs');
