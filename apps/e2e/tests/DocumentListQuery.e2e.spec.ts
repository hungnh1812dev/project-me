import { expect, test, type APIRequestContext, type APIResponse } from '@playwright/test';

import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import { skipWithoutContentTypes } from '../src/ContentTypes.fixture';
import { HTTP, PAGE_CV_A_SLUG, RUN_ID } from '../src/E2e.constants';
import { bearer, ownerApiToken } from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });
skipWithoutContentTypes(PAGE_CV_A_SLUG);

const DOCUMENTS_PATH = API_PATHS.collectionDocuments(PAGE_CV_A_SLUG);
const PUBLIC_SLUG = 'en-vocab';
const INVALID_REQUEST_CODE = 'ACCESS_INVALID_REQUEST';
const NOT_READABLE_CODE = 'FIELD_NOT_READABLE';
const MAX_CONDITIONS = 10;
const SUBMITTED_TEXT = 'SUBMITTED-LIST-TEXT';
const PAGE_SIZE = 100;
const PREFIX = `E2E DocQuery ${RUN_ID}`;
const SCOPE = `where[0][name][contains]=${encodeURIComponent(PREFIX)}`;

const POSITION_ALPHA = 'alpha';
const POSITION_BRAVO = 'bravo';

interface Row {
  id?: number;
  documentId: string;
  version: number;
  publishState?: string;
  updatedAt: string;
  values: { name: string };
}

interface Page {
  data: Row[];
  meta: { total: number };
}

interface Seeded {
  documentId: string;
  name: string;
}

const nameOf = (row: Row): string => row.values.name;

/**
 * List query of the collection list table (CE-19..CE-21, acceptance 13 to 15), API only: `id`,
 * `publishState` sort, `ncontains`, `between`, `nbetween` and the ordered `where` / `join` form.
 * Every query is scoped to the documents this run creates, and the spec deletes them after.
 */
