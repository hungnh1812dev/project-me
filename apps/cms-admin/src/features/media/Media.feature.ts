import { defineApiService } from '@lib/ApiService.setup';

import type { Feature } from '../Features.registry';
import { createMediaApi } from './api/Media.api';
import { MediaApiProvider } from './api/MediaApi.context';

export const mediaFeature: Feature = {
  apiServices: [defineApiService(createMediaApi, MediaApiProvider)],
};
