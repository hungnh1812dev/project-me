import { Inject, Injectable } from '@nestjs/common';

import { DOMAIN_ERROR_KINDS, DomainError } from '../../../common/errors/Domain.errors';
import {
  ACCESS_ERROR_CODES,
  AccessPolicyService,
  PermissionAction,
  QueryGuard,
  recordReadAccess,
  RecordSerializer,
  type ActorContext,
  type RowCondition,
  type SerializedRecord,
  type SerializedRowRecord,
} from '../../access';
import {
  ContentRegistry,
  type ContentStatus,
  type RegisteredContentType,
} from '../../content-engine';
import { DocumentMediaService } from '../../media';
import {
  DOCUMENT_ERROR_MESSAGES,
  isListOnlyKey,
  SORT_DEFAULT,
  type PublishState,
} from '../domain/Documents.constants';
import {
  documentNotFound,
  draftsForbidden,
  forbidden,
  listNotAllowed,
  unknownContentType,
} from '../domain/Documents.errors';
import type { ListDocumentsQuery } from '../domain/ListQuery.rules';
import { publishStateOf } from '../domain/PublishState.rules';
import {
  DOCUMENT_REPOSITORY,
  type DocumentRepository,
  type DocumentWithCounterpart,
  type RecordReadAccess,
} from './Documents.port';

/**
 * A serialized record; `publishState` is present only for draft readers of
 * draft-and-publish types (SPEC §16.2), `id` (the draft row's id, CE-19) only
 * on the REST answers for a signed-in actor.
 */
export type DocumentRecord = SerializedRecord & { publishState?: PublishState; id?: number };

/** A list row (REST list): the same without `components`, which only the detail read carries. */
export type DocumentRowRecord = SerializedRowRecord & { publishState?: PublishState; id?: number };

export interface DocumentPage<R = DocumentRecord> {
  data: R[];
  meta: { page: number; pageSize: number; total: number };
}

export type DocumentRowPage = DocumentPage<DocumentRowRecord>;

/** Sets `publishState` on each serialized row, from the row it came from, when the reads carry it. */
function markPublishState(
  records: readonly { publishState?: PublishState }[],
  documents: readonly DocumentWithCounterpart[],
  scope: Pick<ReadScope, 'includesPublishState'>,
): void {
  if (!scope.includesPublishState) return;
  records.forEach((record, index) => {
    const document = documents[index];
    if (document !== undefined) record.publishState = publishStateOfRow(document);
  });
}

/** Sets `id` on each serialized row, the draft row's id of the row it came from. */
function markDraftId(
  records: readonly { id?: number }[],
  documents: readonly DocumentWithCounterpart[],
  scope: Pick<ReadScope, 'includesDraftId'>,
): void {
  if (!scope.includesDraftId) return;
  records.forEach((record, index) => {
    const draftId = documents[index]?.draftId;
    if (draftId !== undefined) record.id = draftId;
  });
}

/** Everything one read needs, decided before any SQL runs. */
interface ReadScope {
  type: RegisteredContentType;
  access: RecordReadAccess;
  /** Row-level conditions of the actor's `read` rows (SPEC §8.3); null = every row. */
  rowCondition: RowCondition | null;
  /** The copy to read; null for a type without draft and publish. */
  status: ContentStatus | null;
  /** CM-13: false for a link-only type and an actor with no write action. */
  canList: boolean;
  /** Whether the reads carry `publishState`: draft readers of a draft-and-publish type. */
  includesPublishState: boolean;
  /** Whether the reads carry `id`: REST answers for every actor but an anonymous one (CE-19). */
  includesDraftId: boolean;
}

/** Which API asks: the list-only keys (`id`, `publishState`) belong to REST only. */
type ReadSurface = 'rest' | 'graphql';

/**
 * SPEC §9 document reads. Every read follows the same order:
 * 1. the actor needs `read` (403) and, for `status=draft`, read + update (403);
 *    a list of a link-only type also needs a write action (403, CM-13);
 * 2. fields: `fieldsFor().readable` -> `recordReadAccess` -> projected
 *    columns, so a masked column is never selected (D3);
 * 3. `QueryGuard` checks filter and sort fields before any SQL (400);
 * 4. the repository reads: status + the actor's row conditions + filters;
 * 5. `RecordSerializer` builds every body.
 * The slug is only a registry lookup key; table and column names come from
 * the registry plan.
 */
