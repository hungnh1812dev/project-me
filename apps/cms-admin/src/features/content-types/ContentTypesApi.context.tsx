import { createApiContext } from '@lib/ApiContext.setup';
import { defineApiService } from '@lib/ApiService.setup';

import type { Feature } from '../Features.registry';
import { createContentTypesApi, type ContentTypesApi } from './ContentTypes.api';

export const [ContentTypesApiProvider, useContentTypesApi] =
  createApiContext<ContentTypesApi>('ContentTypes');

export const contentTypesFeature: Feature = {
  apiServices: [defineApiService(createContentTypesApi, ContentTypesApiProvider)],
};
