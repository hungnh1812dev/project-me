import { randomUUID } from 'node:crypto';

import { CONDITION_LIMITS } from '../../src/modules/access/domain/Access.constants';
import { API_TOKEN } from '../../src/modules/access/domain/api-tokens/ApiToken.rules';
import { MANAGEMENT_LIMITS } from '../../src/modules/access/management/domain/AccessManagement.constants';
import { VALUE_CAPS } from '../../src/modules/content-engine/domain/field-types/ValueCaps.rules';
import { TURNSTILE_TOKEN_MAX_LENGTH } from '../../src/modules/human-check/domain/HumanCheck.rules';
import {
  EMAIL_MAX_LENGTH,
  OtpPurpose,
  OWNER_DISPLAY_NAME_MAX_LENGTH,
  PASSWORD_MAX_LENGTH,
  TWO_FACTOR_TEMP_TOKEN_MAX_LENGTH,
} from '../../src/modules/identity/domain/Identity.constants';
import { REFRESH_COOKIE } from '../../src/modules/identity/http/IdentityHttp.constants';
import { ALT_MAX_LENGTH } from '../../src/modules/media/domain/Media.constants';
import {
  REVIEWER_NOTE_LIMITS,
  REVIEWER_PASS_COOKIE,
} from '../../src/modules/reviewer/domain/Reviewer.constants';
import type { Json } from './HostileValues.fixture';
import { buildMediaFixtures, seedMediaFile } from './Media.fixture';
import {
  BACKUP_KEY,
  COLLECTION_SLUG,
  PASSWORD,
  SETUP_TOKEN,
  SINGLE_SLUG,
  type WriteRouteWorld,
} from './WriteRouteWorld.fixture';

/** One valid request. A probe changes one part of it at a time. */
export interface ProbeRequest {
  readonly params?: Readonly<Record<string, string>>;
  readonly body?: Json;
  /** Signed in as the owner unless another token, or null for none, is given. */
  readonly token?: string | null;
  readonly cookies?: Readonly<Record<string, string>>;
  /** Sent as multipart: `alt`, `fileName` and `contentType` come from the body. */
  readonly file?: Buffer;
}

export interface RouteProbe {
  readonly prepare: (world: WriteRouteWorld) => Promise<ProbeRequest>;
  /** Fields that may keep a hostile text, each with where the stored text can be read. */
  readonly stores?: Readonly<Record<string, 'answer' | ReadBack>>;
  /** Fields whose value is not kept, with the reason a hostile text may be answered with 2xx. */
  readonly harmless?: Readonly<Record<string, string>>;
  /** Fields a refusal may name, with the reason. */
  readonly named?: Readonly<Record<string, string>>;
  /** Longest text of a field: one more is refused, and not for the reason the longest is (if it is at all). */
  readonly caps?: Readonly<Record<string, Cap>>;
  readonly usesSetupApp?: true;
  readonly errorShape?: 'graphql';
}

export interface Cap {
  readonly max: number;
  /** A text of that length which passes every other check of the field. */
  readonly textOf?: (length: number) => string;
}

/** The JSON of the resource after the write. */
export type ReadBack = (
  world: WriteRouteWorld,
  sent: ProbeRequest,
  answer: Json,
) => Promise<string>;

const HUMAN_CHECK = 'read by the human check guard, which these tests pass';
const NAMED_IN_SCHEMA =
  'an issue names the slug or field it is about, which is its place; owner only (CM-3, SB-15)';
const COLLECTION = `/documents/collection/:slug`;
const SINGLE = `/documents/single/:slug`;
const ARTICLE_URL = `/api/v1/documents/collection/${COLLECTION_SLUG}`;
const SINGLE_URL = `/api/v1/documents/single/${SINGLE_SLUG}`;

const uniqueName = () => `probe-${randomUUID()}`;
const uniqueEmail = () => `${uniqueName()}@example.test`;

