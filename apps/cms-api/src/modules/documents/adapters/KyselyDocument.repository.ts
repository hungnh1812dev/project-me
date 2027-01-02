import { Injectable } from '@nestjs/common';
import { sql, type Kysely, type SqlBool } from 'kysely';

import type { UnitOfWork } from '../../../infrastructure/database/TransactionRunner.port';
import type { RowCondition } from '../../access';
import {
  projectTable,
  selectedColumns,
} from '../../access/domain/field-access/FieldProjection.rules';
import {
  CONTENT_DB_SCHEMA,
  ContentRegistry,
  type ComponentTrees,
  type ContentDocument,
  type DocumentRef,
  type InsertTreeInput,
  type LoadTreesQuery,
  type RegisteredContentType,
  type ReplaceTreeInput,
} from '../../content-engine';
import { ContentDbProvider } from '../../content-engine/adapters/ContentDatabase.adapter';
import { KyselyContentRepository } from '../../content-engine/adapters/KyselyContent.repository';
import { contentTrxOf } from '../../content-engine/adapters/KyselyContentTransactionRunner.adapter';
import {
  loadComponentTrees,
  type ContentDatabase,
} from '../../content-engine/adapters/TreeLoader.adapter';
import { toDocument } from '../../content-engine/domain/ContentRowMapping.rules';
import type {
  DocumentLookup,
  DocumentRepository,
  DocumentRowSelector,
  DocumentWithCounterpart,
  ListedDocuments,
  ListSelection,
  RecordReadAccess,
} from '../application/Documents.port';
import { SORT_DEFAULT } from '../domain/Documents.constants';
import {
  counterpartVersionSql,
  DERIVED_COLUMN_ALIASES,
  draftIdSql,
  filterGroupsExpression,
  sortTarget,
} from './DocumentFilterSql.adapter';

/** First key of the advisory lock that serialises creates of one single type (second key: its slug). */
const SINGLE_CREATE_LOCK_CLASS = 4307;

/** Tie-break of every list order, so pages never overlap. */
const LIST_TIEBREAK_COLUMN = 'id';

/** The sort asked for, then the default order for its ties (CE-20), each field once. */
function withDefaultOrder(sort: ListSelection['sort']): ListSelection['sort'] {
  const rest = SORT_DEFAULT.filter((key) => !sort.some(({ path }) => path === key.path));
  return [...sort, ...rest];
}

type Db = Kysely<ContentDatabase>;
type Predicate = RowCondition;

/**
 * Kysely implementation of `DocumentRepository`. Table and column names come
 * only from the registry plans and the field projection (unreadable columns
 * are never selected); every value is a bound parameter.
 */
@Injectable()
export class KyselyDocumentRepository implements DocumentRepository {
  constructor(
    private readonly content: ContentDbProvider,
    private readonly registry: ContentRegistry,
  ) {}

  async insertTree(unit: UnitOfWork, slug: string, input: InsertTreeInput): Promise<number> {
    return (await this.trees()).insertTree(unit, slug, input);
  }

  async insertTrees(
    unit: UnitOfWork,
    slug: string,
    inputs: readonly InsertTreeInput[],
  ): Promise<number[]> {
    return (await this.trees()).insertTrees(unit, slug, inputs);
  }

  async loadTrees(
    unit: UnitOfWork,
    slug: string,
    query: LoadTreesQuery,
  ): Promise<ContentDocument[]> {
    return (await this.trees()).loadTrees(unit, slug, query);
  }

  async replaceTree(
    unit: UnitOfWork,
    slug: string,
    ref: DocumentRef,
    input: ReplaceTreeInput,
  ): Promise<number> {
    return (await this.trees()).replaceTree(unit, slug, ref, input);
  }

