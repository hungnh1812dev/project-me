import { defineApiService } from '@lib/ApiService.setup';

import type { Feature } from '../Features.registry';
import { createAccessApi } from './api/Access.api';
import { AccessApiProvider } from './api/AccessApi.context';

export const accessFeature: Feature = {
  apiServices: [defineApiService(createAccessApi, AccessApiProvider)],
};
