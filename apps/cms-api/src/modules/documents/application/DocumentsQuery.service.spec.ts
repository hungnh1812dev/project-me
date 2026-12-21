import { profileType, rawRecord } from '../../../../test/fixtures/Masking.fixture';
import { DOMAIN_ERROR_KINDS } from '../../../common/errors/Domain.errors';
import { FieldSelection, type ActorContext, type RolePolicy } from '../../access';
import { DOCUMENT_ERROR_MESSAGES } from '../domain/Documents.constants';
import { DocumentsQueryService } from './DocumentsQuery.service';

const ROLE: RolePolicy = {
  id: 1,
  slug: 'reader',
  rank: 10,
  isSystem: false,
  policyVersion: 1,
  permissions: [],
};
const TYPE = profileType();
const ACTOR: ActorContext = { kind: 'account', accountId: 7, role: ROLE };

interface Fakes {
  isContentType?: boolean;
  canReadDrafts?: boolean;
  isReadAllowed?: boolean;
  isDraftAndPublish?: boolean;
  isLinkOnly?: boolean;
  isWriter?: boolean;
  /** Counts repository `list` calls. */
  listCalls?: { count: number };
  /** Row `findOne` and `list` return. */
  row?: { version: number; publishedAt: Date | null; counterpartVersion: number | null };
}

function build(fakes: Fakes = {}) {
  const storedRow = () => fakes.row && { ...rawRecord(TYPE, 2).record, ...fakes.row };
  const evaluator = {
    canReadDrafts: () => fakes.canReadDrafts ?? true,
    canWriteAny: () => fakes.isWriter ?? false,
    rowFilter: () => ({ allowed: fakes.isReadAllowed ?? true, where: null }),
    fieldsFor: () => ({ readable: FieldSelection.ALL }),
  };
  return new DocumentsQueryService(
    {
      policy: () =>
        Promise.resolve({
          catalog: { isContentType: () => fakes.isContentType ?? true },
          evaluator,
        }),
    } as never,
    {
      registry: () =>
        Promise.resolve({
          resolve: () => ({
            ...TYPE,
            definition: {
              ...TYPE.definition,
              draftAndPublish: fakes.isDraftAndPublish ?? true,
              linkOnly: fakes.isLinkOnly ?? false,
            },
          }),
        }),
    } as never,
    {
      findOne: () => Promise.resolve(storedRow()),
      list: () => {
        if (fakes.listCalls) fakes.listCalls.count += 1;
        return Promise.resolve({
          documents: fakes.row ? [storedRow()] : [],
          total: 1,
        });
      },
    } as never,
    { embed: () => Promise.resolve() } as never,
  );
}

const LIST_QUERY = {
  status: 'draft',
  filters: [],
  sort: [],
  page: 1,
  pageSize: 10,
} as never;

describe('DocumentsQueryService.get', () => {
  it('answers an unknown content type with the default 404', async () => {
    await expect(
      build({ isContentType: false }).get(ACTOR, 'x', 'id', 'published'),
    ).rejects.toMatchObject({
      kind: DOMAIN_ERROR_KINDS.NOT_FOUND,
      hasMessage: false,
    });
  });

  it('refuses drafts the actor may not read', async () => {
    await expect(
      build({ canReadDrafts: false }).get(ACTOR, 'x', 'id', 'draft'),
    ).rejects.toMatchObject({
      kind: DOMAIN_ERROR_KINDS.FORBIDDEN,
      message: DOCUMENT_ERROR_MESSAGES.DRAFTS_FORBIDDEN,
    });
  });

  it('refuses an actor without read permission', async () => {
    await expect(
      build({ isReadAllowed: false }).get(ACTOR, 'x', 'id', 'published'),
    ).rejects.toMatchObject({ kind: DOMAIN_ERROR_KINDS.FORBIDDEN });
  });

  it('answers a missing row with 404 DOCUMENT_NOT_FOUND', async () => {
    await expect(build().get(ACTOR, 'x', 'id', 'published')).rejects.toMatchObject({
      kind: DOMAIN_ERROR_KINDS.NOT_FOUND,
      errorCode: 'DOCUMENT_NOT_FOUND',
      message: DOCUMENT_ERROR_MESSAGES.NOT_FOUND,
    });
  });
});