const emailCap: Cap = {
  max: EMAIL_MAX_LENGTH,
  textOf: (length) => uniqueEmail().padStart(length, 'x'),
};
const passwordCap: Cap = { max: PASSWORD_MAX_LENGTH };
const humanCheckCap: Cap = { max: TURNSTILE_TOKEN_MAX_LENGTH };
const displayNameCap: Cap = { max: MANAGEMENT_LIMITS.DISPLAY_NAME_MAX_LENGTH };
const roleNameCap: Cap = { max: MANAGEMENT_LIMITS.ROLE_NAME_MAX_LENGTH };
const articleCaps = {
  'values.title': { max: VALUE_CAPS.stringMaxLength },
  'components.reference.0.values.name': { max: VALUE_CAPS.stringMaxLength },
};

const draftOf =
  (url: (sent: ProbeRequest, answer: Json) => string): ReadBack =>
  async (world, sent, answer) =>
    (await world.asOwner('get', `${url(sent, answer)}?status=draft`)).text;
const createdArticle = draftOf(
  (_sent, answer) => `${ARTICLE_URL}/${(answer as { documentId: string }).documentId}`,
);
const updatedArticle = draftOf((sent) => `${ARTICLE_URL}/${sent.params?.documentId}`);
const singleDocument = draftOf(() => SINGLE_URL);

const articleValues = {
  title: 'Title',
  body: '<p>Body</p>',
  priority: 3,
  score: '1.5',
  featured: true,
  releaseDate: '2027-01-01',
  releasedAt: '2027-01-01T00:00:00.000Z',
  meta: { note: 'json' },
};
const articleTree = {
  values: articleValues,
  components: { reference: [{ values: { name: 'Ann', phone: '1' } }] },
};
const storesOfArticle = (readBack: ReadBack) => ({
  'values.title': readBack,
  'values.body': readBack,
  'values.meta': readBack,
  'values.meta.note': readBack,
  'components.reference.0.values.name': readBack,
  'components.reference.0.values.phone': readBack,
});

const slug = COLLECTION_SLUG;
const articleAction =
  (state: 'draft' | 'publishedAndEdited', bodyOf?: (version: number) => Json) =>
  async (world: WriteRouteWorld): Promise<ProbeRequest> => {
    const { documentId, version } = await world.article(state);
    return { params: { slug, documentId }, ...(bodyOf ? { body: bodyOf(version) } : {}) };
  };
const singleAction =
  (state: 'none' | 'draft' | 'publishedAndEdited', bodyOf?: (version: number) => Json) =>
  async (world: WriteRouteWorld): Promise<ProbeRequest> => {
    const { version } = await world.single(state);
    return { params: { slug: SINGLE_SLUG }, ...(bodyOf ? { body: bodyOf(version) } : {}) };
  };
const bulkOf =
  (
    state: 'draft' | 'publishedAndEdited',
    itemOf: (document: { documentId: string; version: number }) => Json,
  ) =>
  async (world: WriteRouteWorld): Promise<ProbeRequest> => ({
    params: { slug },
    body: { atomic: true, items: [itemOf(await world.article(state))] },
  });
const expectedVersion = (version: number) => ({ expectedVersion: version });

const accountAction =
  (status: 'active' | 'invited' | 'disabled', body?: Json) =>
  async (world: WriteRouteWorld): Promise<ProbeRequest> => ({
    params: { id: (await world.account(status)).documentId },
    ...(body === undefined ? {} : { body }),
  });

const tokenScope = { permissions: [{ subject: COLLECTION_SLUG, action: 'read' }] };
const newDefinition = () => ({
  slug: uniqueName(),
  displayName: 'Probe type',
  kind: 'collection',
  draftAndPublish: false,
  fields: [{ name: 'title', type: 'string', displayName: 'Title', default: 'First' }],
});

