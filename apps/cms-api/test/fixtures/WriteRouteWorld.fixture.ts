import { randomUUID } from 'node:crypto';
import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import type { NestExpressApplication } from '@nestjs/platform-express';
import { generate } from 'otplib';
import { Client } from 'pg';
import request from 'supertest';

import { RATE_LIMIT_STORE, type RateLimitStore } from '../../src/common/rate-limit/RateLimit.store';
import { Clock } from '../../src/common/time/Clock.service';
import {
  openPrisma,
  type PrismaHandle,
} from '../../src/infrastructure/database/PrismaClient.adapter';
import { BACKUP_STORAGE } from '../../src/modules/backups';
import { FsContentFolder } from '../../src/modules/content-engine/adapters/ContentFolder.adapter';
import { CONTENT_FOLDER } from '../../src/modules/content-engine/application/ContentEngine.port';
import { ContentRegistry } from '../../src/modules/content-engine/application/ContentRegistry.service';
import { ContentTypeRegistry } from '../../src/modules/content-engine/domain/ContentTypeRegistry.entity';
import {
  emptySnapshot,
  planMigration,
} from '../../src/modules/content-engine/domain/SqlGenerator.rules';
import { printSchemaFile } from '../../src/modules/graphql/cli/PrintSchema.command';
import { TURNSTILE_VERIFIER } from '../../src/modules/human-check';
import { hashPassword } from '../../src/modules/identity/application/account/Password.service';
import { OwnerSetupService } from '../../src/modules/identity/application/owner-setup/OwnerSetup.service';
import { OtpService } from '../../src/modules/identity/application/two-factor/Otp.service';
import { TwoFactorChallengeStore } from '../../src/modules/identity/application/two-factor/TwoFactorChallenge.store';
import { REFRESH_COOKIE } from '../../src/modules/identity/http/IdentityHttp.constants';
import { REVIEWER_PASS_COOKIE } from '../../src/modules/reviewer/domain/Reviewer.constants';
import { ARTICLE_DEFINITION, seedRolePermissions, seedSystemRoles } from './Access.fixture';
import { FROZEN_CONTENT_PATHS } from './ContentRegistry.fixture';
import { createCoreTemplate } from './CoreDb.fixture';
import {
  dbEnvOf,
  devEnv,
  TEST_ADMIN_ORIGIN,
  TEST_BACKUP_ENV,
  TEST_JWT_KID,
  TEST_SECRET_32_BYTES,
  TEST_TOTP_ENC_KID,
  TEST_WEB_ORIGIN,
} from './Env.fixture';
import { startPostgres, type TestPostgres } from './Postgres.fixture';
import { createTestApp } from './TestApp.fixture';

export const PASSWORD = 'correct horse battery staple';
export const SETUP_TOKEN = 'probe-setup-token-0123456789abcdef';
export const BACKUP_KEY = 'postgres/daily/abyss-20261027T020000Z.dump.age';
export const COLLECTION_SLUG = 'article';
export const SINGLE_SLUG = 'probe-settings';
const SINGLE_TABLE = 'probe_settings';
/** Longer than a TOTP step, so every code is a new one. */
const CLOCK_STEP_MS = 60_000;
const SIGNED_URL = 'https://account.r2.example.test/signed';

const SINGLE_DEFINITION = {
  slug: SINGLE_SLUG,
  displayName: 'Probe settings',
  kind: 'single',
  draftAndPublish: true,
  fields: [{ name: 'title', type: 'string' }],
} as const;

interface StoredDocument {
  documentId: string;
  version: number;
}

/** Tables whose rows no probe may touch but its own, which it makes after the first look. Signing in changes the owner, and taking a reviewer seat locks the reviewer role by an update. The app itself deletes expired reviewers, which also clears `actor_id` of their audit rows. */
const GUARDED_ROWS = {
  accounts: `role_slug not in ('owner', 'reviewer')`,
  roles: `slug <> 'reviewer'`,
  permissions: 'true',
  api_tokens: 'true',
  file_library: 'true',
  audit_logs: 'true',
  'content.article': 'true',
};

const BACKUP_OBJECT = { key: BACKUP_KEY, sizeBytes: 2_048 };
const backupStorage = {
  list: () => Promise.resolve([BACKUP_OBJECT]),
  find: (key: string) => Promise.resolve(key === BACKUP_KEY ? BACKUP_OBJECT : null),
  createDownloadUrl: () => Promise.resolve(SIGNED_URL),
};
const verifier = { isConfigured: true, verify: () => Promise.resolve('passed' as const) };

