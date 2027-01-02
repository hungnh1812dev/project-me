// @vitest-environment node
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

import { TWO_FACTOR_COOKIE_NAME, WEB_SESSION_COOKIE_NAME } from '@/config/auth/Auth.constants';
import { BFF_BODY_MAX_BYTES } from '@/config/http/Http.constants';
import { sealCookieValue } from '@/features/session/cookie/SealedCookie.server';

const WEB_ORIGIN = 'https://site.test';
const MARKER = 'pr0be-mark';
const ROUTE_LOAD_TIMEOUT_MS = 120_000;
const DOCUMENT_ID = '0195f3a0-0000-7000-8000-000000000001';
const ROUTE_FILE = /^\.\.\/src\/app(\/api\/v1\/.*)\/route\.ts$/;
const STACK_TRACE = /\bat \S+ \(|node_modules|\.ts:\d+/;

type Handlers = Record<
  'GET' | 'POST',
  (request: Request, context: { params: Promise<Record<string, string>> }) => Promise<Response>
>;

/** Every BFF route file of the app, by its path; a new file is found here without a change. */
const ROUTES = Object.fromEntries(
  Object.entries(import.meta.glob<Handlers>('../src/app/api/**/route.ts')).map(([file, load]) => [
    ROUTE_FILE.exec(file)?.[1] ?? file,
    load,
  ]),
);

const HOSTILE_TEXTS: Record<string, string> = {
  'sql quote': `${MARKER}'); DROP TABLE accounts; --`,
  'like wildcards': `%_\\${MARKER}%`,
  'script tag': `<script>alert('${MARKER}')</script>`,
  'javascript link': `javascript:alert('${MARKER}')`,
  'data link': `data:text/html,<script>${MARKER}</script>`,
  'line break in an email': `a@example.test\r\nBcc: ${MARKER}@example.test`,
  'path traversal': `../../${MARKER}`,
  'nul character': `${MARKER}\u0000`,
  'lone surrogate': `${MARKER}\ud800`,
  'over-cap text': MARKER + 'x'.repeat(5_000),
};
const HOSTILE_TYPES: Record<string, unknown> = {
  'empty text': '',
  number: -1,
  null: null,
  list: [MARKER],
  object: { $ne: MARKER },
};
const HOSTILE_BODIES: Record<string, string> = {
  'a list': `["${MARKER}"]`,
  'a text': `"${MARKER}"`,
  null: 'null',
  'cut JSON': `{"a":"${MARKER}`,
  'a prototype key': `{"__proto__":{"polluted":"${MARKER}"}}`,
  'an unknown key': `{"${MARKER}":1}`,
  'deep JSON': '['.repeat(1_000) + ']'.repeat(1_000),
  'a body over the cap': `{"a":"${MARKER}${'x'.repeat(BFF_BODY_MAX_BYTES)}"}`,
};

interface Probe {
  method: 'GET' | 'POST';
  body?: Record<string, unknown>;
  params?: Record<string, string>;
  /** The sealed cookie the route needs to reach cms-api. */
  cookie?: { name: string; value: unknown };
  /** The answer to the valid request, which must come from cms-api: a probe stopped earlier proves nothing. */
  validStatus: number;
}

const SESSION_COOKIE = {
  name: WEB_SESSION_COOKIE_NAME,
  value: { refreshToken: 'r', accessToken: 'a', accessExpiresAt: 4_102_444_800_000 },
};
const TWO_FACTOR_COOKIE = {
  name: TWO_FACTOR_COOKIE_NAME,
  value: { tempToken: 'temp', methods: ['totp'] },
};

const PROBES: Record<string, Probe> = {
  '/api/v1/health': { method: 'GET', validStatus: 200 },
  '/api/v1/session': { method: 'GET', cookie: SESSION_COOKIE, validStatus: 200 },
  '/api/v1/cv/b/[documentId]': {
    method: 'GET',
    params: { documentId: DOCUMENT_ID },
    cookie: SESSION_COOKIE,
    validStatus: 404,
  },
  '/api/v1/auth/login': {
    method: 'POST',
    body: { email: 'a@example.test', password: 'pass', rememberMe: false, turnstileToken: 't' },
    validStatus: 401,
  },
  '/api/v1/auth/logout': {
    method: 'POST',
    body: {},
    cookie: SESSION_COOKIE,
    validStatus: 204,
  },
  '/api/v1/auth/two-factor/email-code': {
    method: 'POST',
    body: { turnstileToken: 't' },
    cookie: TWO_FACTOR_COOKIE,
    validStatus: 202,
  },
  '/api/v1/auth/two-factor/verify': {
    method: 'POST',
    body: { code: '123456', turnstileToken: 't' },
    cookie: TWO_FACTOR_COOKIE,
    validStatus: 401,
  },
};

/** What cms-api answers, by the end of the path; an unknown path is a 404. */
const API_ANSWERS: Record<string, [status: number, body: unknown]> = {
  '/health/live': [200, { status: 'ok' }],
  '/auth/me': [
    200,
    {
      id: DOCUMENT_ID,
      email: 'owner@example.test',
      displayName: 'Owner',
      role: 'owner',
      avatar: null,
      permissions: [],
    },
  ],
  '/auth/logout': [200, {}],
  '/auth/login': [401, { errorCode: 'AUTH_INVALID_CREDENTIALS' }],
  '/auth/2fa/email-challenge': [202, {}],
  '/auth/2fa/verify': [401, { errorCode: 'AUTH_INVALID_2FA_CODE' }],
  '/graphql': [200, { data: { pageCvB: null, cvProfile: null } }],
};

let api: Server;
let calls: { url: string; headers: string; body: string }[] = [];
let ipCounter = 0;

beforeAll(async () => {
  api = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on('data', (chunk: Buffer) => chunks.push(chunk));
    request.on('end', () => {
      const url = request.url ?? '';
      calls.push({
        url,
        headers: JSON.stringify(request.headers),
        body: Buffer.concat(chunks).toString(),
      });
      const [status, body] = Object.entries(API_ANSWERS).find(([path]) =>
        url.endsWith(path),
      )?.[1] ?? [404, { errorCode: 'NOT_FOUND' }];
      response.writeHead(status, { 'content-type': 'application/json' });
      response.end(JSON.stringify(body));
    });
  });
  await new Promise<void>((resolve) => api.listen(0, '127.0.0.1', resolve));
  const { port } = api.address() as AddressInfo;
  vi.stubEnv('APP_API_URL', `http://127.0.0.1:${port}/api/v1`);
  vi.stubEnv('WEB_ORIGIN', WEB_ORIGIN);
  vi.stubEnv('WEB_SESSION_SECRET', 's'.repeat(32));
  vi.stubEnv('APP_ENV', 'development');
  vi.stubEnv('APP_ENV_BUILD', 'development');
  // The first import of a route loads its whole page; that time is no part of a probe.
  await Promise.all(Object.values(ROUTES).map((load) => load()));
}, ROUTE_LOAD_TIMEOUT_MS);

