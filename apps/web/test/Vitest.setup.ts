import '@testing-library/jest-dom/vitest';

import { cleanup, configure } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

import { CLOUDINARY_IMAGE_ORIGIN } from '@/config/security/Security.constants';

// Tests run without the server env: images come from Cloudinary only, as with WEB_MEDIA_ORIGIN unset.
// A test of a media origin mocks `allowedImageOrigins` itself.
vi.mock('@/config/env/Server.env', async (importActual) => ({
  ...(await importActual<typeof import('@/config/env/Server.env')>()),
  allowedImageOrigins: () => [CLOUDINARY_IMAGE_ORIGIN],
}));

// jsdom has no ResizeObserver; Radix (checkbox in a form) measures with it.
if (typeof globalThis.ResizeObserver !== 'function') {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

// The 1000 ms default for findBy / waitFor is too short when the monorepo's tests run in parallel.
const ASYNC_UTIL_TIMEOUT_MS = 5000;
configure({ asyncUtilTimeout: ASYNC_UTIL_TIMEOUT_MS });

afterEach(() => {
  cleanup();
});