  async list(type: RegisteredContentType, selection: ListSelection): Promise<ListedDocuments> {
    const { access, filters, sort, page, pageSize } = selection;
    const predicates = [
      statusPredicate(selection.status),
      selection.rowCondition,
      filterGroupsExpression(type, filters),
    ].filter((predicate) => predicate !== null);
    const sorts = withDefaultOrder(sort).map((key) => sortTarget(type, key));

    const projected = projectTable(type.root, access.fields);
    const db = this.content.db.withSchema(CONTENT_DB_SCHEMA);
    const table = type.root.plan.name;

    let rowsQuery = db
      .selectFrom(table)
      .select(selectedColumns(projected, access))
      .$if(selection.includePublishState === true, (query) =>
        query.select(counterpartVersionSql(table).as(DERIVED_COLUMN_ALIASES.counterpartVersion)),
      )
      .$if(selection.includeDraftId === true, (query) =>
        query.select(draftIdSql(table).as(DERIVED_COLUMN_ALIASES.draftId)),
      );
    let countQuery = db.selectFrom(table).select(sql<string>`count(*)`.as('total'));
    for (const predicate of predicates) {
      rowsQuery = rowsQuery.where(predicate);
      countQuery = countQuery.where(predicate);
    }
    for (const target of sorts) {
      rowsQuery = rowsQuery.orderBy(target.expression, (order) =>
        (target.direction === 'desc' ? order.desc() : order.asc()).nullsLast(),
      );
    }
    const rows = await rowsQuery
      .orderBy(LIST_TIEBREAK_COLUMN)
      .limit(pageSize)
      .offset((page - 1) * pageSize)
      .execute();
    const counted = await countQuery.executeTakeFirstOrThrow();

    // Rows without components (REST list) skip the one query per component table.
    const trees =
      selection.withComponents === false
        ? new Map<number, ComponentTrees>()
        : await loadComponentTrees(
            this.content.db,
            projected,
            rows.map((row) => row.id as number),
          );
    return {
      documents: rows.map((row) =>
        withCounterpart(toDocument(projected, row, trees.get(row.id as number) ?? {}), row, {
          includePublishState: selection.includePublishState === true,
          includeDraftId: selection.includeDraftId === true,
        }),
      ),
      total: Number(counted.total),
    };
  }

  async findOne(
    type: RegisteredContentType,
    access: RecordReadAccess,
    lookup: DocumentLookup,
    rowCondition: RowCondition | null,
    unit?: UnitOfWork,
    options?: { includePublishState?: boolean; includeDraftId?: boolean },
  ): Promise<DocumentWithCounterpart | undefined> {
    const projected = projectTable(type.root, access.fields);
    const raw = this.handle(unit);
    const includes = {
      includePublishState: options?.includePublishState === true,
      includeDraftId: options?.includeDraftId === true,
    };
    const table = type.root.plan.name;
    let query = raw
      .withSchema(CONTENT_DB_SCHEMA)
      .selectFrom(type.root.plan.name)
      .select(selectedColumns(projected, access))
      .$if(includes.includePublishState, (builder) =>
        builder.select(counterpartVersionSql(table).as(DERIVED_COLUMN_ALIASES.counterpartVersion)),
      )
      .$if(includes.includeDraftId, (builder) =>
        builder.select(draftIdSql(table).as(DERIVED_COLUMN_ALIASES.draftId)),
      );
    const predicates =
      'rowId' in lookup
        ? [sql<SqlBool>`${sql.ref('id')} = ${lookup.rowId}`]
        : [
            sql<SqlBool>`${sql.ref('document_id')} = ${lookup.documentId}`,
            statusPredicate(lookup.status),
          ];
    for (const predicate of [...predicates, rowCondition]) {
      if (predicate !== null) query = query.where(predicate);
    }
    const row = await query.limit(1).executeTakeFirst();
    if (row === undefined) return undefined;
    const trees = await loadComponentTrees(raw, projected, [row.id as number]);
    return withCounterpart(
      toDocument(projected, row, trees.get(row.id as number) ?? {}),
      row,
      includes,
    );
  }

  async findVersion(
    type: RegisteredContentType,
    selector: DocumentRowSelector,
    unit?: UnitOfWork,
  ): Promise<number | undefined> {
    const row = await this.selectRows(this.handle(unit), type, selector)
      .select('version')
      .executeTakeFirst();
    return row === undefined ? undefined : (row.version as number);
  }

  async bumpVersion(
    unit: UnitOfWork,
    type: RegisteredContentType,
    selector: DocumentRowSelector,
    expectedVersion: number,
  ): Promise<{ id: number } | undefined> {
    let update = this.handle(unit)
      .withSchema(CONTENT_DB_SCHEMA)
      .updateTable(type.root.plan.name)
      .set({ version: sql<number>`${sql.ref('version')} + 1` });
    for (const predicate of [
      ...selectorPredicates(selector),
      sql<SqlBool>`${sql.ref('version')} = ${expectedVersion}`,
    ]) {
      update = update.where(predicate);
    }
    const updated = await update.returning('id').executeTakeFirst();
    return updated === undefined ? undefined : { id: updated.id as number };
  }

  async lockTypeIsEmpty(unit: UnitOfWork, type: RegisteredContentType): Promise<boolean> {
    const db = this.handle(unit);
    await sql`select pg_advisory_xact_lock(${SINGLE_CREATE_LOCK_CLASS}, hashtext(${type.definition.slug}))`.execute(
      db,
    );
    const row = await db
      .withSchema(CONTENT_DB_SCHEMA)
      .selectFrom(type.root.plan.name)
      .select('id')
      .limit(1)
      .executeTakeFirst();
    return row === undefined;
  }