@Injectable()
export class DocumentsQueryService {
  constructor(
    private readonly access: AccessPolicyService,
    private readonly registry: ContentRegistry,
    @Inject(DOCUMENT_REPOSITORY) private readonly documents: DocumentRepository,
    private readonly media: DocumentMediaService,
  ) {}

  /** Full records with their component items (GraphQL list and single-type roots). */
  async list(actor: ActorContext, slug: string, query: ListDocumentsQuery): Promise<DocumentPage> {
    const { scope, documents, total } = await this.readList(actor, slug, query, 'graphql');
    const records: DocumentRecord[] = new RecordSerializer(scope.type).serializeMany(
      documents,
      scope.access,
    );
    await this.media.embed(scope.type.root, records, actor);
    markPublishState(records, documents, scope);
    return { data: records, meta: { page: query.page, pageSize: query.pageSize, total } };
  }

  /** REST list rows: root values and system fields only; components are read by the detail route. */
  async listRows(
    actor: ActorContext,
    slug: string,
    query: ListDocumentsQuery,
  ): Promise<DocumentRowPage> {
    const { scope, documents, total } = await this.readList(actor, slug, query, 'rest');
    const rows: DocumentRowRecord[] = new RecordSerializer(scope.type).serializeRowMany(
      documents,
      scope.access,
    );
    await this.media.embed(scope.type.root, rows, actor);
    markPublishState(rows, documents, scope);
    markDraftId(rows, documents, scope);
    return { data: rows, meta: { page: query.page, pageSize: query.pageSize, total } };
  }

  /** The checks, the field guard and the reads shared by both lists; nothing is serialized here. */
  private async readList(
    actor: ActorContext,
    slug: string,
    query: ListDocumentsQuery,
    surface: ReadSurface,
  ): Promise<{ scope: ReadScope; documents: DocumentWithCounterpart[]; total: number }> {
    const scope = await this.scope(actor, slug, query.status, surface);
    const { type, access } = scope;
    if (!scope.canList) throw listNotAllowed();

    new QueryGuard(type).assert(
      this.guardedPaths(scope, surface, {
        filter: query.filters.map((clause) => clause.path),
        sort: query.sort.map((key) => key.path),
      }),
      access,
    );
    const { documents, total } = await this.documents.list(type, {
      access,
      status: scope.status,
      rowCondition: scope.rowCondition,
      filters: query.filters,
      sort: query.sort,
      page: query.page,
      pageSize: query.pageSize,
      includePublishState: scope.includesPublishState,
      includeDraftId: scope.includesDraftId,
      withComponents: surface === 'graphql',
    });
    return { scope, documents, total };
  }

  /**
   * The list-only keys (CE-19, CE-20) are checked here, before `QueryGuard`,
   * which only knows the fields of the type: a key this actor, status or
   * surface may not use is refused on REST; on GraphQL it stays in the paths
   * and the guard answers it like any unknown field. The guard gets only the
   * other paths.
   */
  private guardedPaths(
    scope: ReadScope,
    surface: ReadSurface,
    paths: { filter: string[]; sort: string[] },
  ): { filter: string[]; sort: string[] } {
    if (surface === 'graphql') return paths;
    const isAllowed = (path: string): boolean =>
      path === 'id'
        ? scope.includesDraftId
        : scope.includesPublishState && scope.status === 'draft';
    const keep = (path: string): boolean => {
      if (!isListOnlyKey(path)) return true;
      if (!isAllowed(path)) throw listOnlyKeyRefused();
      return false;
    };
    return { filter: paths.filter.filter(keep), sort: paths.sort.filter(keep) };
  }

  /** CM-13: a link-only type is listed only by an actor with a write action; the list refuses before any query. */
  async canList(actor: ActorContext, slug: string): Promise<boolean> {
    const { catalog, evaluator } = await this.access.policy();
    if (!catalog.isContentType(slug)) return false;
    const type = (await this.registry.registry()).resolve(slug);
    return isListable(type, evaluator.canWriteAny(actor, slug));
  }

