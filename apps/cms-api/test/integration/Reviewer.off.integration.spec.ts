import type { NestExpressApplication } from '@nestjs/platform-express';
import request from 'supertest';

import {
  openPrisma,
  type PrismaHandle,
} from '../../src/infrastructure/database/PrismaClient.adapter';
import { hashPassword } from '../../src/modules/identity/application/account/Password.service';
import { AccessTokenService } from '../../src/modules/identity/application/session/AccessToken.service';
import { seedRolePermissions, seedSystemRoles } from '../fixtures/Access.fixture';
import { createCoreTemplate } from '../fixtures/CoreDb.fixture';
import { COLLECTION_DOCUMENTS } from '../fixtures/DocumentRoutes.fixture';
import {
  dbEnvOf,
  devEnv,
  TEST_ADMIN_ORIGIN,
  TEST_JWT_KID,
  TEST_SECRET_32_BYTES,
  TEST_WEB_ORIGIN,
} from '../fixtures/Env.fixture';
import { startPostgres, type TestPostgres } from '../fixtures/Postgres.fixture';
import { createTestApp } from '../fixtures/TestApp.fixture';

const PASSWORD = 'correct horse battery staple';
const REVIEWER = '/api/v1/reviewer';
const STACK_OWNER_LOGIN_EMAIL = 'rvoff-owner@example.test';
const GRAPHQL = '/api/v1/graphql';
const FEATURE_OFF_CODE = 'REVIEWER_FEATURE_OFF';
const SESSION_BODY = {
  visitorRole: 'recruiter',
  note: '<p>hello</p>',
  turnstileToken: 'token',
};

describe('reviewer routes with REVIEWER_FEATURE_ENABLED=false (ADR 0014; Postgres via Testcontainers)', () => {
  let postgres: TestPostgres;
  let app: NestExpressApplication;
  let db: PrismaHandle;
  let ownerToken: string;

  beforeAll(async () => {
    postgres = await startPostgres();
    const template = await createCoreTemplate(postgres.getConnectionUri());
    const databaseUrl = await template.fresh();
    db = openPrisma(databaseUrl);
    await seedSystemRoles(db.prisma);
    await seedRolePermissions(db.prisma);
    app = await createTestApp(
      devEnv({
        ...dbEnvOf(databaseUrl),
        JWT_ACCESS_SECRET: TEST_SECRET_32_BYTES,
        JWT_ACCESS_KID: TEST_JWT_KID,
        OTP_PEPPER: TEST_SECRET_32_BYTES,
        ADMIN_ORIGIN: TEST_ADMIN_ORIGIN,
        WEB_ORIGIN: TEST_WEB_ORIGIN,
        TRUST_PROXY_HOPS: '1',
        REVIEWER_FEATURE_ENABLED: 'false',
      }),
    );
    await db.prisma.account.create({
      data: {
        email: STACK_OWNER_LOGIN_EMAIL,
        displayName: 'Owner',
        passwordHash: await hashPassword(PASSWORD),
        status: 'active',
        role: { connect: { slug: 'owner' } },
      },
    });
    const login = await http()
      .post('/api/v1/auth/login')
      .send({ email: STACK_OWNER_LOGIN_EMAIL, password: PASSWORD });
    ownerToken = (login.body as { accessToken: string }).accessToken;
  });

  afterAll(async () => {
    await app?.close();
    await db?.close();
    await postgres?.stop();
  });

  const http = () => request(app.getHttpServer());
  const asOwner = () => ({ Authorization: `Bearer ${ownerToken}` });

  const FEATURE_OFF_ANSWER = { status: 404, errorCode: FEATURE_OFF_CODE };
  const answerOf = (res: request.Response) => ({
    status: res.status,
    errorCode: (res.body as { errorCode?: string }).errorCode,
  });

  it('answers the two public routes 404 REVIEWER_FEATURE_OFF', async () => {
    expect(answerOf(await http().get(`${REVIEWER}/status`))).toEqual(FEATURE_OFF_ANSWER);
    expect(answerOf(await http().post(`${REVIEWER}/sessions`).send(SESSION_BODY))).toEqual(
      FEATURE_OFF_ANSWER,
    );
  });

  it('answers the owner routes 404 REVIEWER_FEATURE_OFF, signed in or not', async () => {
    expect(answerOf(await http().get(`${REVIEWER}/sessions`))).toEqual(FEATURE_OFF_ANSWER);
    expect(answerOf(await http().put(`${REVIEWER}/settings`).send({ enabled: true }))).toEqual(
      FEATURE_OFF_ANSWER,
    );

    expect(answerOf(await http().get(`${REVIEWER}/sessions`).set(asOwner()))).toEqual(
      FEATURE_OFF_ANSWER,
    );
    expect(
      answerOf(await http().put(`${REVIEWER}/settings`).set(asOwner()).send({ enabled: true })),
    ).toEqual(FEATURE_OFF_ANSWER);
  });

  it('answers the pass routes 404 REVIEWER_FEATURE_OFF without a cookie or a write', async () => {
    const token = await http().post(`${REVIEWER}/pass/token`);
    const leave = await http().delete(`${REVIEWER}/pass`);
    expect(answerOf(token)).toEqual(FEATURE_OFF_ANSWER);
    expect(answerOf(leave)).toEqual(FEATURE_OFF_ANSWER);
    expect(token.headers['set-cookie']).toBeUndefined();
    expect(leave.headers['set-cookie']).toBeUndefined();
    expect(await db.prisma.reviewerSession.count()).toBe(0);
  });

  it('writes no settings row and no reviewer session', async () => {
    expect(await db.prisma.reviewerSession.count()).toBe(0);
    expect(
      await db.prisma.appSetting.count({
        where: { key: { startsWith: 'reviewer' } },
      }),
    ).toBe(0);
  });

  describe('a reviewer token created before the switch went off', () => {
    let reviewerHeader: { Authorization: string };

    beforeAll(async () => {
      const account = await db.prisma.account.create({
        data: {
          email: 'rvoff-reviewer@example.test',
          displayName: 'Reviewer',
          status: 'active',
          role: { connect: { slug: 'reviewer' } },
          reviewerSessions: {
            create: {
              visitorRole: 'Recruiter',
              ipHmac: 'ip-hmac',
              expiresAt: new Date(Date.now() + 60 * 60 * 1000),
            },
          },
        },
        include: { role: true },
      });
      const token = app.get(AccessTokenService).signReviewerSessionToken({
        sub: account.documentId,
        tv: account.tokenVersion,
        pv: account.role.policyVersion,
      });
      reviewerHeader = { Authorization: `Bearer ${token}` };
    });

    it('gets 401 on a REST read', async () => {
      const res = await http().get(`${COLLECTION_DOCUMENTS}/article`).set(reviewerHeader);
      expect(res.status).toBe(401);
    });

    it('gets 401 on a GraphQL read', async () => {
      const res = await http().post(GRAPHQL).set(reviewerHeader).send({ query: '{ __typename }' });
      expect(res.status).toBe(401);
    });
  });
});