/** Two running apps with every feature on, and makers for the valid target each write route needs. */
export class WriteRouteWorld {
  private clockOffset = 0;
  private ownerTotpSecret = '';
  private ownerEmail = '';
  ownerToken = '';
  private constructor(
    private readonly postgres: TestPostgres,
    readonly app: NestExpressApplication,
    readonly db: PrismaHandle,
    private readonly content: Client,
    /** An install without an owner: the only place the setup route is open. */
    readonly setupApp: NestExpressApplication,
    private readonly setupDb: PrismaHandle,
    private readonly contentDir: string,
    private readonly passwordHash: string,
  ) {}

  static async start(): Promise<WriteRouteWorld> {
    const postgres = await startPostgres();
    const template = await createCoreTemplate(postgres.getConnectionUri());
    const [mainUrl, setupUrl] = [await template.fresh(), await template.fresh()];
    const [db, setupDb] = [openPrisma(mainUrl), openPrisma(setupUrl)];
    for (const { prisma } of [db, setupDb]) {
      await seedSystemRoles(prisma);
      await seedRolePermissions(prisma);
    }
    const registry = ContentTypeRegistry.fromDefinitions([ARTICLE_DEFINITION, SINGLE_DEFINITION]);
    const content = new Client({ connectionString: mainUrl });
    await content.connect();
    const definitions = registry.slugs().map((slug) => registry.resolve(slug).definition);
    await content.query(planMigration(emptySnapshot(), definitions).statements.join('\n'));

    const contentDir = await mkdtemp(join(tmpdir(), 'abyss-write-probes-'));
    await cp(FROZEN_CONTENT_PATHS.schemasDir, join(contentDir, 'schemas'), { recursive: true });
    await cp(FROZEN_CONTENT_PATHS.migrationsDir, join(contentDir, 'migrations'), {
      recursive: true,
    });
    await printSchemaFile({
      schemasDir: join(contentDir, 'schemas'),
      sdlFile: join(contentDir, 'schema.graphql'),
      shouldCheckOnly: false,
    });
    const overrides = [
      { token: ContentRegistry, value: { registry: () => Promise.resolve(registry) } },
      { token: TURNSTILE_VERIFIER, value: verifier },
      { token: BACKUP_STORAGE, value: backupStorage },
      { token: CONTENT_FOLDER, value: new FsContentFolder(contentDir) },
    ];
    const launch = (url: string, extra: Record<string, string> = {}) =>
      createTestApp(
        devEnv({
          ...dbEnvOf(url),
          ...TEST_BACKUP_ENV,
          JWT_ACCESS_SECRET: TEST_SECRET_32_BYTES,
          JWT_ACCESS_KID: TEST_JWT_KID,
          OTP_PEPPER: TEST_SECRET_32_BYTES,
          TOTP_ENC_KEY: TEST_SECRET_32_BYTES,
          TOTP_ENC_KID: TEST_TOTP_ENC_KID,
          ADMIN_ORIGIN: TEST_ADMIN_ORIGIN,
          WEB_ORIGIN: TEST_WEB_ORIGIN,
          TRUST_PROXY_HOPS: '1',
          REVIEWER_FEATURE_ENABLED: 'true',
          SCHEMA_SAVE_ENABLED: 'true',
          ALLOW_LOGIN_RATE_LIMIT_OVERRIDE: 'smoke',
          ...extra,
        }),
        overrides,
      );
    // Passport keeps one JWT strategy per process, the last app's; only the main app signs in.
    const setupApp = await launch(setupUrl, { OWNER_SETUP_TOKEN: SETUP_TOKEN });
    const world = new WriteRouteWorld(
      postgres,
      await launch(mainUrl),
      db,
      content,
      setupApp,
      setupDb,
      contentDir,
      await hashPassword(PASSWORD),
    );
    // One listening server per app: supertest would open a new port for every request.
    for (const each of [world.app, setupApp]) await each.listen(0, '127.0.0.1');
    await world.signInOwner();
    return world;
  }

  async stop(): Promise<void> {
    await this.app.close();
    await this.setupApp.close();
    await this.content.end();
    await this.db.close();
    await this.setupDb.close();
    await this.postgres.stop();
    await rm(this.contentDir, { recursive: true, force: true });
  }