/** Every write route of cms-api (D28 point 6); the spec compares the keys with the running app. */
export const WRITE_ROUTE_PROBES: Readonly<Record<string, RouteProbe>> = {
  'POST /auth/login': {
    caps: { email: emailCap, password: passwordCap, turnstileToken: humanCheckCap },
    prepare: async (world) => ({
      token: null,
      body: {
        email: (await world.account()).email,
        password: PASSWORD,
        rememberMe: false,
        turnstileToken: 'token',
      },
    }),
    harmless: { turnstileToken: HUMAN_CHECK },
  },
  'POST /auth/refresh': {
    prepare: async (world) => ({
      token: null,
      cookies: { [REFRESH_COOKIE.NAME]: (await world.session()).cookie },
    }),
  },
  'POST /auth/logout': {
    prepare: async (world) => ({
      token: null,
      cookies: { [REFRESH_COOKIE.NAME]: (await world.session()).cookie },
    }),
    harmless: { [REFRESH_COOKIE.NAME]: 'a sign-out without a session is a sign-out' },
  },
  'PATCH /auth/me': {
    prepare: async (world) => ({ body: { avatarMediaId: await seedMediaFile(world.db.prisma) } }),
  },
  'POST /setup/owner': {
    caps: {
      email: emailCap,
      displayName: { max: OWNER_DISPLAY_NAME_MAX_LENGTH },
      password: passwordCap,
      turnstileToken: humanCheckCap,
    },
    usesSetupApp: true,
    prepare: async (world) => {
      await world.withoutSetupOwner();
      return {
        token: null,
        body: {
          setupToken: SETUP_TOKEN,
          email: uniqueEmail(),
          displayName: 'Owner',
          password: PASSWORD,
          turnstileToken: 'token',
        },
      };
    },
    stores: { displayName: (world) => world.setupOwnerText() },
    harmless: { turnstileToken: HUMAN_CHECK, password: 'kept as a hash only' },
  },
  'POST /auth/password/request-otp': {
    caps: { email: emailCap, turnstileToken: humanCheckCap },
    prepare: async (world) => ({
      token: null,
      body: { email: (await world.account()).email, turnstileToken: 'token' },
    }),
    harmless: {
      email: 'the same answer for an address with and without an account',
      turnstileToken: HUMAN_CHECK,
    },
  },
  'POST /auth/password/reset': {
    caps: { email: emailCap, newPassword: passwordCap, turnstileToken: humanCheckCap },
    prepare: async (world) => {
      const { id, email } = await world.account();
      const code = await world.otp(id, OtpPurpose.RESET_PASSWORD);
      return {
        token: null,
        body: { email, code, newPassword: `${uniqueName()} long enough`, turnstileToken: 'token' },
      };
    },
    harmless: { turnstileToken: HUMAN_CHECK, newPassword: 'kept as a hash only' },
  },
  'POST /auth/password/set': {
    caps: { email: emailCap, newPassword: passwordCap },
    prepare: async (world) => {
      const { id, email } = await world.account('invited');
      const code = await world.otp(id, OtpPurpose.INVITE_SET_PASSWORD);
      return { token: null, body: { email, code, newPassword: `${uniqueName()} long enough` } };
    },
    harmless: { newPassword: 'kept as a hash only' },
  },
  'POST /auth/password/change': {
    caps: { currentPassword: passwordCap, newPassword: passwordCap },
    prepare: async (world) => ({
      token: (await world.session()).token,
      body: { currentPassword: PASSWORD, newPassword: `${uniqueName()} long enough` },
    }),
    harmless: { newPassword: 'kept as a hash only' },
  },
  'POST /auth/2fa/totp/setup': {
    prepare: async (world) => ({ token: (await world.session()).token }),
  },
  'POST /auth/2fa/enable': {
    caps: { password: passwordCap },
    prepare: async (world) => {
      const { token, code } = await world.pendingTotp();
      return { token, body: { method: 'totp', password: PASSWORD, code: await code() } };
    },
  },
  'POST /auth/2fa/disable': {
    caps: { password: passwordCap },
    prepare: async (world) => {
      const { token, code } = await world.enabledTotp();
      return { token, body: { password: PASSWORD, code: await code() } };
    },
  },
  'POST /auth/2fa/email/send-code': {
    prepare: async (world) => ({ token: (await world.session()).token }),
  },
  'POST /auth/2fa/verify': {
    caps: { tempToken: { max: TWO_FACTOR_TEMP_TOKEN_MAX_LENGTH }, turnstileToken: humanCheckCap },
    prepare: async (world) => ({
      token: null,
      body: {
        tempToken: await world.ownerChallenge(),
        code: await world.ownerCode(),
        turnstileToken: 'token',
      },
    }),
    harmless: { turnstileToken: HUMAN_CHECK },
  },
  'POST /auth/2fa/email-challenge': {
    caps: { tempToken: { max: TWO_FACTOR_TEMP_TOKEN_MAX_LENGTH }, turnstileToken: humanCheckCap },
    prepare: async (world) => ({
      token: null,
      body: { tempToken: await world.ownerChallenge(), turnstileToken: 'token' },
    }),
    harmless: { turnstileToken: HUMAN_CHECK },
  },
  'POST /accounts': {
    caps: { email: emailCap, displayName: displayNameCap },
    prepare: async (world) => ({
      body: {
        email: uniqueEmail(),
        displayName: 'Invited',
        roleId: await world.roleId('editor'),
      },
    }),
    stores: { displayName: 'answer' },
  },
  'PATCH /accounts/:id': {
    caps: { displayName: displayNameCap },
    prepare: async (world) => ({
      params: { id: (await world.account()).documentId },
      body: { displayName: 'Renamed', roleId: await world.roleId('guest') },
    }),
    stores: { displayName: 'answer' },
  },
  'POST /accounts/:id/disable': { prepare: accountAction('active') },
  'POST /accounts/:id/enable': { prepare: accountAction('disabled') },
  'POST /accounts/:id/invite/resend': { prepare: accountAction('invited') },
  'POST /accounts/:id/sessions/revoke': { prepare: accountAction('active') },
  'POST /api-tokens': {
    caps: { name: { max: API_TOKEN.NAME_MAX_LENGTH } },
    prepare: () =>
      Promise.resolve({
        body: { name: 'Probe', scope: tokenScope, expiresAt: '2099-01-01T00:00:00.000Z' },
      }),
    stores: { name: 'answer' },
  },
  'PATCH /api-tokens/:id': {
    caps: { name: { max: API_TOKEN.NAME_MAX_LENGTH } },
    prepare: async (world) => ({
      params: { id: await world.apiToken() },
      body: { name: 'Renamed', scope: tokenScope, expiresAt: '2099-01-01T00:00:00.000Z' },
    }),
    stores: { name: 'answer' },
  },
  'POST /api-tokens/:id/revoke': {
    prepare: async (world) => ({ params: { id: await world.apiToken() } }),
  },
  'POST /roles': {
    caps: {
      slug: {
        max: MANAGEMENT_LIMITS.ROLE_SLUG_MAX_LENGTH,
        textOf: (length) => uniqueName().padEnd(length, 'x'),
      },
      name: roleNameCap,
    },
    prepare: () => Promise.resolve({ body: { slug: uniqueName(), name: 'Probe role', rank: 20 } }),
    stores: { name: 'answer' },
  },
  'PATCH /roles/:id': {
    caps: { name: roleNameCap },
    prepare: async (world) => ({
      params: { id: await world.customRole() },
      body: { name: 'Renamed', rank: 21 },
    }),
    stores: { name: 'answer' },
  },
  'DELETE /roles/:id': {
    prepare: async (world) => ({ params: { id: await world.customRole() } }),
  },
  'PUT /roles/:id/permissions': {
    caps: { 'permissions.0.conditions.all.0.value': { max: CONDITION_LIMITS.MAX_STRING_LENGTH } },
    prepare: async (world) => ({
      params: { id: await world.customRole() },
      body: {
        permissions: [
          {
            subject: COLLECTION_SLUG,
            action: 'read',
            readableFields: ['title'],
            conditions: { all: [{ field: 'title', op: 'eq', value: 'First' }] },
          },
        ],
      },
    }),
    stores: { 'permissions.0.conditions.all.0.value': 'answer' },
  },
  'POST /audit-logs/purge': {
    caps: { password: passwordCap },
    prepare: async (world) => ({
      body: {
        from: '2019-01-01T00:00:00.000Z',
        to: '2020-01-01T00:00:00.000Z',
        password: PASSWORD,
        code: await world.ownerCode(),
      },
    }),
  },
  'POST /backups/download-links': {
    caps: { password: passwordCap },
    prepare: async (world) => ({
      body: { key: BACKUP_KEY, password: PASSWORD, code: await world.ownerCode() },
    }),
  },
  'POST /content-types/validate': {
    prepare: () => Promise.resolve({ body: { definition: newDefinition(), mode: 'create' } }),
    harmless: { definition: 'answers the issues of the definition and keeps nothing' },
    named: { 'definition.slug': NAMED_IN_SCHEMA, 'definition.fields.0.name': NAMED_IN_SCHEMA },
  },
  'POST /content-types/schema-save': {
    prepare: () => Promise.resolve({ body: { definition: newDefinition(), mode: 'create' } }),
    harmless: {
      'definition.displayName': 'written to a JSON file of the repository',
      'definition.fields.0.displayName': 'written to a JSON file of the repository',
      'definition.fields.0.default': 'written to a JSON file of the repository',
    },
    named: { 'definition.slug': NAMED_IN_SCHEMA, 'definition.fields.0.name': NAMED_IN_SCHEMA },
  },
  'POST /content-types/schema-save/delete': {
    prepare: async (world) => {
      const definition = newDefinition();
      await world
        .asOwner('post', '/api/v1/content-types/schema-save')
        .send({ definition, mode: 'create' });
      return {
        body: {
          slug: definition.slug,
          destructive: { action: 'apply', targets: [definition.slug.replaceAll('-', '_')] },
        },
      };
    },
  },
  [`POST ${COLLECTION}/bulk/create`]: {
    prepare: () =>
      Promise.resolve({ params: { slug }, body: { atomic: true, items: [articleTree] } }),
    harmless: { items: 'the same item writer as the create route, probed there' },
  },
  [`POST ${COLLECTION}/bulk/publish`]: {
    prepare: bulkOf('draft', ({ documentId, version }) => ({
      documentId,
      expectedVersion: version,
    })),
  },
  [`POST ${COLLECTION}/bulk/unpublish`]: {
    prepare: bulkOf('publishedAndEdited', ({ documentId }) => ({ documentId })),
  },
  [`POST ${COLLECTION}/bulk/delete`]: {
    prepare: bulkOf('draft', ({ documentId }) => ({ documentId })),
  },
  [`POST ${COLLECTION}`]: {
    caps: articleCaps,
    prepare: () => Promise.resolve({ params: { slug }, body: articleTree }),
    stores: storesOfArticle(createdArticle),
  },
  [`PUT ${COLLECTION}/:documentId`]: {
    caps: articleCaps,
    prepare: articleAction('draft', (version) => ({ version, ...articleTree })),
    stores: storesOfArticle(updatedArticle),
  },
  [`DELETE ${COLLECTION}/:documentId`]: { prepare: articleAction('draft') },
  [`POST ${COLLECTION}/:documentId/publish`]: { prepare: articleAction('draft', expectedVersion) },
  [`POST ${COLLECTION}/:documentId/unpublish`]: { prepare: articleAction('publishedAndEdited') },
  [`POST ${COLLECTION}/:documentId/discard`]: {
    prepare: articleAction('publishedAndEdited', expectedVersion),
  },
  [`POST ${COLLECTION}/:documentId/presence`]: {
    prepare: articleAction('draft', () => ({ state: 'editing' })),
  },
  [`POST ${SINGLE}`]: {
    prepare: singleAction('none', () => ({ values: { title: 'Title' } })),
    stores: { 'values.title': singleDocument },
  },
  [`PUT ${SINGLE}`]: {
    prepare: singleAction('draft', (version) => ({ version, values: { title: 'Title' } })),
    stores: { 'values.title': singleDocument },
  },
  [`DELETE ${SINGLE}`]: { prepare: singleAction('draft') },
  [`POST ${SINGLE}/publish`]: { prepare: singleAction('draft', expectedVersion) },
  [`POST ${SINGLE}/unpublish`]: { prepare: singleAction('publishedAndEdited') },
  [`POST ${SINGLE}/discard`]: { prepare: singleAction('publishedAndEdited', expectedVersion) },
  [`POST ${SINGLE}/presence`]: { prepare: singleAction('draft', () => ({ state: 'editing' })) },
  'POST /graphql': {
    errorShape: 'graphql',
    harmless: {
      'variables.title':
        'a search text; that it matches literally is tested in Graphql.integration',
    },
    prepare: () =>
      Promise.resolve({
        body: {
          query:
            'query Probe($status: DocumentStatus, $title: String) { articleList(status: $status, filter: { title: { contains: $title } }) { meta { total } } }',
          variables: { status: 'DRAFT', title: 'Title' },
          operationName: 'Probe',
        },
      }),
  },
  'POST /media': {
    caps: { alt: { max: ALT_MAX_LENGTH } },
    prepare: async () => ({
      file: (await mediaFixtures()).png,
      body: { alt: 'Alt', fileName: 'probe.png', contentType: 'image/png' },
    }),
    stores: { alt: 'answer' },
    harmless: {
      fileName: 'cleaned before it is stored (media flow)',
      contentType: 'the type is read from the bytes',
    },
  },
  'PUT /media/:id/file': {
    prepare: async (world) => ({
      params: { id: await seedMediaFile(world.db.prisma) },
      file: (await mediaFixtures()).png,
      body: { fileName: 'probe.png', contentType: 'image/png' },
    }),
    harmless: {
      fileName: 'cleaned before it is stored (media flow)',
      contentType: 'the type is read from the bytes',
    },
  },
  'PATCH /media/:id': {
    caps: { alt: { max: ALT_MAX_LENGTH } },
    prepare: async (world) => ({
      params: { id: await seedMediaFile(world.db.prisma) },
      body: { alt: 'Alt' },
    }),
    stores: { alt: 'answer' },
  },
  'DELETE /media/:id': {
    prepare: async (world) => ({ params: { id: await seedMediaFile(world.db.prisma) } }),
  },
  'POST /reviewer/sessions': {
    caps: { note: { max: REVIEWER_NOTE_LIMITS.TEXT_MAX_LENGTH }, turnstileToken: humanCheckCap },
    prepare: async (world) => {
      await world.clearReviewerSeats();
      return {
        token: null,
        body: { visitorRole: 'recruiter', note: '<p>Note</p>', turnstileToken: 'token' },
      };
    },
    stores: { note: (world) => world.reviewerNotesText() },
    harmless: { turnstileToken: HUMAN_CHECK },
  },
  'PUT /reviewer/settings': { prepare: () => Promise.resolve({ body: { enabled: true } }) },
  'POST /reviewer/pass/token': {
    prepare: async (world) => ({
      token: null,
      cookies: { [REVIEWER_PASS_COOKIE.NAME]: await world.reviewerPass() },
    }),
  },
  'DELETE /reviewer/pass': {
    prepare: async (world) => ({
      token: null,
      cookies: { [REVIEWER_PASS_COOKIE.NAME]: await world.reviewerPass() },
    }),
    harmless: { [REVIEWER_PASS_COOKIE.NAME]: 'leaving without a pass is leaving' },
  },
  'POST /test-support/rate-limits/reset': {
    prepare: () => Promise.resolve({ token: null }),
  },
};

let fixtures: ReturnType<typeof buildMediaFixtures> | undefined;
const mediaFixtures = () => (fixtures ??= buildMediaFixtures());
