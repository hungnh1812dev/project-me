import { readdirSync, statSync } from 'node:fs';
import { resolve } from 'node:path';

import { isValidElement, type ReactElement } from 'react';
import { ScreenTextBoundary } from '@components/ScreenTextBoundary';
import { API_ENDPOINTS } from '@configs/Api.endpoints';
import { APP_ROUTES, REVIEWER_BLOCKED_PATHS } from '@configs/App.routes';
import { FEATURES } from '@features/Features.registry';
import {
  createTestServices,
  renderApp,
  reviewerPassHandlers,
  startReviewerSession,
} from '@test/RenderApp.fixture';
import { screen } from '@testing-library/react';
import { PUBLIC_ROUTE_PATHS } from '@views/Views.registry';

import { appRoutes } from './AppRoutes.setup';

const FEATURES_DIR = resolve(import.meta.dirname, '../features');

describe('route table', () => {
  it('has exactly four public routes', () => {
    expect([...PUBLIC_ROUTE_PATHS].sort()).toEqual(
      [
        APP_ROUTES.LOGIN,
        APP_ROUTES.SETUP,
        APP_ROUTES.RESET_PASSWORD,
        APP_ROUTES.SET_PASSWORD,
      ].sort(),
    );
  });

  it('serves only the allowlisted paths outside the protected branch', () => {
    const openPaths = appRoutes
      .filter((route) => route.path !== undefined && route.path !== '*')
      .map((route) => route.path);
    expect(openPaths.sort()).toEqual([...PUBLIC_ROUTE_PATHS].sort());
  });

  it('puts every other feature route behind sign-in', () => {
    const protectedBranch = appRoutes.find((route) => route.children);
    const shell = protectedBranch?.children?.[0];
    const paths = shell?.children?.map((route) => route.path);
    expect(paths).toContain(APP_ROUTES.ACCOUNTS);
    expect(paths).toContain(APP_ROUTES.SECURITY_SETTINGS);
    expect(paths).toContain(APP_ROUTES.PROFILE);
    expect(paths).toContain(APP_ROUTES.CHANGE_PASSWORD);
    expect(paths).not.toContain(APP_ROUTES.LOGIN);
    expect(shell?.children?.some((route) => route.index === true)).toBe(true);
  });

  it('keeps the catch-all route last', () => {
    expect(appRoutes.at(-1)?.path).toBe('*');
    expect(appRoutes.filter((route) => route.path === '*')).toHaveLength(1);
  });
});

describe('route elements', () => {
  it('wraps every routed view in a screen text boundary', () => {
    const shell = appRoutes.find((route) => route.children)?.children?.[0];
    const routes = [...appRoutes.slice(0, 4), ...(shell?.children ?? [])];
    expect(routes.length).toBeGreaterThan(4);
    for (const route of routes) {
      expect(isValidElement(route.element)).toBe(true);
      expect((route.element as ReactElement).type).toBe(ScreenTextBoundary);
    }
  });
});

describe('feature registry', () => {
  it('registers every features/* folder', () => {
    const folders = readdirSync(FEATURES_DIR).filter((entry) =>
      statSync(resolve(FEATURES_DIR, entry)).isDirectory(),
    );
    expect(Object.keys(FEATURES).sort()).toEqual(folders.sort());
  });
});

describe('reviewer route guard', () => {
  function openAsReviewer(route: string) {
    const { services } = createTestServices({
      ...reviewerPassHandlers(['roles']),
      [`GET ${API_ENDPOINTS.ROLES.LIST}`]: () => ({ status: 200, data: { data: [] } }),
    });
    startReviewerSession(services, ['roles']);
    renderApp(services, route);
  }

  it.each([
    '/roles/role_1',
    APP_ROUTES.API_TOKENS,
    APP_ROUTES.REVIEWER_SESSIONS,
    APP_ROUTES.SCHEMA_BUILDER,
    APP_ROUTES.SECURITY_SETTINGS,
    APP_ROUTES.PROFILE,
    APP_ROUTES.CHANGE_PASSWORD,
  ])('sends a reviewer from %s home', async (route) => {
    openAsReviewer(route);
    expect(await screen.findByRole('heading', { name: 'System status' })).toBeInTheDocument();
  });

  it('lists a blocked path for every route the task names', () => {
    expect(REVIEWER_BLOCKED_PATHS).toHaveLength(7);
  });

  it('lets a reviewer open the roles list', async () => {
    openAsReviewer(APP_ROUTES.ROLES);
    expect(await screen.findByRole('heading', { name: 'Roles' })).toBeInTheDocument();
  });
});
