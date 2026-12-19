import { defineApiService } from '@lib/ApiService.setup';

import type { Feature } from '../Features.registry';
import { createContentApi } from './api/Content.api';
import { ContentApiProvider } from './api/ContentApi.context';

export const contentFeature: Feature = {
  apiServices: [defineApiService(createContentApi, ContentApiProvider)],
};
