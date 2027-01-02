import '@lib/Zod.setup';
import '@styles/global.css';

import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { CSP_NONCE_META_NAME } from '@abyss/form-commons';
import { configureTurnstile } from '@abyss/form-commons/human-check';
import { appEnv } from '@config/App.env';
import { apiClient } from '@lib/Api.client';
import { createQueryClient } from '@lib/QueryClient.setup';
import { setNonce } from 'get-nonce';
import { createBrowserRouter, RouterProvider } from 'react-router';

import { App } from './app/App';
import { AppProviders } from './app/AppProviders';
import { createAppServices } from './app/AppServices.setup';

const rootElement = document.getElementById('root');
if (rootElement === null) {
  throw new Error('Missing #root element in index.html');
}

// nginx puts a per-request nonce in this meta tag and in the CSP. Radix's
// scroll lock injects a <style> and reads the nonce through get-nonce.
const nonce = document
  .querySelector(`meta[name="${CSP_NONCE_META_NAME}"]`)
  ?.getAttribute('content');
if (nonce) setNonce(nonce);

configureTurnstile({ siteKey: appEnv.turnstileSiteKey });

const services = createAppServices(apiClient, createQueryClient());
// A data router, so the leave guard can hold the browser's back and forward buttons (SB-13).
const router = createBrowserRouter([{ path: '*', element: <App /> }]);
// Once per page load, outside React, so StrictMode can't start it twice.
void services.session.restore();

createRoot(rootElement).render(
  <StrictMode>
    <AppProviders services={services}>
      <RouterProvider router={router} />
    </AppProviders>
  </StrictMode>,
);
