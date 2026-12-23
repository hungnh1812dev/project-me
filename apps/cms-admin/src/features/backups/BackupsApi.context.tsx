import { createApiContext } from '@lib/ApiContext.setup';
import { defineApiService } from '@lib/ApiService.setup';

import type { Feature } from '../Features.registry';
import { createBackupsApi, type BackupsApi } from './Backups.api';

export const [BackupsApiProvider, useBackupsApi] = createApiContext<BackupsApi>('Backups');

export const backupsFeature: Feature = {
  apiServices: [defineApiService(createBackupsApi, BackupsApiProvider)],
};
