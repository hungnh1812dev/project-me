import type { ReactNode } from 'react';
import { healthUrl } from '@features/status/Health.api';
import { createApiClient } from '@lib/Api.client';
import { QueryClient } from '@tanstack/react-query';
import { render, screen, waitFor } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';

import { App } from '../src/app/App';
import { AppProviders } from '../src/app/AppProviders';
import { createAppServices } from '../src/app/AppServices.setup';
import { API_ENDPOINTS } from '../src/config/Api.endpoints';
import {
  reviewerGrantReceived,
  type CurrentUser,
} from '../src/features/auth/session/store/Auth.slice';
import { createFakeApi, TEST_API_BASE_URL, type FakeHandler } from './FakeApi.fixture';

export const TEST_USER: CurrentUser = {
  id: 'acc_owner',
  email: 'owner@domain.localhost',
  displayName: 'Mai Tran',
  role: 'owner',
  twoFactorEnabled: false,
  twoFactorMethod: null,
  avatar: null,
  permissions: ['media:read'],
  rolePermissions: [],
};

/** App services on a fake API, wired exactly like `main.tsx`. */
export function createTestServices(handlers: Record<string, FakeHandler> = {}) {
  const api = createFakeApi({
    [`GET ${healthUrl}`]: () => ({
      status: 200,
      data: { status: 'ok' },
    }),
    ...handlers,
  });
  const client = createApiClient(TEST_API_BASE_URL, {
    adapter: api.adapter,
    withCredentials: true,
  });
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  return { api, client, services: createAppServices(client, queryClient) };
}

/** The pass renewal answer a reviewer session asks for; add it to the handlers. */
export function reviewerPassHandlers(readableSubjects: string[]): Record<string, FakeHandler> {
  return {
    [`POST ${API_ENDPOINTS.REVIEWER.PASS_TOKEN}`]: () => ({
      status: 200,
      data: { accessToken: 'reviewer-token', readableSubjects },
    }),
  };
}

/** Puts the store in a reviewer session, as a reviewer entry does. */
export function startReviewerSession(
  services: ReturnType<typeof createAppServices>,
  readableSubjects: string[],
) {
  services.store.dispatch(
    reviewerGrantReceived({ accessToken: 'reviewer-token', readableSubjects }),
  );
}

/** The same kind of router as `main.tsx`: the leave guard needs a data router. */
function memoryRouterOf(ui: ReactNode, entries: string[], index?: number) {
  return createMemoryRouter([{ path: '*', element: ui }], {
    initialEntries: entries,
    ...(index === undefined ? {} : { initialIndex: index }),
  });
}

export function renderApp(services: ReturnType<typeof createAppServices>, route = '/') {
  return render(
    <AppProviders services={services}>
      <RouterProvider router={memoryRouterOf(<App />, [route])} />
    </AppProviders>,
  );
}

/** One component inside the app providers and a router, with no routes of the app around it. */
export function renderInApp(
  services: ReturnType<typeof createAppServices>,
  ui: ReactNode,
  history: { entries: string[]; index: number } = { entries: ['/'], index: 0 },
) {
  return render(
    <AppProviders services={services}>
      <RouterProvider router={memoryRouterOf(ui, history.entries, history.index)} />
    </AppProviders>,
  );
}

/** The toast with this text, found by its status role. */
export async function findToast(text: string) {
  return waitFor(() => {
    const toast = screen.getAllByRole('status').find((node) => node.textContent?.includes(text));
    if (toast === undefined) throw new Error(`No toast with the text "${text}"`);
    return toast;
  });
}

/** The tone of the toast card showing this text. */
export function toastToneOf(text: string) {
  const card = Array.from(document.querySelectorAll('[data-slot="toast"]')).find((node) =>
    node.textContent?.includes(text),
  );
  return card?.getAttribute('data-tone');
}
