import { createApiContext } from '@lib/ApiContext.setup';
import { defineApiService } from '@lib/ApiService.setup';

import type { Feature } from '../../Features.registry';
import { createMediaApi, type MediaApi } from './Media.api';

export const [MediaApiProvider, useMediaApi] = createApiContext<MediaApi>('Media');

export const mediaFeature: Feature = {
  apiServices: [defineApiService(createMediaApi, MediaApiProvider)],
};
