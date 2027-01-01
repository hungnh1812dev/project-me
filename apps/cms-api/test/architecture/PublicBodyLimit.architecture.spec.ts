import { join } from 'node:path';

import { RequestMethod } from '@nestjs/common';

import { PUBLIC_BODY_LIMIT_MOUNT_PATHS } from '../../src/App.setup';
import { API_PREFIX } from '../../src/common/constants/Api.constants';
import {
  AUTHENTICATION_GUARDS,
  handlersOf,
  isControllerClass,
  type DiscoveredHandler,
} from './ControllerHandlers.analyzer';
import { listSourceFiles } from './ImportGraph.analyzer';
import { PUBLIC_HANDLERS } from './PublicHandlers.constants';
import { SRC_ROOT } from './SourcePaths.constants';

/**
 * D28 point 2: the body of a route without a session is capped lower, and the cap is
 * mounted by path before any guard runs. So each such write route must be on the list.
 * Read routes use no body and keep the 100 KB of the global parsers on purpose.
 */
const CONTROLLER_MARKER = '@Controller(';
const READ_METHODS: readonly RequestMethod[] = [RequestMethod.GET, RequestMethod.HEAD];

const testOnly = new Set(
  PUBLIC_HANDLERS.filter(({ reason }) => reason === 'config-gated-test-only').map(
    ({ handler }) => handler,
  ),
);

const handlers = listSourceFiles(SRC_ROOT)
  .filter(({ text }) => text.includes(CONTROLLER_MARKER))
  .flatMap(({ file }) => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports -- the file list is discovered at run time
    const loaded = require(join(SRC_ROOT, file)) as Record<string, unknown>;
    return Object.values(loaded).filter(isControllerClass);
  })
  .flatMap(handlersOf);

const pathOf = ({ routePath }: DiscoveredHandler) => `/${API_PREFIX}/${routePath}`;

const publicWritePaths = handlers
  .filter(({ httpMethod }) => !READ_METHODS.includes(httpMethod))
  .filter(({ guards }) => !guards.some((guard) => AUTHENTICATION_GUARDS.includes(guard)))
  .filter(({ id }) => !testOnly.has(id))
  .map(pathOf);

describe('public body limit (D28 point 2)', () => {
  it('finds the public write routes it checks', () => {
    expect(publicWritePaths).toContain(`/${API_PREFIX}/auth/login`);
  });

  it('lists exactly the write routes that need no session', () => {
    expect([...PUBLIC_BODY_LIMIT_MOUNT_PATHS].sort()).toEqual([...publicWritePaths].sort());
  });
});
