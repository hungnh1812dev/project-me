import { createApiContext } from '@lib/ApiContext.setup';
import { defineApiService } from '@lib/ApiService.setup';

import type { Feature } from '../Features.registry';
import { createSecurityApi, type SecurityApi } from './Security.api';

export const [SecurityApiProvider, useSecurityApi] = createApiContext<SecurityApi>('Security');

export const securityFeature: Feature = {
  apiServices: [defineApiService(createSecurityApi, SecurityApiProvider)],
};