afterAll(async () => {
  vi.unstubAllEnvs();
  await new Promise((resolve) => api.close(resolve));
});

let logged: string[] = [];
beforeEach(() => {
  logged = [];
  for (const level of ['log', 'warn', 'error'] as const) {
    vi.spyOn(console, level).mockImplementation((...parts: unknown[]) => {
      logged.push(
        parts.map((part) => (typeof part === 'string' ? part : JSON.stringify(part))).join(' '),
      );
    });
  }
});

interface Change {
  body?: string;
  params?: Record<string, string>;
  cookie?: string;
  query?: string;
}

async function send(path: string, probe: Probe, change: Change = {}): Promise<Response> {
  calls = [];
  ipCounter += 1;
  const cookie =
    change.cookie ??
    (probe.cookie &&
      `${probe.cookie.name}=${sealCookieValue(probe.cookie.name, probe.cookie.value)}`);
  const isPost = probe.method === 'POST';
  const request = new Request(`${WEB_ORIGIN}${path}${change.query ?? ''}`, {
    method: probe.method,
    headers: {
      'x-forwarded-for': `10.0.${Math.floor(ipCounter / 250)}.${(ipCounter % 250) + 1}`,
      ...(isPost && { origin: WEB_ORIGIN, 'content-type': 'application/json' }),
      ...(cookie !== undefined && { cookie }),
    },
    ...(isPost && { body: change.body ?? JSON.stringify(probe.body) }),
  });
  const handlers = await ROUTES[path]!();
  return handlers[probe.method](request, {
    params: Promise.resolve(change.params ?? probe.params ?? {}),
  });
}

