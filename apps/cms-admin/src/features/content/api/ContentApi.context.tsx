import { createApiContext } from '@lib/ApiContext.setup';
import { defineApiService } from '@lib/ApiService.setup';

import type { Feature } from '../../Features.registry';
import { createContentApi, type ContentApi } from './Content.api';

export const [ContentApiProvider, useContentApi] = createApiContext<ContentApi>('Content');

export const contentFeature: Feature = {
  apiServices: [defineApiService(createContentApi, ContentApiProvider)],
};
