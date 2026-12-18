import { createApiContext } from '@lib/ApiContext.setup';

import type { ContentTypesApi } from './ContentTypes.api';

export const [ContentTypesApiProvider, useContentTypesApi] =
  createApiContext<ContentTypesApi>('ContentTypes');