  /** Clears the limits, so no answer is a 429 that hides what the route does with the value. */
  async resetLimits(): Promise<void> {
    for (const app of [this.app, this.setupApp]) {
      await app.get<RateLimitStore>(RATE_LIMIT_STORE).reset();
      app.get(TwoFactorChallengeStore).clear();
    }
  }

  async account(
    status: 'active' | 'invited' | 'disabled' = 'active',
    roleSlug = 'editor',
  ): Promise<{ id: number; documentId: string; email: string }> {
    const email = `probe-${randomUUID()}@example.test`;
    return this.db.prisma.account.create({
      data: {
        email,
        displayName: 'Probe target',
        passwordHash: status === 'invited' ? null : this.passwordHash,
        status,
        role: { connect: { slug: roleSlug } },
      },
    });
  }

  private async signIn(email: string): Promise<request.Response> {
    await this.resetLimits();
    return request(this.app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password: PASSWORD });
  }

  async session(roleSlug = 'admin'): Promise<{ id: number; token: string; cookie: string }> {
    const { id, email } = await this.account('active', roleSlug);
    const res = await this.signIn(email);
    return {
      id,
      token: bodyOf<{ accessToken: string }>(res).accessToken,
      cookie: cookieValueOf(res, REFRESH_COOKIE.NAME),
    };
  }

  /** The token of a sign-in of the owner that waits for its second factor. */
  async ownerChallenge(): Promise<string> {
    return bodyOf<{ tempToken: string }>(await this.signIn(this.ownerEmail)).tempToken;
  }

  async ownerCode(): Promise<string> {
    return this.totpCode(this.ownerTotpSecret);
  }

  /** An account whose authenticator is set up but not yet on. */
  async pendingTotp(): Promise<{ token: string; code: () => Promise<string> }> {
    const { token } = await this.session();
    const secret = await this.setUpTotp(token);
    return { token, code: () => this.totpCode(secret) };
  }

  async enabledTotp(): Promise<{ token: string; code: () => Promise<string> }> {
    const pending = await this.pendingTotp();
    await this.enableTotp(pending.token, await pending.code());
    return pending;
  }

  otp(accountId: number, purpose: Parameters<OtpService['issue']>[1]): Promise<string> {
    return this.app.get(OtpService).issue(accountId, purpose);
  }

  async customRole(): Promise<string> {
    const name = `probe-${randomUUID()}`;
    const role = await this.db.prisma.role.create({ data: { slug: name, name, rank: 20 } });
    return role.documentId;
  }

  async roleId(slug: string): Promise<string> {
    return (await this.db.prisma.role.findUniqueOrThrow({ where: { slug } })).documentId;
  }

  async apiToken(): Promise<string> {
    const res = await this.asOwner('post', '/api/v1/api-tokens').send({
      name: 'probe',
      scope: { permissions: [{ subject: COLLECTION_SLUG, action: 'read' }] },
    });
    return bodyOf<{ id: string }>(res).id;
  }

  /** A document of the collection type; `publishedAndEdited` can be unpublished and discarded. */
  async article(state: 'draft' | 'publishedAndEdited' = 'draft'): Promise<StoredDocument> {
    const root = `/api/v1/documents/collection/${COLLECTION_SLUG}`;
    const res = await this.asOwner('post', root).send({ values: { title: 'First' } });
    const created = bodyOf<StoredDocument>(res);
    return state === 'draft'
      ? created
      : this.publishAndEdit(`${root}/${created.documentId}`, created);
  }

  async single(state: 'none' | 'draft' | 'publishedAndEdited'): Promise<StoredDocument> {
    await this.content.query(`delete from content.${SINGLE_TABLE}`);
    const root = `/api/v1/documents/single/${SINGLE_SLUG}`;
    if (state === 'none') return { documentId: '', version: 0 };
    const res = await this.asOwner('post', root).send({ values: { title: 'First' } });
    const created = bodyOf<StoredDocument>(res);
    return state === 'draft' ? created : this.publishAndEdit(root, created);
  }

  async reviewerPass(): Promise<string> {
    await this.db.prisma.reviewerSession.deleteMany();
    await this.asOwner('put', '/api/v1/reviewer/settings').send({ enabled: true });
    const res = await request(this.app.getHttpServer())
      .post('/api/v1/reviewer/sessions')
      .set('Origin', TEST_ADMIN_ORIGIN)
      .send({ visitorRole: 'recruiter', turnstileToken: 'token' });
    return cookieValueOf(res, REVIEWER_PASS_COOKIE.NAME);
  }

  async clearReviewerSeats(): Promise<void> {
    await this.db.prisma.reviewerSession.deleteMany();
    await this.asOwner('put', '/api/v1/reviewer/settings').send({ enabled: true });
  }

  async withoutSetupOwner(): Promise<void> {
    await this.setupDb.prisma.account.deleteMany();
    // The service remembers that it saw an owner.
    Object.assign(this.setupApp.get(OwnerSetupService), { closed: false });
  }

  async setupOwnerText(): Promise<string> {
    return JSON.stringify(
      await this.setupDb.prisma.account.findMany({ select: { displayName: true } }),
    );
  }

  async reviewerNotesText(): Promise<string> {
    return JSON.stringify(
      await this.db.prisma.reviewerSession.findMany({ select: { noteHtml: true } }),
    );
  }

  /** Every row of the guarded tables, by table and id, with the hash of its content. */
  async rows(): Promise<ReadonlyMap<string, string>> {
    const hashes = new Map<string, string>();
    for (const [table, where] of Object.entries(GUARDED_ROWS)) {
      const { rows } = await this.content.query<{ id: string; hash: string }>(
        `select id::text, md5((to_jsonb(t) - 'actor_id')::text) as hash from ${table} t where ${where}`,
      );
      for (const { id, hash } of rows) hashes.set(`${table} ${id}`, hash);
    }
    return hashes;
  }

  asOwner(method: 'post' | 'put' | 'get', path: string) {
    const agent = request(this.app.getHttpServer());
    return agent[method](path).set('Authorization', `Bearer ${this.ownerToken}`);
  }

  private async publishAndEdit(url: string, created: StoredDocument): Promise<StoredDocument> {
    await this.asOwner('post', `${url}/publish`).send({ expectedVersion: created.version });
    const edited = await this.asOwner('put', url).send({
      version: created.version,
      values: { title: 'Second' },
    });
    return bodyOf<StoredDocument>(edited);
  }

  private async signInOwner(): Promise<void> {
    const owner = await this.account('active', 'owner');
    this.ownerEmail = owner.email;
    await this.db.prisma.account.create({
      data: {
        email: 'bystander@example.test',
        displayName: 'Bystander',
        passwordHash: this.passwordHash,
        status: 'active',
        role: { connect: { slug: 'admin' } },
      },
    });
    for (const app of [this.app, this.setupApp]) {
      const clock = app.get(Clock);
      const realNow = clock.now.bind(clock);
      jest.spyOn(clock, 'now').mockImplementation(() => realNow() + this.clockOffset);
    }
    const res = await this.signIn(owner.email);
    this.ownerToken = bodyOf<{ accessToken: string }>(res).accessToken;
    const bystander = await this.asOwner(
      'post',
      `/api/v1/documents/collection/${COLLECTION_SLUG}`,
    ).send({ values: { title: 'Bystander' } });
    bodyOf(bystander);
    this.ownerTotpSecret = await this.setUpTotp(this.ownerToken);
    await this.enableTotp(this.ownerToken, await this.ownerCode());
  }

  private async totpCode(secret: string): Promise<string> {
    this.clockOffset += CLOCK_STEP_MS;
    return generate({ secret, epoch: Math.floor(this.app.get(Clock).now() / 1_000) });
  }

  private async setUpTotp(token: string): Promise<string> {
    const res = await request(this.app.getHttpServer())
      .post('/api/v1/auth/2fa/totp/setup')
      .set('Authorization', `Bearer ${token}`);
    return bodyOf<{ secret: string }>(res).secret;
  }

  private async enableTotp(token: string, code: string): Promise<void> {
    const res = await request(this.app.getHttpServer())
      .post('/api/v1/auth/2fa/enable')
      .set('Authorization', `Bearer ${token}`)
      .send({ method: 'totp', password: PASSWORD, code });
    bodyOf(res);
  }
}

/** The body of a preparing call; a failed one stops the probe instead of weakening it. */
function bodyOf<T>(res: request.Response): T {
  if (!res.ok) throw new Error(`a preparing call failed: ${res.status} ${res.text}`);
  return res.body as T;
}

function cookieValueOf(res: request.Response, name: string): string {
  const cookies = (res.headers['set-cookie'] ?? []) as unknown as string[];
  const found = cookies.find((cookie) => cookie.startsWith(`${name}=`));
  if (found === undefined) throw new Error(`no ${name} cookie: ${res.status} ${res.text}`);
  return found.slice(name.length + 1).split(';')[0] ?? '';
}
