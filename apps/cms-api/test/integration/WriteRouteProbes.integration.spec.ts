import { request as httpRequest } from 'node:http';
import type { AddressInfo } from 'node:net';

import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';

import { ERROR_CODES } from '../../src/common/constants/Error.constants';
import { REQUEST_LOG_CONTEXT } from '../../src/common/middleware/RequestTiming.middleware';
import { TEST_ADMIN_ORIGIN } from '../fixtures/Env.fixture';
import {
  HOSTILE_BODIES,
  HOSTILE_TEXTS,
  HOSTILE_TYPES,
  NEVER_STORED_TEXTS,
  pathsIn,
  PROBE_MARKER,
  toRawJson,
  withValueAt,
  type Json,
} from '../fixtures/HostileValues.fixture';
import { multipart } from '../fixtures/Multipart.fixture';
import {
  WRITE_ROUTE_PROBES,
  type Cap,
  type ProbeRequest,
  type RouteProbe,
} from '../fixtures/WriteRouteProbes.fixture';
import { WriteRouteWorld } from '../fixtures/WriteRouteWorld.fixture';

const API = '/api/v1';
const OVER_CAP_ANSWER_MS = 5_000;
const WRITE_METHODS = ['POST', 'PUT', 'PATCH', 'DELETE'];
const ROUTE_TIMEOUT_MS = 180_000;
/** Over the cap of every route that reads JSON, the 1 MB of bulk included. */
const OVER_CAP_BYTES = 2 * 1024 * 1024;
/** A multipart part is bytes, so it can hold U+0000 but no lone surrogate. */
const MULTIPART_TEXTS = Object.fromEntries(
  Object.entries(HOSTILE_TEXTS).filter(([name]) => name !== 'lone surrogate'),
);
const STACK_TRACE = /\bat \S+ \(|node_modules|\.ts:\d+/;
/** What makes a stored richtext run code. */
const ACTIVE_HTML =
  /<(script|svg|iframe|img src=x)|\son\w+=|(href|src)=["']?\s*(javascript|data):/i;
const RICHTEXT_FIELDS = ['values.body', 'note'];

/** A URL cannot carry a lone surrogate. */
const withoutSurrogates = (text: string) => text.replaceAll(/[\ud800-\udfff]/g, '?');

interface RouteLayer {
  route?: { path: string; methods: Record<string, boolean> };
}

function writeRoutesOf(app: NestExpressApplication): string[] {
  const { router } = app.getHttpAdapter().getInstance() as unknown as {
    router: { stack: RouteLayer[] };
  };
  return router.stack.flatMap(({ route }) =>
    route === undefined
      ? []
      : Object.keys(route.methods)
          .map((method) => method.toUpperCase())
          .filter((method) => WRITE_METHODS.includes(method))
          .map((method) => `${method} ${route.path.replace(API, '')}`),
  );
}

describe('hostile values on every write route (D28 point 6, criterion 32; Postgres 17 via Testcontainers)', () => {
  let world: WriteRouteWorld;

  beforeAll(async () => {
    world = await WriteRouteWorld.start();
  }, ROUTE_TIMEOUT_MS);

  afterAll(async () => {
    await world?.stop();
  });

  /** Log lines that hold a hostile value; the request line names the path, which API-1 asks for. */
  let leaks: string[] = [];
  let spies: jest.SpyInstance[] = [];
  beforeEach(() => {
    leaks = [];
    const levels = ['log', 'warn', 'error', 'debug', 'verbose', 'fatal'] as const;
    spies = levels.map((level) =>
      jest.spyOn(Logger.prototype, level).mockImplementation((...parts: unknown[]) => {
        const line = parts.map(String).join(' ');
        if (line.includes(PROBE_MARKER) && !parts.includes(REQUEST_LOG_CONTEXT)) leaks.push(line);
      }),
    );
  });
  // Not all mocks: the world moves the clock with one.
  afterEach(() => spies.forEach((spy) => spy.mockRestore()));

  it('has a probe for each write route of the running app, and no other', () => {
    expect(Object.keys(WRITE_ROUTE_PROBES).sort()).toEqual(writeRoutesOf(world.app).sort());
  });

  async function send(
    label: string,
    probe: RouteProbe,
    sent: ProbeRequest,
    rawBody?: string,
  ): Promise<request.Response> {
    await world.resetLimits();
    const [method = '', template = ''] = label.split(' ');
    const path = template.replace(/:(\w+)/g, (_match, name: string) =>
      encodeURIComponent(sent.params?.[name] ?? ''),
    );
    const app = probe.usesSetupApp ? world.setupApp : world.app;
    const agent = request(app.getHttpServer());
    const req = agent[method.toLowerCase() as 'post'](`${API}${path}`).set(
      'Origin',
      TEST_ADMIN_ORIGIN,
    );
    const token = sent.token === undefined ? world.ownerToken : sent.token;
    if (token !== null) req.set('Authorization', `Bearer ${token}`);
    for (const [name, value] of Object.entries(sent.cookies ?? {})) {
      req.set('Cookie', `${name}=${value}`);
    }
    if (rawBody !== undefined) return req.type('json').send(rawBody);
    if (sent.file !== undefined) {
      const { alt, fileName, contentType } = sent.body as Record<string, string>;
      const { body, contentType: type } = multipart([
        ...(alt === undefined ? [] : [{ field: 'alt', value: alt }]),
        {
          field: 'file',
          fileName: fileName ?? '',
          contentType: contentType ?? '',
          data: sent.file,
        },
      ]);
      return req.set('Content-Type', type).send(body);
    }
    return sent.body === undefined ? req.send() : req.type('json').send(toRawJson(sent.body));
  }

  /** The answer to a body declared over the cap, of which nothing is sent. */
  function statusOfOverCap(label: string, probe: RouteProbe, sent: ProbeRequest) {
    const [method, template = ''] = label.split(' ');
    const path = template.replace(/:(\w+)/g, (_match, name: string) => sent.params?.[name] ?? '');
    const { port } = (probe.usesSetupApp ? world.setupApp : world.app)
      .getHttpServer()
      .address() as AddressInfo;
    return new Promise<string>((resolve) => {
      const headers = {
        'Content-Type': 'application/json',
        'Content-Length': OVER_CAP_BYTES,
        Origin: TEST_ADMIN_ORIGIN,
        ...(sent.token !== null && { Authorization: `Bearer ${sent.token ?? world.ownerToken}` }),
      };
      const req = httpRequest({ port, host: '127.0.0.1', method, path: `${API}${path}`, headers });
      req.setTimeout(OVER_CAP_ANSWER_MS, () =>
        req.destroy(new Error('no answer to an over-cap body')),
      );
      req.on('error', (error) => resolve(error.message));
      req.on('response', (res) => {
        res.resume();
        resolve(String(res.statusCode));
        req.destroy();
      });
      req.flushHeaders();
    });
  }

  /** One character over the cap is refused, and the cap itself is not refused for the same reason. */
  async function flawOfCap(label: string, probe: RouteProbe, field: string, cap: Cap) {
    const path = field.split('.').map((key) => (/^\d+$/.test(key) ? Number(key) : key));
    const sendLength = async (length: number) => {
      const valid = await probe.prepare(world);
      const text = cap.textOf?.(length) ?? 'x'.repeat(length);
      return send(label, probe, { ...valid, body: withValueAt(valid.body ?? null, path, text) });
    };
    const [longest, over] = [await sendLength(cap.max), await sendLength(cap.max + 1)];
    if (over.status < 400) return `took ${cap.max + 1} characters with ${over.status}`;
    const codeOf = (res: request.Response) => (res.body as { errorCode?: string }).errorCode;
    return longest.status >= 400 && codeOf(longest) === codeOf(over)
      ? `refuses ${cap.max} characters too: ${longest.text}`
      : flawOf(over, probe, field);
  }

  /** What is wrong with an answer to a hostile request; null for a clean refusal or any 2xx. */
  function flawOf(res: request.Response, probe: RouteProbe, field = ''): string | null {
    if (res.status >= 500 || res.status === 429) return `answered ${res.status}`;
    const body = res.body as {
      errorCode?: string;
      requestId?: string;
      errors?: { extensions?: { code?: string } }[];
    };
    const isGraphql = probe.errorShape === 'graphql';
    // GraphQL can answer an error with 200.
    if (res.status < 400 && !(isGraphql && body.errors !== undefined)) return null;
    const code = isGraphql ? body.errors?.[0]?.extensions?.code : body.errorCode;
    if (code === undefined && body.errorCode === undefined) return `no error code: ${res.text}`;
    if (code === ERROR_CODES.INTERNAL_ERROR) return `is a server error inside ${res.status}`;
    const isNamed = fieldEntryOf(probe.named, field) !== undefined;
    if (!isNamed && res.text.includes(PROBE_MARKER))
      return `echoes the value: ${res.text.slice(0, 200)}`;
    return STACK_TRACE.test(res.text) ? `shows a stack trace: ${res.text.slice(0, 200)}` : null;
  }

  const fieldEntryOf = <T>(entries: Readonly<Record<string, T>> | undefined, field: string) =>
    Object.entries(entries ?? {}).find(
      ([key]) => field === key || field.startsWith(`${key}.`),
    )?.[1];

  /** An accepted text must read back as it was sent; richtext without what runs code. */
  async function flawOfStored(
    probe: RouteProbe,
    field: string,
    text: string,
    sent: ProbeRequest,
    res: request.Response,
  ): Promise<string | null> {
    const store = probe.stores?.[field];
    if (store === undefined) {
      return fieldEntryOf(probe.harmless, field) === undefined
        ? `took the text with ${res.status}, and no store or reason is listed`
        : null;
    }
    const stored = store === 'answer' ? res.text : await store(world, sent, res.body as Json);
    if (RICHTEXT_FIELDS.includes(field)) {
      return ACTIVE_HTML.test(stored.replaceAll('\\"', '"'))
        ? `stored active HTML: ${stored.slice(0, 300)}`
        : null;
    }
    const expected = JSON.stringify(text.trim()).slice(1, -1);
    return stored.includes(expected) ? null : `stored another text: ${stored.slice(0, 300)}`;
  }

  describe.each(Object.entries(WRITE_ROUTE_PROBES))('%s', (label, probe) => {
    it(
      'refuses or harmlessly stores a hostile value in each place, and still takes a valid request',
      async () => {
        const before = await world.rows();
        const flaws: string[] = [];
        const note = (place: string, name: string, flaw: string | null) => {
          if (flaw !== null) flaws.push(`${place} = ${name}: ${flaw}`);
        };
        const sample = await probe.prepare(world);
        const noteValid = (when: string, res: request.Response) =>
          note('valid request', when, res.status < 300 ? null : `${res.status} ${res.text}`);
        noteValid('before', await send(label, probe, await probe.prepare(world)));

        for (const path of pathsIn(sample.body ?? null)) {
          const field = path.join('.');
          const values = sample.file ? MULTIPART_TEXTS : { ...HOSTILE_TEXTS, ...HOSTILE_TYPES };
          for (const [name, value] of Object.entries(values)) {
            const valid = await probe.prepare(world);
            const sent = { ...valid, body: withValueAt(valid.body ?? null, path, value) };
            const res = await send(label, probe, sent);
            note(field, name, flawOf(res, probe, field));
            if (res.status >= 300 || !(name in HOSTILE_TEXTS)) continue;
            if (NEVER_STORED_TEXTS.includes(name)) note(field, name, `took it: ${res.status}`);
            else note(field, name, await flawOfStored(probe, field, value as string, sent, res));
          }
        }

        for (const [name, text] of Object.entries(HOSTILE_TEXTS)) {
          for (const param of Object.keys(sample.params ?? {})) {
            const valid = await probe.prepare(world);
            const res = await send(label, probe, {
              ...valid,
              params: { ...valid.params, [param]: withoutSurrogates(text) },
            });
            note(`:${param}`, name, flawOf(res, probe));
            if (res.status < 300) note(`:${param}`, name, `took it: ${res.status}`);
          }
          for (const cookie of Object.keys(sample.cookies ?? {})) {
            const valid = await probe.prepare(world);
            const value = encodeURIComponent(withoutSurrogates(text));
            const res = await send(label, probe, { ...valid, cookies: { [cookie]: value } });
            note(cookie, name, flawOf(res, probe));
            if (res.status < 300 && fieldEntryOf(probe.harmless, cookie) === undefined) {
              note(cookie, name, `took it: ${res.status}`);
            }
          }
        }

        for (const [name, raw] of Object.entries(HOSTILE_BODIES)) {
          const valid = await probe.prepare(world);
          const res = await send(label, probe, valid, raw);
          note('body', name, flawOf(res, probe));
          if (res.status < 300 && valid.body !== undefined) note('body', name, 'took it');
        }
        const overCap = await statusOfOverCap(label, probe, await probe.prepare(world));
        if (overCap !== '413') note('body', 'over the cap', `answered ${overCap}`);
        for (const [field, cap] of Object.entries(probe.caps ?? {})) {
          note(field, 'over its cap', await flawOfCap(label, probe, field, cap));
        }

        noteValid('after', await send(label, probe, await probe.prepare(world)));
        if ('polluted' in {}) flaws.push('Object.prototype was changed');
        const after = await world.rows();
        for (const [row, hash] of before) {
          if (after.get(row) !== hash)
            flaws.push(`changed or deleted a row it was not sent for: ${row}`);
        }
        expect(leaks).toEqual([]);
        expect(flaws).toEqual([]);
      },
      ROUTE_TIMEOUT_MS,
    );
  });
});
