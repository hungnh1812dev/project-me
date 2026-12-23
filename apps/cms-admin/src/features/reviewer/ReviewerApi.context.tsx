import { createApiContext } from '@lib/ApiContext.setup';
import { defineApiService } from '@lib/ApiService.setup';

import type { Feature } from '../Features.registry';
import { createReviewerApi, type ReviewerApi } from './Reviewer.api';

export const [ReviewerApiProvider, useReviewerApi] = createApiContext<ReviewerApi>('Reviewer');

export const reviewerFeature: Feature = {
  apiServices: [defineApiService(createReviewerApi, ReviewerApiProvider)],
};
