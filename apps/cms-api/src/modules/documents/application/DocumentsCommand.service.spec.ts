import { DOMAIN_ERROR_KINDS } from '../../../common/errors/Domain.errors';
import type { ActorContext, RolePolicy } from '../../access';
import { DocumentNotFoundError } from '../../content-engine';
import { DOCUMENT_ERROR_CODES } from '../domain/Documents.constants';
import { DocumentsCommandService } from './DocumentsCommand.service';
import { SINGLE_DOCUMENT, SingleDocumentService } from './SingleDocument.service';

const ROLE: RolePolicy = {
  id: 1,
  slug: 'editor',
  rank: 10,
  isSystem: false,
  policyVersion: 1,
  permissions: [],
};
const ACTOR: ActorContext = { kind: 'account', accountId: 7, role: ROLE };
const NOW_MS = 1_700_000_000_000;
const UNIT = { afterCommit: () => undefined };
const SLUG = 'article';
const DOC = 'doc-1';

interface Fakes {
  singleDocumentId?: string;
  canCreate?: boolean;
  isRowBumped?: boolean;
  hasDraftAndPublish?: boolean;
  kind?: 'single' | 'collection';
  isTypeEmpty?: boolean;
  replaceTree?: () => Promise<number>;
}

function build(fakes: Fakes = {}) {
  const documents = {
    insertTree: jest.fn(() => Promise.resolve(5)),
    lockTypeIsEmpty: jest.fn(() => Promise.resolve(fakes.isTypeEmpty ?? true)),
    bumpVersion: jest.fn(() =>
      Promise.resolve(fakes.isRowBumped === false ? undefined : { id: 5 }),
    ),
    replaceTree: jest.fn(fakes.replaceTree ?? (() => Promise.resolve(5))),
    findVersion: jest.fn(() => Promise.resolve(undefined)),
    findOne: jest.fn(() => Promise.resolve(undefined)),
    findSingleDocumentId: jest.fn(() => Promise.resolve(fakes.singleDocumentId)),
  };
  const type = {
    definition: {
      draftAndPublish: fakes.hasDraftAndPublish ?? true,
      kind: fakes.kind ?? 'collection',
    },
    root: {
      plan: { name: SLUG },
      columnsByField: new Map(),
      components: [],
    },
  };
  const evaluator = {
    can: () => fakes.canCreate ?? true,
    rowFilter: () => ({ allowed: true, where: null }),
    fieldsFor: () => ({
      readable: { kind: 'all' },
      writable: { kind: 'all' },
    }),
    canReadDrafts: () => true,
  };
  const service = new DocumentsCommandService(
    {
      policy: () =>
        Promise.resolve({
          catalog: { isContentType: () => true },
          evaluator,
        }),
    } as never,
    { registry: () => Promise.resolve({ resolve: () => type }) } as never,
    { run: (work: (unit: unknown) => Promise<unknown>) => work(UNIT) } as never,
    documents as never,
    {
      toStored: (_actor: unknown, _root: unknown, tree: unknown) => Promise.resolve(tree),
      embed: () => Promise.resolve(),
      richtextImageOrigins: () => Promise.resolve([]),
    } as never,
    { now: () => NOW_MS },
    new SingleDocumentService(documents as never),
  );
  return { service, documents };
}

describe('DocumentsCommandService', () => {
  it('refuses a reviewer and an actor without create permission', async () => {
    await expect(
      build().service.create(
        { kind: 'reviewer', accountId: 1, sessionId: 1, role: ROLE },
        SLUG,
        {},
      ),
    ).rejects.toMatchObject({ kind: DOMAIN_ERROR_KINDS.FORBIDDEN });
    await expect(build({ canCreate: false }).service.create(ACTOR, SLUG, {})).rejects.toMatchObject(
      { kind: DOMAIN_ERROR_KINDS.FORBIDDEN },
    );
  });

  it('creates the document of an empty single type under the type lock', async () => {
    const { service, documents } = build({ kind: 'single', isTypeEmpty: true });
    await service.create(ACTOR, SLUG, {});
    expect(documents.lockTypeIsEmpty).toHaveBeenCalledTimes(1);
    expect(documents.insertTree).toHaveBeenCalledTimes(1);
  });

  it('answers 409 DOCUMENT_SINGLE_EXISTS and writes nothing when a single type has a document', async () => {
    const { service, documents } = build({ kind: 'single', isTypeEmpty: false });
    await expect(service.create(ACTOR, SLUG, {})).rejects.toMatchObject({
      kind: DOMAIN_ERROR_KINDS.CONFLICT,
      errorCode: DOCUMENT_ERROR_CODES.SINGLE_EXISTS,
    });
    expect(documents.insertTree).not.toHaveBeenCalled();
  });

  it('never locks or checks a collection type on create', async () => {
    const { service, documents } = build({ kind: 'collection', isTypeEmpty: false });
    await service.create(ACTOR, SLUG, {});
    expect(documents.lockTypeIsEmpty).not.toHaveBeenCalled();
  });

  it('stamps a live row of a type without draft and publish with the clock', async () => {
    const { service, documents } = build({ hasDraftAndPublish: false });
    await service.create(ACTOR, SLUG, {});
    expect(documents.insertTree).toHaveBeenCalledWith(
      UNIT,
      SLUG,
      expect.objectContaining({ publishedAt: new Date(NOW_MS) }),
    );
  });

  it('answers 404 DOCUMENT_NOT_FOUND when the row vanishes before it is locked', async () => {
    const { service } = build({
      replaceTree: () =>
        Promise.reject(
          new DocumentNotFoundError(SLUG, {
            documentId: DOC,
            status: 'draft',
          }),
        ),
    });
    await expect(service.update(ACTOR, SLUG, { documentId: DOC }, 1, {})).rejects.toMatchObject({
      kind: DOMAIN_ERROR_KINDS.NOT_FOUND,
      errorCode: DOCUMENT_ERROR_CODES.NOT_FOUND,
    });
  });

  it('answers 404 when no row matches the version and the row is gone', async () => {
    await expect(
      build({ isRowBumped: false }).service.update(ACTOR, SLUG, { documentId: DOC }, 1, {}),
    ).rejects.toMatchObject({
      kind: DOMAIN_ERROR_KINDS.NOT_FOUND,
      errorCode: DOCUMENT_ERROR_CODES.NOT_FOUND,
    });
  });

  it("updates the type's one document when the target is the single document", async () => {
    const { service, documents } = build({ singleDocumentId: DOC });
    await service.update(ACTOR, SLUG, SINGLE_DOCUMENT, 1, {});
    expect(documents.bumpVersion).toHaveBeenCalledWith(
      UNIT,
      expect.anything(),
      expect.objectContaining({ documentId: DOC }),
      1,
    );
  });

  it('answers 404 for a single type with no document', async () => {
    await expect(build().service.update(ACTOR, SLUG, SINGLE_DOCUMENT, 1, {})).rejects.toMatchObject(
      {
        errorCode: DOCUMENT_ERROR_CODES.NOT_FOUND,
      },
    );
  });
});