describe('DocumentsQueryService.getSingle (CE-10)', () => {
  const ROW = { version: 2, publishedAt: new Date(), counterpartVersion: 2 };

  it('answers null when the type has no document in that status', async () => {
    await expect(build().getSingle(ACTOR, 'x', 'published')).resolves.toBeNull();
  });

  it('answers the document as a serialized record', async () => {
    const record = await build({ row: ROW }).getSingle(ACTOR, 'x', 'published');
    expect(record).toMatchObject({ version: 2 });
  });

  it('keeps the refusals of an item read', async () => {
    await expect(
      build({ isContentType: false }).getSingle(ACTOR, 'x', 'published'),
    ).rejects.toMatchObject({
      kind: DOMAIN_ERROR_KINDS.NOT_FOUND,
    });
    await expect(
      build({ canReadDrafts: false }).getSingle(ACTOR, 'x', 'draft'),
    ).rejects.toMatchObject({
      kind: DOMAIN_ERROR_KINDS.FORBIDDEN,
    });
    await expect(
      build({ isReadAllowed: false }).getSingle(ACTOR, 'x', 'published'),
    ).rejects.toMatchObject({
      kind: DOMAIN_ERROR_KINDS.FORBIDDEN,
    });
  });
});

describe('DocumentsQueryService publishState (SPEC §16.2)', () => {
  const DRAFT_ROW = { version: 4, publishedAt: null, counterpartVersion: 3 };
  const PUBLISHED_ROW = { version: 3, publishedAt: new Date(), counterpartVersion: 4 };

  it('marks a draft row with a different published version as modified', async () => {
    const record = await build({ row: DRAFT_ROW }).get(ACTOR, 'x', 'id', 'draft');
    expect(record.publishState).toBe('modified');
  });

  it('marks equal versions as published, on either row', async () => {
    const equal = { ...DRAFT_ROW, counterpartVersion: 4 };
    expect((await build({ row: equal }).get(ACTOR, 'x', 'id', 'draft')).publishState).toBe(
      'published',
    );
    const publishedSide = { ...PUBLISHED_ROW, version: 4 };
    expect(
      (await build({ row: publishedSide }).get(ACTOR, 'x', 'id', 'published')).publishState,
    ).toBe('published');
  });

  it('marks a draft without a published row as draft', async () => {
    const row = { ...DRAFT_ROW, counterpartVersion: null };
    expect((await build({ row }).get(ACTOR, 'x', 'id', 'draft')).publishState).toBe('draft');
  });

  it('reads the state of the published row too', async () => {
    const record = await build({ row: PUBLISHED_ROW }).get(ACTOR, 'x', 'id', 'published');
    expect(record.publishState).toBe('modified');
  });

  it('adds the state to every list item', async () => {
    const page = await build({ row: DRAFT_ROW }).list(ACTOR, 'x', LIST_QUERY);
    expect(page.data.map((record) => record.publishState)).toEqual(['modified']);
  });

  it('leaves the key out for an actor who may not read drafts', async () => {
    const record = await build({ row: PUBLISHED_ROW, canReadDrafts: false }).get(
      ACTOR,
      'x',
      'id',
      'published',
    );
    expect('publishState' in record).toBe(false);
  });

  it('leaves the key out for a type without draft and publish', async () => {
    const record = await build({ row: DRAFT_ROW, isDraftAndPublish: false }).get(
      ACTOR,
      'x',
      'id',
      'draft',
    );
    expect('publishState' in record).toBe(false);
  });
});

describe('DocumentsQueryService link-only lists (CM-13)', () => {
  it('refuses the list of a link-only type to a non-writer before any query', async () => {
    const listCalls = { count: 0 };
    await expect(
      build({ isLinkOnly: true, listCalls }).list(ACTOR, 'x', LIST_QUERY),
    ).rejects.toMatchObject({
      kind: DOMAIN_ERROR_KINDS.FORBIDDEN,
      errorCode: 'DOCUMENT_LIST_NOT_ALLOWED',
      message: DOCUMENT_ERROR_MESSAGES.LIST_NOT_ALLOWED,
    });
    expect(listCalls.count).toBe(0);
  });

  it('keeps the plain read refusal for an actor without read', async () => {
    await expect(
      build({ isLinkOnly: true, isReadAllowed: false }).list(ACTOR, 'x', LIST_QUERY),
    ).rejects.toMatchObject({ kind: DOMAIN_ERROR_KINDS.FORBIDDEN, hasMessage: false });
  });

  it('lists a link-only type for a writer and a plain type for a non-writer', async () => {
    const listCalls = { count: 0 };
    await build({ isLinkOnly: true, isWriter: true, listCalls }).list(ACTOR, 'x', LIST_QUERY);
    await build({ listCalls }).list(ACTOR, 'x', LIST_QUERY);
    expect(listCalls.count).toBe(2);
  });

  it('reads a link-only document by id for a non-writer', async () => {
    const record = await build({
      isLinkOnly: true,
      row: { version: 1, publishedAt: new Date(), counterpartVersion: null },
    }).get(ACTOR, 'x', 'id', 'published');
    expect(record).toBeDefined();
  });

  it.each([
    [true, false, false],
    [true, true, true],
    [false, false, true],
  ])('canList: linkOnly %s, writer %s -> %s', async (isLinkOnly, isWriter, expected) => {
    expect(await build({ isLinkOnly, isWriter }).canList(ACTOR, 'x')).toBe(expected);
  });
});
