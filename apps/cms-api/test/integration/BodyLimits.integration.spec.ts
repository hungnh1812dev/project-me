import { Agent, request as httpRequest } from 'node:http';
import { connect, type AddressInfo } from 'node:net';
import { gzipSync } from 'node:zlib';

import type { NestExpressApplication } from '@nestjs/platform-express';

import { PUBLIC_BODY_LIMIT_MOUNT_PATHS } from '../../src/App.setup';
import { BODY_LIMITS } from '../../src/common/constants/Http.constants';
import { HttpExceptionFilter } from '../../src/common/filters/HttpException.filter';
import { sendContinueWhenBodyIsRead } from '../../src/common/middleware/ByteLimit.rules';
import { DOCUMENT_BODY_LIMIT_MOUNT_PATHS } from '../../src/modules/documents';
import { DOCUMENT_WRITE_LIMITS } from '../../src/modules/documents/domain/Documents.constants';
import { dbEnvOf, devEnv } from '../fixtures/Env.fixture';
import { startPostgres, type TestPostgres } from '../fixtures/Postgres.fixture';
import { createTestApp } from '../fixtures/TestApp.fixture';

const JSON_TYPE = 'application/json';
const FORM_TYPE = 'application/x-www-form-urlencoded';
const LOGIN = '/api/v1/auth/login';
const SIGNED_IN_ROUTE = '/api/v1/accounts';
/** How long an unfinished request waits for an answer before the test gives up on it. */
const UNFINISHED_BODY_WAIT_MS = 2_000;
const TOO_LARGE = { statusCode: 413, errorCode: 'PAYLOAD_TOO_LARGE' };

/** A JSON object of exactly `bytes` bytes. */
function jsonOf(bytes: number): string {
  const frame = JSON.stringify({ pad: '' }).length;
  return JSON.stringify({ pad: 'a'.repeat(bytes - frame) });
}

interface Answer {
  status: number;
  headers: Record<string, unknown>;
  body: Record<string, unknown>;
}