  /** 404 when no such row is visible to the actor (also when a row condition hides it). */
  async get(
    actor: ActorContext,
    slug: string,
    documentId: string,
    status: ContentStatus,
    surface: ReadSurface = 'graphql',
  ): Promise<DocumentRecord> {
    const scope = await this.scope(actor, slug, status, surface);
    const { type, access } = scope;

    const document = await this.documents.findOne(
      type,
      access,
      { documentId, status: scope.status },
      scope.rowCondition,
      undefined,
      { includePublishState: scope.includesPublishState, includeDraftId: scope.includesDraftId },
    );
    if (document === undefined) {
      throw documentNotFound();
    }
    const record: DocumentRecord = new RecordSerializer(type).serialize(document, access);
    await this.media.embed(type.root, [record], actor);
    markRecord(record, document, scope);
    return record;
  }

  /**
   * CE-10: the type's most recently updated document in `status`, read like `get`, or `null`.
   * A single type has no list: no filter, sort or paging reaches the repository.
   */
  async getSingle(
    actor: ActorContext,
    slug: string,
    status: ContentStatus,
  ): Promise<DocumentRecord | null> {
    const scope = await this.scope(actor, slug, status, 'rest');
    const { type, access } = scope;
    const { documents } = await this.documents.list(type, {
      access,
      status: scope.status,
      rowCondition: scope.rowCondition,
      filters: [],
      sort: SORT_DEFAULT,
      page: 1,
      pageSize: 1,
      includePublishState: scope.includesPublishState,
      includeDraftId: scope.includesDraftId,
    });
    const [document] = documents;
    if (document === undefined) return null;
    const record: DocumentRecord = new RecordSerializer(type).serialize(document, access);
    await this.media.embed(type.root, [record], actor);
    markRecord(record, document, scope);
    return record;
  }

  private async scope(
    actor: ActorContext,
    slug: string,
    status: ContentStatus,
    surface: ReadSurface,
  ): Promise<ReadScope> {
    const { catalog, evaluator } = await this.access.policy();
    if (!catalog.isContentType(slug)) throw unknownContentType();
    if (status === 'draft' && !evaluator.canReadDrafts(actor, slug)) {
      throw draftsForbidden();
    }
    const rowFilter = evaluator.rowFilter(actor, PermissionAction.read, slug);
    if (!rowFilter.allowed) throw forbidden();

    const type = (await this.registry.registry()).resolve(slug);
    const readable = evaluator.fieldsFor(actor, slug).readable;
    const draftAndPublish = type.definition.draftAndPublish;
    return {
      type,
      access: recordReadAccess(actor, readable),
      rowCondition: rowFilter.where,
      canList: isListable(type, evaluator.canWriteAny(actor, slug)),
      status: draftAndPublish ? status : null,
      includesPublishState: draftAndPublish && evaluator.canReadDrafts(actor, slug),
      includesDraftId: surface === 'rest' && actor.kind !== 'anonymous',
    };
  }
}

function isListable(type: RegisteredContentType, isWriter: boolean): boolean {
  return !type.definition.linkOnly || isWriter;
}

/** 400 for a list-only key the actor, status or surface may not use; names no value. */
const listOnlyKeyRefused = () =>
  new DomainError({
    kind: DOMAIN_ERROR_KINDS.INVALID_INPUT,
    errorCode: ACCESS_ERROR_CODES.FIELD_NOT_READABLE,
    message: DOCUMENT_ERROR_MESSAGES.LIST_ONLY_KEY_REFUSED,
  });

/** Sets the derived keys one record carries. */
function markRecord(
  record: DocumentRecord,
  document: DocumentWithCounterpart,
  scope: Pick<ReadScope, 'includesPublishState' | 'includesDraftId'>,
): void {
  if (scope.includesPublishState) record.publishState = publishStateOfRow(document);
  if (scope.includesDraftId && document.draftId !== undefined) record.id = document.draftId;
}

/** A published row with no draft counterpart cannot occur; it reads as its own version. */
function publishStateOfRow(document: DocumentWithCounterpart): PublishState {
  const counterpart = document.counterpartVersion ?? null;
  if (document.publishedAt === null) return publishStateOf(document.version, counterpart);
  return publishStateOf(counterpart ?? document.version, document.version);
}