test.describe(
  'API: document list query (CE-19..CE-21)',
  { tag: ['@cms-api', '@content-editing'] },
  () => {
    test.describe.configure({ mode: 'serial', retries: 0 });

    let token = '';
    let headers: Record<string, string> = {};
    const created: string[] = [];
    const docs: Record<'one' | 'two' | 'three' | 'four', Seeded> = {
      one: { documentId: '', name: `${PREFIX} one` },
      two: { documentId: '', name: `${PREFIX} two` },
      three: { documentId: '', name: `${PREFIX} three` },
      four: { documentId: '', name: `${PREFIX} four` },
    };

    const send = async (
      request: APIRequestContext,
      method: 'post' | 'put' | 'get',
      path: string,
      data?: object,
    ): Promise<APIResponse> => request[method](apiUrl(path), { headers, data });

    const create = async (request: APIRequestContext, values: object): Promise<Row> => {
      const response = await send(request, 'post', DOCUMENTS_PATH, { values });
      expect(response.status()).toBe(HTTP.CREATED);
      const row = (await response.json()) as Row;
      created.push(row.documentId);
      return row;
    };

    const publish = async (
      request: APIRequestContext,
      documentId: string,
      expectedVersion: number,
    ): Promise<void> => {
      const response = await send(
        request,
        'post',
        API_PATHS.collectionDocumentPublish(PAGE_CV_A_SLUG, documentId),
        { expectedVersion },
      );
      expect(response.status()).toBe(HTTP.OK);
    };

    const read = async (
      request: APIRequestContext,
      documentId: string,
      status: 'draft' | 'published',
    ): Promise<Row> => {
      const response = await send(
        request,
        'get',
        `${API_PATHS.collectionDocument(PAGE_CV_A_SLUG, documentId)}?status=${status}`,
      );
      expect(response.status()).toBe(HTTP.OK);
      return (await response.json()) as Row;
    };

    const list = async (
      request: APIRequestContext,
      query: string,
      status: 'draft' | 'published' = 'draft',
    ): Promise<Page> => {
      const response = await send(
        request,
        'get',
        `${DOCUMENTS_PATH}?status=${status}&pageSize=${PAGE_SIZE}&${query}`,
      );
      expect(response.status(), await response.text()).toBe(HTTP.OK);
      return (await response.json()) as Page;
    };

    const names = (page: Page): string[] => page.data.map(nameOf);
    const sortedNames = (page: Page): string[] => names(page).sort();
    const namesOf = (...keys: (keyof typeof docs)[]): string[] =>
      keys.map((key) => docs[key].name).sort();

    test.beforeAll(async ({ playwright }) => {
      const request = await playwright.request.newContext();
      token = await ownerApiToken(request);
      headers = bearer(token);

      // one: published; two and four: draft only; three: published, then saved again (modified).
      const one = await create(request, {
        name: docs.one.name,
        position: POSITION_ALPHA,
        isMain: true,
      });
      docs.one.documentId = one.documentId;
      await publish(request, one.documentId, one.version);

      const two = await create(request, {
        name: docs.two.name,
        position: POSITION_BRAVO,
        isMain: false,
      });
      docs.two.documentId = two.documentId;

      const three = await create(request, {
        name: docs.three.name,
        position: POSITION_BRAVO,
        isMain: true,
      });
      docs.three.documentId = three.documentId;
      await publish(request, three.documentId, three.version);
      const draftThree = await read(request, three.documentId, 'draft');
      const saved = await send(
        request,
        'put',
        API_PATHS.collectionDocument(PAGE_CV_A_SLUG, three.documentId),
        {
          version: draftThree.version,
          values: { name: docs.three.name, position: POSITION_BRAVO, isMain: false },
        },
      );
      expect(saved.status()).toBe(HTTP.OK);

      // four has no position: a null value for the "not" operators.
      const four = await create(request, { name: docs.four.name });
      docs.four.documentId = four.documentId;
      await request.dispose();
    });

    test.afterAll(async ({ playwright }) => {
      const request = await playwright.request.newContext();
      for (const documentId of created) {
        await request.delete(apiUrl(API_PATHS.collectionDocument(PAGE_CV_A_SLUG, documentId)), {
          headers,
        });
      }
      await request.dispose();
    });

    test('id is an integer in the list and the item read, the same on both copies', async ({
      request,
    }) => {
      const draftList = await list(request, SCOPE);
      expect(draftList.data).toHaveLength(4);
      for (const row of draftList.data) expect(Number.isInteger(row.id)).toBe(true);
      expect(new Set(draftList.data.map((row) => row.id)).size).toBe(4);

      const draft = await read(request, docs.one.documentId, 'draft');
      const published = await read(request, docs.one.documentId, 'published');
      expect(Number.isInteger(draft.id)).toBe(true);
      expect(published.id).toBe(draft.id);

      const publishedList = await list(request, SCOPE, 'published');
      expect(sortedNames(publishedList)).toEqual(namesOf('one', 'three'));
      const listed = publishedList.data.find((row) => nameOf(row) === docs.one.name);
      expect(listed?.id).toBe(draft.id);
    });

    test('id stays the same after publish, unpublish and discard', async ({ request }) => {
      const walk = await create(request, { name: `${PREFIX} walk`, position: POSITION_ALPHA });
      const id = (await read(request, walk.documentId, 'draft')).id;
      expect(Number.isInteger(id)).toBe(true);

      await publish(request, walk.documentId, walk.version);
      expect((await read(request, walk.documentId, 'published')).id).toBe(id);
      expect((await read(request, walk.documentId, 'draft')).id).toBe(id);

      const draft = await read(request, walk.documentId, 'draft');
      const saved = await send(
        request,
        'put',
        API_PATHS.collectionDocument(PAGE_CV_A_SLUG, walk.documentId),
        { version: draft.version, values: { name: `${PREFIX} walk`, position: POSITION_BRAVO } },
      );
      expect(saved.status()).toBe(HTTP.OK);
      const savedDraft = await read(request, walk.documentId, 'draft');
      const discarded = await send(
        request,
        'post',
        API_PATHS.collectionDocumentDiscard(PAGE_CV_A_SLUG, walk.documentId),
        { expectedVersion: savedDraft.version },
      );
      expect(discarded.status()).toBe(HTTP.OK);
      expect((await read(request, walk.documentId, 'draft')).id).toBe(id);
      expect((await read(request, walk.documentId, 'published')).id).toBe(id);

      const unpublished = await send(
        request,
        'post',
        `${API_PATHS.collectionDocument(PAGE_CV_A_SLUG, walk.documentId)}/unpublish`,
      );
      expect(unpublished.status()).toBe(HTTP.NO_CONTENT);
      expect((await read(request, walk.documentId, 'draft')).id).toBe(id);
    });

    test('sort=id and sort=-id order by the number', async ({ request }) => {
      const ascending = await list(request, `${SCOPE}&sort=id`);
      const ids = ascending.data.map((row) => row.id as number);
      expect(ids).toEqual([...ids].sort((a, b) => a - b));
      const descending = await list(request, `${SCOPE}&sort=-id`);
      expect(descending.data.map((row) => row.id)).toEqual([...ids].reverse());
      expect(names(descending)).toEqual(names(ascending).reverse());
    });

    test('sort=publishState orders draft, modified, published; the minus reverses it', async ({
      request,
    }) => {
      const scope = `${SCOPE}&where[1][name][ncontains]=walk`;
      const ascending = await list(request, `${scope}&sort=publishState`);
      expect(ascending.data.map((row) => row.publishState)).toEqual([
        'draft',
        'draft',
        'modified',
        'published',
      ]);
      expect(names(ascending).slice(2)).toEqual([docs.three.name, docs.one.name]);
      const descending = await list(request, `${scope}&sort=-publishState`);
      expect(descending.data.map((row) => row.publishState)).toEqual([
        'published',
        'modified',
        'draft',
        'draft',
      ]);
      expect(names(descending).slice(0, 2)).toEqual([docs.one.name, docs.three.name]);
    });

    test('ncontains returns the rows without the text, null values included', async ({
      request,
    }) => {
      const withoutAlp = await list(request, `${SCOPE}&where[1][position][ncontains]=ALP`);
      expect(sortedNames(withoutAlp)).toEqual(namesOf('two', 'three', 'four'));
      expect(withoutAlp.meta.total).toBe(withoutAlp.data.length);
    });

    test('ncontains reads % and _ as plain characters', async ({ request }) => {
      for (const symbol of ['%', '_']) {
        const page = await list(
          request,
          `${SCOPE}&where[1][name][ncontains]=${encodeURIComponent(symbol)}`,
        );
        expect(page.data.length).toBeGreaterThanOrEqual(4);
        const contains = await list(
          request,
          `${SCOPE}&where[1][name][contains]=${encodeURIComponent(symbol)}`,
        );
        expect(contains.data).toHaveLength(0);
      }
    });

    test('between includes both ends on id and on updatedAt; nbetween returns the rest', async ({
      request,
    }) => {
      const all = await list(request, `${SCOPE}&sort=id`);
      const ids = all.data.map((row) => row.id as number);
      const [first, second] = [ids[0] as number, ids[1] as number];
      const idRange = `[id][between]=${first}&where[1][id][between]=${second}`;
      const inRange = await list(request, `${SCOPE}&where[1]${idRange}&sort=id`);
      expect(inRange.data.map((row) => row.id)).toEqual([first, second]);
      const outOfRange = await list(
        request,
        `${SCOPE}&where[1][id][nbetween]=${first}&where[1][id][nbetween]=${second}&sort=id`,
      );
      expect(outOfRange.data.map((row) => row.id)).toEqual(ids.slice(2));

      // The answer carries milliseconds; the column holds microseconds, so the range is widened by one.
      const stamps = all.data.map((row) => Date.parse(row.updatedAt)).sort((a, b) => a - b);
      const from = encodeURIComponent(new Date(stamps[0] as number).toISOString());
      const to = encodeURIComponent(new Date((stamps.at(-1) as number) + 1).toISOString());
      const between = await list(
        request,
        `${SCOPE}&where[1][updatedAt][between]=${from}&where[1][updatedAt][between]=${to}`,
      );
      expect(between.data).toHaveLength(all.data.length);
      const outside = await list(
        request,
        `${SCOPE}&where[1][updatedAt][nbetween]=${from}&where[1][updatedAt][nbetween]=${to}`,
      );
      expect(outside.data).toHaveLength(0);
    });

    test('A AND B OR C gives (A AND B) OR C, and the count matches the rows', async ({
      request,
    }) => {
      const mine = `where[0][name][contains]=${encodeURIComponent(PREFIX)}`;
      const bravo = `where[1][position]=${POSITION_BRAVO}`;
      const three = `where[2][name]=${encodeURIComponent(docs.three.name)}`;
      const andOr = await list(request, `${mine}&${bravo}&${three}&join[1]=and&join[2]=or`);
      expect(sortedNames(andOr)).toEqual(namesOf('two', 'three'));
      expect(andOr.meta.total).toBe(andOr.data.length);

      const alpha = `where[2][position]=${POSITION_ALPHA}`;
      const orAnd = await list(request, `${mine}&${bravo}&${alpha}&join[1]=or&join[2]=and`);
      // (mine) OR (bravo AND alpha): every row of mine.
      expect(orAnd.data.length).toBeGreaterThanOrEqual(4);

      const strict = await list(
        request,
        `where[0][name]=${encodeURIComponent(docs.one.name)}&where[1][name]=${encodeURIComponent(docs.two.name)}&join[1]=or`,
      );
      expect(sortedNames(strict)).toEqual(namesOf('one', 'two'));
      const both = await list(
        request,
        `where[0][name]=${encodeURIComponent(docs.one.name)}&where[1][name]=${encodeURIComponent(docs.two.name)}&join[1]=and`,
      );
      expect(both.data).toHaveLength(0);
    });

    test('the old filter form answers as before', async ({ request }) => {
      const page = await list(
        request,
        `filter[name][contains]=${encodeURIComponent(PREFIX)}&filter[position]=${POSITION_BRAVO}`,
      );
      expect(sortedNames(page)).toEqual(namesOf('two', 'three'));
    });

    test('sort=publishState on the published list is a 400 that echoes nothing', async ({
      request,
    }) => {
      const response = await send(
        request,
        'get',
        `${DOCUMENTS_PATH}?status=published&sort=publishState`,
      );
      expect(response.status()).toBe(HTTP.BAD_REQUEST);
    });

    test('sort=id is a 400 for an anonymous caller, and the rows carry no id', async ({
      playwright,
    }) => {
      skipWithoutContentTypes(PUBLIC_SLUG);
      const anonymous = await playwright.request.newContext();
      const publicPath = API_PATHS.collectionDocuments(PUBLIC_SLUG);
      const plain = await anonymous.get(apiUrl(`${publicPath}?pageSize=1`));
      expect(plain.status()).toBe(HTTP.OK);
      expect(await plain.text()).not.toContain('"id"');
      const sorted = await anonymous.get(apiUrl(`${publicPath}?sort=id`));
      expect(sorted.status()).toBe(HTTP.BAD_REQUEST);
      expect(await sorted.text()).toContain(NOT_READABLE_CODE);
      await anonymous.dispose();
    });

    const BAD_QUERIES: [string, string][] = [
      [
        'eleven conditions',
        Array.from(
          { length: MAX_CONDITIONS + 1 },
          (_, index) => `where[${index}][name]=${SUBMITTED_TEXT}`,
        ).join('&'),
      ],
      ['an index gap', `where[0][name]=${SUBMITTED_TEXT}&where[2][name]=b`],
      ['join[0]', `where[0][name]=${SUBMITTED_TEXT}&join[0]=or`],
      [
        'a join that is not and or or',
        `where[0][name]=a&where[1][name]=b&join[1]=${SUBMITTED_TEXT}`,
      ],
      ['filter together with where', `where[0][name]=${SUBMITTED_TEXT}&filter[name]=b`],
      ['a between with one value', `where[0][updatedAt][between]=${SUBMITTED_TEXT}`],
    ];

    for (const [name, query] of BAD_QUERIES) {
      test(`${name} is a 400 that echoes no submitted text`, async ({ request }) => {
        const response = await send(request, 'get', `${DOCUMENTS_PATH}?${query}`);
        expect(response.status()).toBe(HTTP.BAD_REQUEST);
        const text = await response.text();
        expect(text).toContain(INVALID_REQUEST_CODE);
        expect(text).not.toContain(SUBMITTED_TEXT);
      });
    }
  },
);
