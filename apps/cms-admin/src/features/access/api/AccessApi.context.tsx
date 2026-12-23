import { createApiContext } from '@lib/ApiContext.setup';
import { defineApiService } from '@lib/ApiService.setup';

import type { Feature } from '../../Features.registry';
import { createAccessApi, type AccessApi } from './Access.api';

export const [AccessApiProvider, useAccessApi] = createApiContext<AccessApi>('Access');

export const accessFeature: Feature = {
  apiServices: [defineApiService(createAccessApi, AccessApiProvider)],
};