describe('request body limits (D28 point 2; Postgres 17 via Testcontainers)', () => {
  let postgres: TestPostgres;
  let app: NestExpressApplication;
  let port: number;
  let handled: jest.SpyInstance;

  beforeAll(async () => {
    // Nest binds the filter when the app starts.
    handled = jest.spyOn(HttpExceptionFilter.prototype, 'catch');
    postgres = await startPostgres();
    app = await createTestApp(devEnv({ ...dbEnvOf(postgres.getConnectionUri()) }));
    // As `Bootstrap.setup.ts` does.
    sendContinueWhenBodyIsRead(app.getHttpServer());
    await app.listen(0, '127.0.0.1');
    port = (app.getHttpServer().address() as AddressInfo).port;
  });

  afterAll(async () => {
    handled.mockRestore();
    await app?.close();
    await postgres?.stop();
  });

  /** One raw request; `isChunked` leaves out the declared length. */
  function send(
    path: string,
    content: string | Buffer,
    headers: Record<string, string> = {},
    isChunked = false,
    agent: Agent | false = false,
  ): Promise<Answer> {
    const body = Buffer.from(content);
    return new Promise((resolve, reject) => {
      const req = httpRequest(
        {
          port,
          host: '127.0.0.1',
          method: 'POST',
          path,
          agent,
          headers: {
            'content-type': JSON_TYPE,
            ...(!isChunked && { 'content-length': String(body.length) }),
            ...headers,
          },
        },
        (res) => {
          const chunks: Buffer[] = [];
          res.on('data', (chunk: Buffer) => chunks.push(chunk));
          res.on('end', () =>
            resolve({
              status: res.statusCode ?? 0,
              headers: res.headers,
              body: JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}') as Answer['body'],
            }),
          );
        },
      );
      req.on('error', reject);
      const firstChunkEnd = isChunked ? 1 : 0;
      if (isChunked) req.write(body.subarray(0, firstChunkEnd));
      req.end(body.subarray(firstChunkEnd));
    });
  }

  const overPublic = jsonOf(BODY_LIMITS.PUBLIC_MAX_BYTES + 1);

  describe.each(PUBLIC_BODY_LIMIT_MOUNT_PATHS.map((path) => [path]))('%s', (path) => {
    it('answers 413 in the shared error shape one byte over the public limit', async () => {
      const res = await send(path, overPublic);
      expect(res.body).toMatchObject(TOO_LARGE);
      expect(res.status).toBe(413);
      expect(res.body.requestId).toBe(res.headers['x-request-id']);
      expect(res.headers['x-content-type-options']).toBe('nosniff');
    });

    it('accepts a body exactly at the limit', async () => {
      const res = await send(path, jsonOf(BODY_LIMITS.PUBLIC_MAX_BYTES));
      expect(res.status).not.toBe(413);
    });
  });

  // On a listening server: a per-request test server closes while an over-long body is still being sent.
  describe.each(DOCUMENT_BODY_LIMIT_MOUNT_PATHS.map((path) => [`${path}/article`]))(
    'a document write to %s',
    (path) => {
      it('is refused one byte over its own limit and read exactly at it', async () => {
        const over = await send(path, jsonOf(DOCUMENT_WRITE_LIMITS.MAX_BODY_BYTES + 1));
        expect(over.status).toBe(413);
        expect(over.body).toMatchObject(TOO_LARGE);
        const atLimit = await send(path, jsonOf(DOCUMENT_WRITE_LIMITS.MAX_BODY_BYTES));
        expect(atLimit.status).not.toBe(413);
      });
    },
  );

  it.each([
    ['an Authorization header', LOGIN, { authorization: 'Bearer not-a-token' }],
    ['another letter case', '/api/v1/AUTH/Login', {}],
    ['a trailing slash', `${LOGIN}/`, {}],
    ['a query string', `${LOGIN}?a=1`, {}],
  ])('is not lifted by %s', async (_name, path, headers) => {
    expect((await send(path, overPublic, headers)).status).toBe(413);
  });

  it('counts a chunked body as it arrives', async () => {
    const res = await send(LOGIN, overPublic, {}, true);
    expect(res.status).toBe(413);
  });

  it('counts a compressed body after inflating it', async () => {
    const packed = gzipSync(overPublic);
    expect(packed.length).toBeLessThan(BODY_LIMITS.PUBLIC_MAX_BYTES);
    expect((await send(LOGIN, packed, { 'content-encoding': 'gzip' })).status).toBe(413);
  });

  it('holds for a form-encoded body too', async () => {
    const form = (bytes: number) => `a=${'b'.repeat(bytes - 2)}`;
    const type = { 'content-type': FORM_TYPE };
    expect((await send(LOGIN, form(BODY_LIMITS.PUBLIC_MAX_BYTES + 1), type)).status).toBe(413);
    expect(
      (await send(SIGNED_IN_ROUTE, form(BODY_LIMITS.SIGNED_IN_MAX_BYTES + 1), type)).status,
    ).toBe(413);
  });

  /** Sends the head and a first part only, and resolves with what the server says while the body is still open. */
  function answerToUnfinished(head: readonly string[], firstPart: string): Promise<string> {
    return new Promise((resolve, reject) => {
      const socket = connect(port, '127.0.0.1');
      let received = '';
      const finish = () => {
        clearTimeout(timer);
        socket.destroy();
        resolve(received);
      };
      const timer = setTimeout(finish, UNFINISHED_BODY_WAIT_MS);
      socket.on('error', reject);
      socket.on('data', (chunk: Buffer) => {
        received += chunk.toString('utf8');
        if (received.includes('requestId')) finish();
      });
      socket.write(
        [...head, 'Host: test', `Content-Type: ${JSON_TYPE}`, '', firstPart].join('\r\n'),
      );
    });
  }

  describe.each([
    ['public', LOGIN, BODY_LIMITS.PUBLIC_MAX_BYTES],
    ['signed-in', SIGNED_IN_ROUTE, BODY_LIMITS.SIGNED_IN_MAX_BYTES],
  ])('a body still being sent to a %s route', (_name, path, limit) => {
    it('is refused from its declared length, and never invited', async () => {
      const answer = await answerToUnfinished(
        [`POST ${path} HTTP/1.1`, `Content-Length: ${limit + 1}`, 'Expect: 100-continue'],
        '',
      );
      expect(answer).toMatch(/^HTTP\/1\.1 413 /);
      expect(answer).not.toContain('100 Continue');
    });

    it('is refused as soon as its chunks pass the limit', async () => {
      const part = 'a'.repeat(limit + 1);
      const answer = await answerToUnfinished(
        [`POST ${path} HTTP/1.1`, 'Transfer-Encoding: chunked'],
        `${part.length.toString(16)}\r\n${part}\r\n`,
      );
      expect(answer).toMatch(/^HTTP\/1\.1 413 /);
    });
  });

  it.each([
    ['public', LOGIN, BODY_LIMITS.PUBLIC_MAX_BYTES],
    ['signed-in', SIGNED_IN_ROUTE, BODY_LIMITS.SIGNED_IN_MAX_BYTES],
    ['GraphQL', '/api/v1/graphql', 32 * 1024],
  ])(
    'handles nothing twice when the client of a %s route leaves after the 413',
    async (_name, path, limit) => {
      handled.mockClear();
      const part = 'a'.repeat(limit + 1);
      const answer = await answerToUnfinished(
        [`POST ${path} HTTP/1.1`, 'Transfer-Encoding: chunked'],
        `${part.length.toString(16)}\r\n${part}\r\n`,
      );
      expect(answer).toMatch(/^HTTP\/1\.1 413 /);
      await new Promise((resolve) => setTimeout(resolve, 200));
      expect(handled).not.toHaveBeenCalled();
    },
  );

  it('leaves a kept-alive connection usable after a refused body', async () => {
    const agent = new Agent({ keepAlive: true, maxSockets: 1 });
    try {
      expect((await send(LOGIN, overPublic, {}, false, agent)).status).toBe(413);
      expect((await send(SIGNED_IN_ROUTE, '{}', {}, false, agent)).status).toBe(401);
    } finally {
      agent.destroy();
    }
  });

  it('answers a form body with too many or too deep fields as a client error', async () => {
    const type = { 'content-type': FORM_TYPE };
    expect((await send(LOGIN, 'a=1&'.repeat(1_500), type)).status).toBe(413);
    expect((await send(LOGIN, `a${'[b]'.repeat(40)}=1`, type)).status).toBe(400);
  });

  it('keeps the larger limit on a signed-in route', async () => {
    expect((await send(SIGNED_IN_ROUTE, overPublic)).status).toBe(401);
    expect((await send(SIGNED_IN_ROUTE, jsonOf(BODY_LIMITS.SIGNED_IN_MAX_BYTES))).status).toBe(401);
    expect((await send(SIGNED_IN_ROUTE, jsonOf(BODY_LIMITS.SIGNED_IN_MAX_BYTES + 1))).status).toBe(
      413,
    );
  });
});
