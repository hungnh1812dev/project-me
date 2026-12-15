// @vitest-environment node
import { BFF_RATE_LIMITS } from '../../../configs/Http.constants';

const OVERRIDDEN_AUTH_LIMIT = BFF_RATE_LIMITS.auth.limit + 5;
const OVERRIDDEN_READ_LIMIT = BFF_RATE_LIMITS.read.limit + 7;
const VISITOR_IP = '198.51.100.200';

const env = vi.hoisted(() => {
  const overrides: Record<string, number> = {};
  return { overrides };
});

vi.mock('../../../configs/Server.env', () => ({
  getServerEnv: () => ({
    webOrigin: 'https://site.test',
    trustProxyHops: 1,
    clientIpHeader: undefined,
    bffRateLimitOverrides: env.overrides,
  }),
}));

const handle = vi.fn<() => Promise<Response>>(() => Promise.resolve(Response.json({ ok: true })));

function requestOf(method: 'GET' | 'POST') {
  const isPost = method === 'POST';
  return new Request('https://site.test/api/v1/test', {
    method,
    headers: {
      'x-forwarded-for': VISITOR_IP,
      ...(isPost && { origin: 'https://site.test', 'content-type': 'application/json' }),
    },
    body: isPost ? '{}' : null,
  });
}

// Each bucket's limiter is built on its first request and kept in the module, so each case loads a fresh module.
async function routesWithOverrides(overrides: Record<string, number>) {
  env.overrides = overrides;
  vi.resetModules();
  const { defineBffRoute } = await import('./BffRoute.server');
  return {
    authRoute: defineBffRoute({ methods: ['POST'], bucket: 'auth', handle }).POST,
    readRoute: defineBffRoute({ methods: ['GET'], bucket: 'read', handle }).GET,
  };
}

async function countAllowed(
  route: (request: Request) => Promise<Response>,
  method: 'GET' | 'POST',
  attempts: number,
) {
  let allowed = 0;
  for (let i = 0; i < attempts; i += 1) {
    if ((await route(requestOf(method))).status === 200) allowed += 1;
  }
  return allowed;
}

describe('defineBffRoute with a rate limit override', () => {
  it('raises the auth limit and leaves the read bucket on its own limit', async () => {
    const { authRoute, readRoute } = await routesWithOverrides({ auth: OVERRIDDEN_AUTH_LIMIT });
    expect(await countAllowed(authRoute, 'POST', OVERRIDDEN_AUTH_LIMIT)).toBe(
      OVERRIDDEN_AUTH_LIMIT,
    );
    expect((await authRoute(requestOf('POST'))).status).toBe(429);
    expect(await countAllowed(readRoute, 'GET', BFF_RATE_LIMITS.read.limit)).toBe(
      BFF_RATE_LIMITS.read.limit,
    );
    expect((await readRoute(requestOf('GET'))).status).toBe(429);
  });

  it('raises the read limit and leaves the auth bucket on its own limit', async () => {
    const { authRoute, readRoute } = await routesWithOverrides({ read: OVERRIDDEN_READ_LIMIT });
    expect(await countAllowed(readRoute, 'GET', OVERRIDDEN_READ_LIMIT)).toBe(OVERRIDDEN_READ_LIMIT);
    expect((await readRoute(requestOf('GET'))).status).toBe(429);
    expect(await countAllowed(authRoute, 'POST', BFF_RATE_LIMITS.auth.limit)).toBe(
      BFF_RATE_LIMITS.auth.limit,
    );
    expect((await authRoute(requestOf('POST'))).status).toBe(429);
  });
});
