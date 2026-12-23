import { createApiContext } from '@lib/ApiContext.setup';
import { defineApiService } from '@lib/ApiService.setup';

import type { Feature } from '../Features.registry';
import { createHealthApi, type HealthApi } from './Health.api';

export const [HealthApiProvider, useHealthApi] = createApiContext<HealthApi>('Health');

export const statusFeature: Feature = {
  apiServices: [defineApiService(createHealthApi, HealthApiProvider)],
};
