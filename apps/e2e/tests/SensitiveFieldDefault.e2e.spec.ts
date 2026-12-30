import { expect, test, type APIRequestContext } from '@playwright/test';

import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import { skipWithoutContentTypes } from '../src/ContentTypes.fixture';
import { E2E_VISITOR_ROLE, HTTP, PROFILE_SLUG, RUN_ID } from '../src/E2e.constants';
import { publishSingleDocument, type RestoreDocument } from '../src/PublishedDocument.fixture';
import {
  bearer,
  ownerApiToken,
  setReviewerAccess,
  setReviewerRoleRows,
  withHumanCheck,
} from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });
skipWithoutContentTypes(PROFILE_SLUG);

// No live content type has a sensitive component child (only cv-profile carries sensitive fields,
// on the type itself), so the component-split case is not covered at e2e; the integration spec
// SensitiveFields.integration.spec.ts keeps the component-level closed-to-non-owner check.

const SENSITIVE_FIELDS = ['address', 'phone', 'email', 'github'];
const MASK = '***';
const PUBLIC_ROLE_SLUG = 'public';
const REVIEWER_ROLE_SLUG = 'reviewer';
const PROFILE_VALUES = {
  name: `Sensitive default ${RUN_ID}`,
  address: '1 Test Street',
  phone: '555-0100',
  email: 'sensitive-default@example.test',
  linkedin: 'in/sensitive-default',
  github: 'sensitive-default',
};
const NON_SENSITIVE_PROFILE_FIELDS = ['name', 'linkedin', 'avatar'];

type PermissionRow = {
  readonly subject: string;
  readonly action: string;
  readonly readableFields?: readonly string[] | null;
  readonly writableFields?: readonly string[] | null;
  readonly conditions?: unknown;
};

interface DocumentRead {
  readonly values: Record<string, unknown>;
  readonly components: Record<string, { values: Record<string, unknown> }[]>;
  readonly _maskedFields: string[];
}

interface Reader {
  readonly profileRest: () => Promise<DocumentRead>;
  readonly profileGraphql: () => Promise<Record<string, unknown>>;
}

const readRow = (subject: string, readableFields: readonly string[] | null): PermissionRow => ({
  subject,
  action: 'read',
  readableFields,
});

const sorted = (values: readonly string[]): string[] => [...values].sort();

/** Replaces the rows of one seeded role through the owner API. */
async function setRoleRows(
  request: APIRequestContext,
  slug: string,
  rows: readonly PermissionRow[],
): Promise<void> {
  const headers = bearer(await ownerApiToken(request));
  const listed = await request.get(apiUrl(API_PATHS.ROLES), { headers });
  const roles = ((await listed.json()) as { data: { id: string; slug: string }[] }).data;
  const role = roles.find((candidate) => candidate.slug === slug);
  expect(role).toBeDefined();
  const replaced = await request.put(apiUrl(`${API_PATHS.ROLES}/${role!.id}/permissions`), {
    headers,
    data: { permissions: rows },
  });
  expect(replaced.status(), `rows of ${slug}`).toBe(HTTP.OK);
}

async function rowsOf(request: APIRequestContext, slug: string): Promise<PermissionRow[]> {
  const headers = bearer(await ownerApiToken(request));
  const listed = await request.get(apiUrl(API_PATHS.ROLES), { headers });
  const roles = (
    (await listed.json()) as { data: { slug: string; permissions: PermissionRow[] }[] }
  ).data;
  return roles.find((candidate) => candidate.slug === slug)?.permissions ?? [];
}

const profileGraphqlQuery = `{ cvProfile { name address phone email github linkedin _maskedFields } }`;

function readerWith(request: APIRequestContext, headers: Record<string, string>): Reader {
  return {
    profileRest: async () => {
      const response = await request.get(apiUrl(API_PATHS.singleDocument(PROFILE_SLUG)), {
        headers,
      });
      expect(response.status()).toBe(HTTP.OK);
      const body = (await response.json()) as { data: DocumentRead | null };
      expect(body.data?.values.linkedin).toBe(PROFILE_VALUES.linkedin);
      return body.data!;
    },
    profileGraphql: async () => {
      const response = await request.post(apiUrl(API_PATHS.GRAPHQL), {
        headers,
        data: { query: profileGraphqlQuery },
      });
      expect(response.status()).toBe(HTTP.OK);
      const body = (await response.json()) as { data: { cvProfile: Record<string, unknown> } };
      return body.data.cvProfile;
    },
  };
}

function expectOnlyUnmasked(
  values: Record<string, unknown>,
  maskedFields: readonly string[],
  unmasked: readonly string[],
): void {
  const stillMasked = SENSITIVE_FIELDS.filter((field) => !unmasked.includes(field));
  expect(sorted(maskedFields)).toEqual(sorted(stillMasked));
  for (const field of stillMasked) expect(values[field], field).toBe(MASK);
  for (const field of unmasked) {
    expect(values[field], field).toBe(PROFILE_VALUES[field as keyof typeof PROFILE_VALUES]);
  }
  expect(values.name).toBe(PROFILE_VALUES.name);
  expect(values.linkedin).toBe(PROFILE_VALUES.linkedin);
}

test.describe.configure({ mode: 'serial' });

