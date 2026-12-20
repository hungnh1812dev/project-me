import { GUARDS_METADATA, METHOD_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { DiscoveryService, ModulesContainer } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';

import { JwtAuthGuard } from '../../src/modules/access';
import { DocumentAuthGuard } from '../../src/modules/access/document-auth';
import { REVIEWER_READABLE_METADATA_KEY } from '../../src/modules/access/http/ReviewerRoute.guard';

const API = '/api/v1';
const METHOD_NAMES = ['get', 'post', 'put', 'delete', 'patch', 'all', 'options', 'head'] as const;

export interface WalkedRoute {
  label: string;
  method: (typeof METHOD_NAMES)[number];
  /** The path under the API prefix, with `:param` placeholders, e.g. `documents/:slug`. */
  template: string;
  isOpened: boolean;
}

/** Routes a reviewer may use (RVC-7, RVC-9..RVC-11): the full `@ReviewerReadable()` list of authenticated routes. */
export const OPENED_REVIEWER_ROUTES: readonly string[] = [
  'GET /documents/single/:slug',
  'GET /documents/collection/:slug',
  'GET /documents/collection/:slug/:documentId',
  'GET /documents/:slug',
  'GET /documents/:slug/:documentId',
  'GET /content-types',
  'GET /content-types/:slug',
  'POST /graphql',
  'GET /media',
  'GET /auth/me',
  'GET /roles',
  'GET /accounts',
  'GET /backups',
];

type Handler = (...args: never[]) => unknown;

function guardsOf(target: object): readonly unknown[] {
  return (Reflect.getMetadata(GUARDS_METADATA, target) as unknown[] | undefined) ?? [];
}

/** Own and inherited method names: a controller may take its handlers from a base class. */
function handlerNamesOf(type: { prototype: object }): string[] {
  const names = new Set<string>();
  for (
    let proto: object | null = type.prototype;
    proto !== null && proto !== Object.prototype;
    proto = Object.getPrototypeOf(proto) as object | null
  ) {
    for (const name of Object.getOwnPropertyNames(proto)) names.add(name);
  }
  return [...names];
}

/** The URL of a route with every `:param` filled by `valueOf(param name)`. */
export function routeUrl(route: WalkedRoute, valueOf: (param: string) => string): string {
  return `${API}/${route.template.replace(/:(\w+)/g, (_match, key: string) => valueOf(key))}`;
}

/** Every route behind `JwtAuthGuard` or `DocumentAuthGuard`, found through Nest discovery. */
export function authenticatedRoutes(app: NestExpressApplication): WalkedRoute[] {
  const routes: WalkedRoute[] = [];
  for (const wrapper of new DiscoveryService(app.get(ModulesContainer)).getControllers()) {
    const type = wrapper.metatype;
    if (type === null) continue;
    const base = String(Reflect.getMetadata(PATH_METADATA, type) ?? '');
    for (const name of handlerNamesOf(type)) {
      const handler = (type.prototype as Record<string, unknown>)[name] as Handler;
      if (typeof handler !== 'function') continue;
      const methodIndex = Reflect.getMetadata(METHOD_METADATA, handler) as number | undefined;
      if (methodIndex === undefined) continue;
      const isAuthenticated = [...guardsOf(type), ...guardsOf(handler)].some(
        (guard) => guard === JwtAuthGuard || guard === DocumentAuthGuard,
      );
      if (!isAuthenticated) continue;
      const path = String(Reflect.getMetadata(PATH_METADATA, handler) ?? '');
      const template = [base, path].filter((part) => part !== '' && part !== '/').join('/');
      const method = METHOD_NAMES[methodIndex] ?? 'get';
      routes.push({
        label: `${method.toUpperCase()} /${template}`,
        method,
        template,
        isOpened: Reflect.getMetadata(REVIEWER_READABLE_METADATA_KEY, handler) !== undefined,
      });
    }
  }
  return routes;
}
