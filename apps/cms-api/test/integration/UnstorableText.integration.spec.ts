import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';

import { BODY_LIMITS } from '../../src/common/constants/Http.constants';
import { migrateCore } from '../fixtures/CoreDb.fixture';
import { dbEnvOf, devEnv, TEST_ADMIN_ORIGIN } from '../fixtures/Env.fixture';
import { startPostgres, type TestPostgres } from '../fixtures/Postgres.fixture';
import { createTestApp } from '../fixtures/TestApp.fixture';

const LOGIN = '/api/v1/auth/login';
const ACCOUNTS = '/api/v1/accounts';
const BULK_CREATE = '/api/v1/documents/collection/article/bulk/create';
const GRAPHQL = '/api/v1/graphql';
const INVALID_CODE = 'ACCESS_INVALID_REQUEST';
const NUL = '\u0000';
const LONE_SURROGATE = '\ud800';
const SECRET = 'do-not-echo';

interface ErrorBody {
  errorCode: string;
  requestId: string;
  details?: { issues: { path: string[]; message: string }[] };
}
interface GraphqlErrorBody {
  data?: unknown;
  errors: { extensions: { code: string; requestId: string; details?: ErrorBody['details'] } }[];
}

/** No request here carries credentials, so a 400 on a signed-in route shows the check runs before the guards. */
describe('characters the database cannot hold (D28 point 3; Postgres 17 via Testcontainers)', () => {
  let postgres: TestPostgres;
  let app: NestExpressApplication;

  beforeAll(async () => {
    postgres = await startPostgres();
    await migrateCore(postgres.getConnectionUri());
    app = await createTestApp(
      devEnv({ ...dbEnvOf(postgres.getConnectionUri()), ADMIN_ORIGIN: TEST_ADMIN_ORIGIN }),
    );
  });

  afterAll(async () => {
    await app?.close();
    await postgres?.stop();
  });

  const http = () => request(app.getHttpServer());
  const post = (path: string, json: string) =>
    http().post(path).set('Content-Type', 'application/json').send(json);

  /** What a refusal says; `refusedAt` is the same for the expected place. */
  const refusalOf = (res: request.Response) => {
    const body = res.body as ErrorBody;
    return {
      status: res.status,
      code: body.errorCode,
      paths: body.details?.issues.map((issue) => issue.path),
      hasRequestId: body.requestId === res.headers['x-request-id'],
      isEchoed: res.text.includes(SECRET),
    };
  };
  const refusedAt = (...path: string[]) => ({
    status: 400,
    code: INVALID_CODE,
    paths: [path],
    hasRequestId: true,
    isEchoed: false,
  });

  describe.each([
    ['U+0000', NUL],
    ['a lone surrogate', LONE_SURROGATE],
  ])('%s', (_name, character) => {
    const bad = `${SECRET}${character}`;

    it.each([
      ['a public route', LOGIN, { email: bad }, ['email']],
      ['a signed-in route', ACCOUNTS, { a: [{ b: bad }] }, ['a', '0', 'b']],
      ['an object key', ACCOUNTS, { a: { [bad]: 1 } }, ['a']],
      ['a bulk body', BULK_CREATE, { items: [{ title: bad }] }, ['items', '0', 'title']],
    ])('is refused in %s', async (_case, path, body, issuePath) => {
      expect(refusalOf(await post(path, JSON.stringify(body)))).toEqual(refusedAt(...issuePath));
    });

    it.each([
      ['the query text', { query: `{ a } # ${bad}` }, ['query']],
      ['a variable', { query: '{ a }', variables: { f: { eq: bad } } }, ['variables', 'f', 'eq']],
    ])('is refused in GraphQL: %s', async (_case, body, issuePath) => {
      const res = await post(GRAPHQL, JSON.stringify(body));
      const answer = res.body as GraphqlErrorBody;
      expect(res.status).toBe(400);
      expect(answer).not.toHaveProperty('data');
      expect(answer.errors).toHaveLength(1);
      expect(answer.errors[0]?.extensions.requestId).toBe(res.headers['x-request-id']);
      expect(res.text).not.toContain(SECRET);
      expect(answer.errors[0]?.extensions.code).toBe(INVALID_CODE);
      expect(answer.errors[0]?.extensions.details?.issues[0]?.path).toEqual(issuePath);
    });
  });

  it('refuses U+0000 in the query string, the path and a form body', async () => {
    expect(refusalOf(await http().get(`${ACCOUNTS}?search=${SECRET}%00`))).toEqual(
      refusedAt('search'),
    );
    expect(refusalOf(await http().get(`${ACCOUNTS}?a=1&a=%00`))).toEqual(refusedAt('a', '1'));
    expect(refusalOf(await http().get(`${ACCOUNTS}/${SECRET}%00`))).toEqual(refusedAt());
    expect(refusalOf(await http().post(LOGIN).type('form').send(`email=${SECRET}%00`))).toEqual(
      refusedAt('email'),
    );
  });

  it('answers an undecodable path or query without a 500', async () => {
    for (const text of ['%ED%A0%80', '%zz']) {
      expect((await http().get(`${ACCOUNTS}/${text}`)).status).toBeLessThan(500);
      expect((await http().get(`${ACCOUNTS}?a=${text}`)).status).toBeLessThan(500);
    }
  });

  it('lets the admin app read the refusal', async () => {
    const res = await post(ACCOUNTS, JSON.stringify({ a: NUL })).set('Origin', TEST_ADMIN_ORIGIN);
    expect(res.status).toBe(400);
    expect(res.headers['access-control-allow-origin']).toBe(TEST_ADMIN_ORIGIN);
  });

  it('lets a valid surrogate pair through to the route', async () => {
    expect((await post(ACCOUNTS, JSON.stringify({ '😀': '😀' }))).status).toBe(401);
    expect((await http().get(`${ACCOUNTS}?a=${encodeURIComponent('😀')}`)).status).toBe(401);
  });

  it.each([
    [LOGIN, BODY_LIMITS.PUBLIC_MAX_BYTES],
    ['/api/v1/setup/owner', BODY_LIMITS.PUBLIC_MAX_BYTES],
    [ACCOUNTS, BODY_LIMITS.SIGNED_IN_MAX_BYTES],
    [GRAPHQL, 32 * 1024],
    [BULK_CREATE, 1024 * 1024],
  ])('answers a body of nested arrays at the cap of %s without a 500', async (path, maxBytes) => {
    const nested = '['.repeat(maxBytes / 2) + ']'.repeat(maxBytes / 2);
    const res = await post(path, nested);
    expect(res.status).toBeGreaterThanOrEqual(400);
    expect(res.status).toBeLessThan(500);
    expect(res.status).not.toBe(413);
  });
});
