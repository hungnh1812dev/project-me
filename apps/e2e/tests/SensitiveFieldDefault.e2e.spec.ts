import { expect, test, type APIRequestContext } from '@playwright/test';

import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import { HTTP, PAGE_CV_A_SLUG, PROFILE_SLUG, RUN_ID } from '../src/E2e.constants';
import {
  bearer,
  ownerApiToken,
  setReviewerAccess,
  setReviewerRoleRows,
  withHumanCheck,
} from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });

const SENSITIVE_FIELDS = ['address', 'phone', 'email', 'github'];
const MASK = '***';
const FIELD_NOT_READABLE = 'FIELD_NOT_READABLE';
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
const PAGE_VALUES = { name: `Sensitive split ${RUN_ID}`, position: 'E2E', isMain: false };
const COMPANY = 'Split Company';
const REFERENCE_PHONE = '555-0199';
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
      const response = await request.get(apiUrl(API_PATHS.documents(PROFILE_SLUG)), { headers });
      expect(response.status()).toBe(HTTP.OK);
      const body = (await response.json()) as { data: DocumentRead[] };
      // The full stack also seeds a profile; pick the one this spec created.
      const own = body.data.filter(
        (document) => document.values.linkedin === PROFILE_VALUES.linkedin,
      );
      expect(own).toHaveLength(1);
      return own[0]!;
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
    let profileId: string;
    let pageId: string;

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
      const headers = await ownerHeaders();

      const profile = await api.post(apiUrl(API_PATHS.documents(PROFILE_SLUG)), {
        headers,
        data: { values: PROFILE_VALUES },
      });
      expect(profile.status()).toBe(HTTP.CREATED);
      const draft = (await profile.json()) as { documentId: string; version: number };
      profileId = draft.documentId;
      const published = await api.post(apiUrl(API_PATHS.documentPublish(PROFILE_SLUG, profileId)), {
        headers,
        data: { expectedVersion: draft.version },
      });
      expect(published.status()).toBe(HTTP.OK);

      const page = await api.post(apiUrl(API_PATHS.documents(PAGE_CV_A_SLUG)), {
        headers,
        data: {
          values: PAGE_VALUES,
          components: {
            experiences: [{ values: { company: COMPANY, location: 'Remote', period: '2020' } }],
            references: [{ values: { name: 'Ref', role: 'Lead', phone: REFERENCE_PHONE } }],
          },
        },
      });
      expect(page.status()).toBe(HTTP.CREATED);
      const pageDraft = (await page.json()) as { documentId: string; version: number };
      pageId = pageDraft.documentId;
      const pagePublished = await api.post(
        apiUrl(API_PATHS.documentPublish(PAGE_CV_A_SLUG, pageId)),
        { headers, data: { expectedVersion: pageDraft.version } },
      );
      expect(pagePublished.status()).toBe(HTTP.OK);

      await setReviewerAccess(api, false);
      await setReviewerAccess(api, true);
      await setReviewerRoleRows(api, [readRow(PROFILE_SLUG, null)]);
      const entry = await api.post(apiUrl(API_PATHS.REVIEWER.SESSIONS), {
        data: withHumanCheck({ note: `<p>Sensitive default ${RUN_ID}</p>` }),
      });
      expect(entry.status()).toBe(HTTP.CREATED);
      reviewerToken = ((await entry.json()) as { accessToken: string }).accessToken;
      reviewer = readerWith(api, bearer(reviewerToken));
    });

    test.afterAll(async () => {
      // Switching access off ends the reviewer session; the rows go back to the seed.
      await setReviewerAccess(api, false);
      await setReviewerRoleRows(api, []);
      await setRoleRows(api, PUBLIC_ROLE_SLUG, originalPublicRows);
      const headers = await ownerHeaders();
      await api.delete(apiUrl(API_PATHS.document(PROFILE_SLUG, profileId)), { headers });
      await api.delete(apiUrl(API_PATHS.document(PAGE_CV_A_SLUG, pageId)), { headers });
      await api.dispose();
    });

    test('a reviewer row without a field list masks the four sensitive fields over REST and GraphQL', async () => {
      await setReviewerRoleRows(api, [readRow(PROFILE_SLUG, null)]);
      const rest = await reviewer.profileRest();
      expectOnlyUnmasked(rest.values, rest._maskedFields, []);

      const graphql = await reviewer.profileGraphql();
      expectOnlyUnmasked(graphql, graphql._maskedFields as string[], []);
    });

    test('a filter on a masked field is refused, a filter on a plain field is not', async () => {
      const refused = await api.get(
        `${apiUrl(API_PATHS.documents(PROFILE_SLUG))}?filter[phone][eq]=${PROFILE_VALUES.phone}`,
        { headers: bearer(reviewerToken) },
      );
      expect(refused.status()).toBe(HTTP.BAD_REQUEST);
      expect(((await refused.json()) as { errorCode: string }).errorCode).toBe(FIELD_NOT_READABLE);

      const allowed = await api.get(
        `${apiUrl(API_PATHS.documents(PROFILE_SLUG))}?filter[linkedin][eq]=${PROFILE_VALUES.linkedin}`,
        { headers: bearer(reviewerToken) },
      );
      expect(allowed.status()).toBe(HTTP.OK);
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

    test('a component with a sensitive child is split, and naming the component unmasks its child', async () => {
      const readPage = async (): Promise<DocumentRead> => {
        const response = await api.get(apiUrl(API_PATHS.document(PAGE_CV_A_SLUG, pageId)), {
          headers: bearer(reviewerToken),
        });
        expect(response.status()).toBe(HTTP.OK);
        return (await response.json()) as DocumentRead;
      };

      await setReviewerRoleRows(api, [readRow(PAGE_CV_A_SLUG, null)]);
      const split = await readPage();
      expect(split.components.experiences?.[0]?.values.company).toBe(MASK);
      expect(split.components.references?.[0]?.values.phone).toBe(MASK);
      expect(split.components.experiences?.[0]?.values.location).toBe('Remote');
      expect(split.components.references?.[0]?.values.name).toBe('Ref');

      await setReviewerRoleRows(api, [
        readRow(PAGE_CV_A_SLUG, ['name', 'position', 'isMain', 'experiences']),
      ]);
      const named = await readPage();
      expect(named.components.experiences?.[0]?.values.company).toBe(COMPANY);
      expect(named.components.references?.[0]?.values.phone ?? MASK).toBe(MASK);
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
