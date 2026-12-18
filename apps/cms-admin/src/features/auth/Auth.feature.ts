import { defineApiService } from '@lib/ApiService.setup';

import type { Feature } from '../Features.registry';
import { createPasswordApi } from './password/Password.api';
import { PasswordApiProvider } from './password/PasswordApi.context';
import { createSetupApi } from './setup/Setup.api';
import { SetupApiProvider } from './setup/SetupApi.context';

export const authFeature: Feature = {
  apiServices: [
    defineApiService(createPasswordApi, PasswordApiProvider),
    defineApiService(createSetupApi, SetupApiProvider),
  ],
};