  async findSingleDocumentId(
    unit: UnitOfWork,
    type: RegisteredContentType,
  ): Promise<string | undefined> {
    let query = this.handle(unit).withSchema(CONTENT_DB_SCHEMA).selectFrom(type.root.plan.name);
    const status = statusPredicate(type.definition.draftAndPublish ? 'draft' : null);
    if (status !== null) query = query.where(status);
    const row = await query
      .select('document_id')
      .orderBy('updated_at', 'desc')
      .orderBy('id', 'desc')
      .limit(1)
      .forUpdate()
      .executeTakeFirst();
    return row === undefined ? undefined : (row.document_id as string);
  }

  async lockRow(
    unit: UnitOfWork,
    type: RegisteredContentType,
    selector: DocumentRowSelector,
  ): Promise<{ id: number; version: number } | undefined> {
    const row = await this.selectRows(this.handle(unit), type, selector)
      .select(['id', 'version'])
      .forUpdate()
      .executeTakeFirst();
    return row === undefined ? undefined : { id: row.id as number, version: row.version as number };
  }

  async findRowIds(
    unit: UnitOfWork,
    type: RegisteredContentType,
    selector: DocumentRowSelector,
  ): Promise<number[]> {
    const rows = await this.selectRows(this.handle(unit), type, selector).select('id').execute();
    return rows.map((row) => row.id as number);
  }

  async lockRowIds(
    unit: UnitOfWork,
    type: RegisteredContentType,
    selector: DocumentRowSelector,
  ): Promise<number[]> {
    const rows = await this.selectRows(this.handle(unit), type, selector)
      .select('id')
      .forUpdate()
      .execute();
    return rows.map((row) => row.id as number);
  }

  async isRowInScope(
    unit: UnitOfWork,
    type: RegisteredContentType,
    rowId: number,
    rowCondition: RowCondition,
  ): Promise<boolean> {
    const row = await this.handle(unit)
      .withSchema(CONTENT_DB_SCHEMA)
      .selectFrom(type.root.plan.name)
      .select('id')
      .where(sql<SqlBool>`${sql.ref('id')} = ${rowId}`)
      .where(rowCondition)
      .executeTakeFirst();
    return row !== undefined;
  }

  async deleteRows(
    unit: UnitOfWork,
    type: RegisteredContentType,
    selector: DocumentRowSelector,
  ): Promise<number> {
    let remove = this.handle(unit).withSchema(CONTENT_DB_SCHEMA).deleteFrom(type.root.plan.name);
    for (const predicate of selectorPredicates(selector)) {
      remove = remove.where(predicate);
    }
    const removed = await remove.returning('id').execute();
    return removed.length;
  }

  async setVersionAndEditor(
    unit: UnitOfWork,
    type: RegisteredContentType,
    rowId: number,
    change: { version: number; updatedBy: number },
  ): Promise<void> {
    await this.handle(unit)
      .withSchema(CONTENT_DB_SCHEMA)
      .updateTable(type.root.plan.name)
      .set({ version: change.version, updated_by: change.updatedBy })
      .where(sql<SqlBool>`${sql.ref('id')} = ${rowId}`)
      .execute();
  }

  private async trees(): Promise<KyselyContentRepository> {
    return new KyselyContentRepository(await this.registry.registry());
  }

  /** The unit's transaction, or the pool for a read outside one. */
  private handle(unit: UnitOfWork | undefined): Db {
    return unit === undefined ? this.content.db : contentTrxOf(unit);
  }

  private selectRows(db: Db, type: RegisteredContentType, selector: DocumentRowSelector) {
    let query = db.withSchema(CONTENT_DB_SCHEMA).selectFrom(type.root.plan.name);
    for (const predicate of selectorPredicates(selector)) {
      query = query.where(predicate);
    }
    return query;
  }
}

function withCounterpart(
  document: ContentDocument,
  row: Record<string, unknown>,
  includes: { includePublishState: boolean; includeDraftId: boolean },
): DocumentWithCounterpart {
  return {
    ...document,
    ...(includes.includePublishState && {
      counterpartVersion: (row[DERIVED_COLUMN_ALIASES.counterpartVersion] as number | null) ?? null,
    }),
    ...(includes.includeDraftId && { draftId: row[DERIVED_COLUMN_ALIASES.draftId] as number }),
  };
}

function statusPredicate(status: 'draft' | 'published' | null): Predicate | null {
  if (status === null) return null;
  return sql<SqlBool>`${sql.ref('published_at')} ${
    status === 'draft' ? sql`is null` : sql`is not null`
  }`;
}

function selectorPredicates(selector: DocumentRowSelector): Predicate[] {
  return [
    sql<SqlBool>`${sql.ref('document_id')} = ${selector.documentId}`,
    statusPredicate(selector.status),
    selector.rowCondition,
  ].filter((predicate) => predicate !== null);
}