async function flawOf(response: Response): Promise<string | null> {
  const text = await response.text();
  if (logged.some((line) => line.includes(MARKER))) return `logs the value: ${logged.join(' | ')}`;
  if (response.status >= 500 || response.status === 429)
    return `answered ${response.status} ${text}`;
  if (text.includes(MARKER)) return `echoes the value: ${text}`;
  if (STACK_TRACE.test(text)) return `shows a stack trace: ${text}`;
  if (response.status < 400) return null;
  const { errorCode, statusCode } = JSON.parse(text) as Record<string, unknown>;
  return typeof errorCode === 'string' && statusCode === response.status
    ? null
    : `not the shared error shape: ${text}`;
}

describe('hostile values on every web BFF route (D28 point 6, criterion 32)', () => {
  it('has a probe for each route file, and no other', () => {
    expect(Object.keys(PROBES).sort()).toEqual(Object.keys(ROUTES).sort());
  });

  it.each(Object.entries(PROBES))(
    '%s refuses a hostile value or passes it on as it is',
    async (path, probe) => {
      const flaws: string[] = [];
      const note = (place: string, name: string, flaw: string | null) => {
        if (flaw !== null) flaws.push(`${place} = ${name}: ${flaw}`);
      };
      const valid = await send(path, probe);
      const validUrls = calls.map((call) => call.url);
      if (valid.status !== probe.validStatus || calls.length === 0) {
        flaws.push(`valid request: ${valid.status}, ${calls.length} calls to cms-api`);
      }

      for (const field of Object.keys(probe.body ?? {})) {
        for (const [name, value] of Object.entries({ ...HOSTILE_TEXTS, ...HOSTILE_TYPES })) {
          const response = await send(path, probe, {
            body: JSON.stringify({ ...probe.body, [field]: value }),
          });
          note(field, name, await flawOf(response));
          for (const call of calls) {
            if (!validUrls.includes(call.url)) note(field, name, `calls ${call.url}`);
            if (call.headers.includes(MARKER)) note(field, name, 'reaches a header');
            const isPassedOn = call.body.includes(JSON.stringify(value));
            if (!isPassedOn) note(field, name, `passes on another value: ${call.body}`);
          }
        }
      }
      for (const [name, text] of Object.entries(HOSTILE_TEXTS)) {
        for (const param of Object.keys(probe.params ?? {})) {
          const response = await send(path, probe, { params: { [param]: text } });
          note(param, name, response.status < 400 ? 'took it' : await flawOf(response));
          if (calls.some((call) => JSON.stringify(call).includes(MARKER))) {
            note(param, name, 'reaches cms-api');
          }
        }
        const encoded = encodeURIComponent(text.replaceAll('\ud800', '?'));
        if (probe.cookie) {
          const response = await send(path, probe, { cookie: `${probe.cookie.name}=${encoded}` });
          note('cookie', name, await flawOf(response));
          if (calls.length > 0) note('cookie', name, 'reaches cms-api');
        }
        const response = await send(path, probe, { query: `?${encoded}=${encoded}` });
        note('query', name, await flawOf(response));
      }
      if (probe.method === 'POST') {
        for (const [name, body] of Object.entries(HOSTILE_BODIES)) {
          const response = await send(path, probe, { body });
          note('body', name, response.status < 400 ? 'took it' : await flawOf(response));
          if (calls.length > 0) note('body', name, 'reaches cms-api');
        }
      }
      if ('polluted' in {}) flaws.push('Object.prototype was changed');
      expect(flaws).toEqual([]);
    },
  );
});