// SPEC D2: a type-specific read row without a field list keeps the sensitive fields masked; only a field list naming one unmasks it.
test.describe(
  'sensitive fields stay masked on a type row without a field list',
  { tag: ['@cms-api', '@reviewer', '@access-admin'] },
  () => {
    let api: APIRequestContext;
    let reviewer: Reader;
    let reviewerToken: string;
    let originalPublicRows: PermissionRow[];
    let restoreProfile: RestoreDocument | undefined;

    const ownerHeaders = async (): Promise<Record<string, string>> =>
      bearer(await ownerApiToken(api));

    test.beforeAll(async ({ playwright }) => {
      api = await playwright.request.newContext();
      originalPublicRows = (await rowsOf(api, PUBLIC_ROLE_SLUG)).map((row) => ({
        subject: row.subject,
        action: row.action,
        readableFields: row.readableFields ?? null,
        writableFields: row.writableFields ?? null,
        conditions: row.conditions ?? null,
      }));
      restoreProfile = await publishSingleDocument(api, await ownerApiToken(api), PROFILE_SLUG, {
        values: PROFILE_VALUES,
      });

      await setReviewerAccess(api, false);
      await setReviewerAccess(api, true);
      await setReviewerRoleRows(api, [readRow(PROFILE_SLUG, null)]);
      const entry = await api.post(apiUrl(API_PATHS.REVIEWER.SESSIONS), {
        data: withHumanCheck({
          visitorRole: E2E_VISITOR_ROLE,
          note: `<p>Sensitive default ${RUN_ID}</p>`,
        }),
      });
      expect(entry.status()).toBe(HTTP.CREATED);
      reviewerToken = ((await entry.json()) as { accessToken: string }).accessToken;
      reviewer = readerWith(api, bearer(reviewerToken));
    });

    test.afterAll(async ({ request }) => {
      // Switching access off ends the reviewer session; the rows go back to the seed.
      await setReviewerAccess(api, false);
      await setReviewerRoleRows(api, []);
      await setRoleRows(api, PUBLIC_ROLE_SLUG, originalPublicRows);
      await restoreProfile?.(request);
      await api.dispose();
    });

    test('a reviewer row without a field list masks the four sensitive fields over REST and GraphQL', async () => {
      await setReviewerRoleRows(api, [readRow(PROFILE_SLUG, null)]);
      const rest = await reviewer.profileRest();
      expectOnlyUnmasked(rest.values, rest._maskedFields, []);

      const graphql = await reviewer.profileGraphql();
      expectOnlyUnmasked(graphql, graphql._maskedFields as string[], []);
    });

    test('naming phone unmasks phone only', async () => {
      await setReviewerRoleRows(api, [
        readRow(PROFILE_SLUG, [...NON_SENSITIVE_PROFILE_FIELDS, 'phone']),
      ]);
      const rest = await reviewer.profileRest();
      expectOnlyUnmasked(rest.values, rest._maskedFields, ['phone']);

      const graphql = await reviewer.profileGraphql();
      expectOnlyUnmasked(graphql, graphql._maskedFields as string[], ['phone']);
    });

    test('an anonymous public read follows the same rule, without and with a named field', async () => {
      await setRoleRows(api, PUBLIC_ROLE_SLUG, [readRow(PROFILE_SLUG, null)]);
      const anonymous = readerWith(api, {});
      const masked = await anonymous.profileRest();
      expectOnlyUnmasked(masked.values, masked._maskedFields, []);
      const maskedGraphql = await anonymous.profileGraphql();
      expectOnlyUnmasked(maskedGraphql, maskedGraphql._maskedFields as string[], []);

      await setRoleRows(api, PUBLIC_ROLE_SLUG, [
        readRow(PROFILE_SLUG, [...NON_SENSITIVE_PROFILE_FIELDS, 'phone']),
      ]);
      const named = await anonymous.profileRest();
      expectOnlyUnmasked(named.values, named._maskedFields, ['phone']);
      const namedGraphql = await anonymous.profileGraphql();
      expectOnlyUnmasked(namedGraphql, namedGraphql._maskedFields as string[], ['phone']);
    });

    test('a row condition on a sensitive field is refused on save for the masked roles only', async () => {
      const headers = await ownerHeaders();
      const roles = (
        (await (await api.get(apiUrl(API_PATHS.ROLES), { headers })).json()) as {
          data: { id: string; slug: string }[];
        }
      ).data;
      const idOf = (slug: string): string => roles.find((role) => role.slug === slug)!.id;
      const conditions = { all: [{ field: 'phone', op: 'eq', value: PROFILE_VALUES.phone }] };
      const save = (slug: string, rows: readonly PermissionRow[]) =>
        api.put(apiUrl(`${API_PATHS.ROLES}/${idOf(slug)}/permissions`), {
          headers,
          data: { permissions: rows },
        });

      for (const slug of [REVIEWER_ROLE_SLUG, PUBLIC_ROLE_SLUG]) {
        const refused = await save(slug, [{ ...readRow(PROFILE_SLUG, null), conditions }]);
        expect(refused.status(), slug).toBe(HTTP.BAD_REQUEST);
        expect(((await refused.json()) as { errorCode: string }).errorCode).toBe(
          'PERMISSION_INVALID_CONDITION',
        );
      }

      const named = await save(REVIEWER_ROLE_SLUG, [
        { ...readRow(PROFILE_SLUG, ['name', 'phone']), conditions },
      ]);
      expect(named.status()).toBe(HTTP.OK);
    });
  },
);
