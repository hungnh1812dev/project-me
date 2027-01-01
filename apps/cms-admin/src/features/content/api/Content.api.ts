import { API_ENDPOINTS } from '@config/Api.endpoints';
import type { PageMeta } from '@lib/Api.client';
import type { AxiosInstance } from 'axios';

import type { ContentType } from '../../content-types';
import {
  DOCUMENT_STATUS,
  EXPECTED_VERSION_KEY,
  LIST_DEFAULT_PAGE,
  LIST_DEFAULT_SORT,
  MASKED_FIELDS_KEY,
  type BulkAction,
  type DocumentReadMode,
  type ListFilterOperator,
  type ListJoin,
  type PublishState,
} from '../Content.constants';

export type FieldValueMap = Record<string, unknown>;

/** One component item as the API returns and accepts it. */
export interface ComponentItem {
  /** Omit for a new item; send the loaded uid back to keep the row. */
  componentUid?: string;
  values?: FieldValueMap;
  components?: Record<string, ComponentItem[]>;
}

/** A document as the caller may see it (masked fields are `"***"` / null). */
export interface DocumentRecord {
  /** The number of the document's draft row; absent when the caller may not read it (CE-19). */
  id?: number;
  documentId: string;
  version: number;
  values: FieldValueMap;
  components: Record<string, ComponentItem[] | null>;
  /** Paths (no item index) the caller's role cannot read. */
  maskedFields: string[];
  /** Only for draft readers of a draft-and-publish type (SPEC §16.2). */
  publishState?: PublishState;
}

/** The body of `GET /documents/collection/:slug/:id`. */
type DocumentBody = Omit<DocumentRecord, 'maskedFields'> &
  Record<typeof MASKED_FIELDS_KEY, string[]>;

export interface DocumentTree {
  values?: FieldValueMap;
  components?: Record<string, ComponentItem[]>;
}

/** What POST / PUT answer when the caller cannot read the row back. */
export interface WrittenRef {
  documentId: string;
  version: number;
}

/** One co-editor as `POST .../presence` returns it (the caller is included). */
export interface PresenceEntry {
  accountId: string;
  displayName: string;
  state: 'viewing' | 'editing';
  lastSeenAt: string;
}

/** One row of `GET /documents/collection/:slug` (system fields the caller may not see are absent). */
export interface DocumentListItem {
  /** The number of the document's draft row; absent when the caller may not read it (CE-19). */
  id?: number;
  documentId: string;
  version: number;
  updatedAt?: string;
  /** Only for draft readers of a draft-and-publish type (SPEC §16.2). */
  publishState?: PublishState;
  values: FieldValueMap;
}

export interface DocumentList {
  data: DocumentListItem[];
  meta: PageMeta;
}

/** One filter row: how it joins the row before it, the column path, the operator and its values. */
export interface ListCondition {
  join: ListJoin;
  path: string;
  op: ListFilterOperator;
  values: readonly string[];
}

export interface DocumentListQuery {
  page: number;
  pageSize: number;
  /** `-field` for descending; omitted = the API's default (`-updatedAt`). */
  sort?: string | undefined;
  /** The read mode asked as `status`; omitted when the type has no draft and publish and the caller can write. */
  status?: DocumentReadMode | undefined;
  /** Ordered filter rows sent as `where[i]` / `join[i]`; never combined with the old `filter[...]` form. */
  conditions?: readonly ListCondition[] | undefined;
}

/** `where[<i>][<path>][<op>]` and `join[<i>]` params of the ordered conditions (join is sent from the second on). */
function conditionParams(conditions: readonly ListCondition[]): Record<string, string | string[]> {
  const params: Record<string, string | string[]> = {};
  conditions.forEach(({ join, path, op, values }, index) => {
    params[`where[${index}][${path}][${op}]`] =
      values.length === 1 ? (values[0] ?? '') : [...values];
    if (index > 0) params[`join[${index}]`] = join;
  });
  return params;
}

/** An item of a bulk request: a new tree, or a reference to a document. */
export type BulkItem = DocumentTree | { documentId: string; expectedVersion?: number };

export interface BulkItemOk {
  index: number;
  status: 'ok';
  documentId: string;
  version?: number;
}

export interface BulkItemError {
  index: number;
  status: 'error';
  statusCode: number;
  errorCode: string;
  message: string;
}

/** Body of a successful bulk request (also an atomic one). */
export interface BulkResponse {
  atomic: boolean;
  succeeded: number;
  failed: number;
  results: (BulkItemOk | BulkItemError)[];
}

/** Content types and one document. Bearer via the interceptor. */
/** Totals over every draft-and-publish type, counted by cms-api at most every 30 minutes (CE-25). */
export interface DocumentStats {
  counts: { draft: number; modified: number; published: number };
  countedAt: string;
}

export function createContentApi(client: AxiosInstance) {
  const { CONTENT_TYPES, DOCUMENTS } = API_ENDPOINTS;
  const { SINGLE, COLLECTION } = DOCUMENTS;
  const statusParams = (readMode: DocumentReadMode) =>
    readMode === DOCUMENT_STATUS.DRAFT ? { params: { status: DOCUMENT_STATUS.DRAFT } } : {};
  return {
    getContentType: async (slug: string): Promise<ContentType> => {
      const { data } = await client.get<ContentType>(CONTENT_TYPES.ONE(slug));
      return data;
    },

    list: async (
      slug: string,
      { page, pageSize, sort, status, conditions = [] }: DocumentListQuery,
    ): Promise<DocumentList> => {
      const { data } = await client.get<DocumentList>(COLLECTION.BY_SLUG(slug), {
        params: {
          ...(page === LIST_DEFAULT_PAGE ? {} : { page }),
          pageSize,
          ...(sort === undefined || sort === LIST_DEFAULT_SORT ? {} : { sort }),
          ...(status === undefined ? {} : { status }),
          ...conditionParams(conditions),
        },
        paramsSerializer: { indexes: null },
      });
      return data;
    },

    bulk: async (
      slug: string,
      action: BulkAction,
      items: readonly BulkItem[],
      atomic: boolean,
    ): Promise<BulkResponse> => {
      const { data } = await client.post<BulkResponse>(COLLECTION.BULK(slug, action), {
        atomic,
        items,
      });
      return data;
    },

    getDocument: async (
      slug: string,
      documentId: string,
      readMode: DocumentReadMode,
    ): Promise<DocumentRecord> => {
      const { data } = await client.get<DocumentBody>(
        COLLECTION.BY_ID(slug, documentId),
        statusParams(readMode),
      );
      const { [MASKED_FIELDS_KEY]: maskedFields, ...record } = data;
      return { ...record, maskedFields };
    },

    createDocument: async (slug: string, tree: DocumentTree): Promise<WrittenRef> => {
      const { data } = await client.post<WrittenRef>(COLLECTION.BY_SLUG(slug), tree);
      return data;
    },

    updateDocument: async (
      slug: string,
      documentId: string,
      version: number,
      tree: DocumentTree,
    ): Promise<WrittenRef> => {
      const { data } = await client.put<WrittenRef>(COLLECTION.BY_ID(slug, documentId), {
        ...tree,
        version,
      });
      return data;
    },

    /** Copies the draft over the published row; a stale version is a 409. */
    publishDocument: async (
      slug: string,
      documentId: string,
      expectedVersion: number,
    ): Promise<WrittenRef> => {
      const { data } = await client.post<WrittenRef>(COLLECTION.PUBLISH(slug, documentId), {
        [EXPECTED_VERSION_KEY]: expectedVersion,
      });
      return data;
    },

    /** Removes the published row; the draft stays (state becomes draft). */
    unpublishDocument: async (slug: string, documentId: string): Promise<void> => {
      await client.post(COLLECTION.UNPUBLISH(slug, documentId));
    },

    /** Removes the draft and the published row. */
    deleteDocument: async (slug: string, documentId: string): Promise<void> => {
      await client.delete(COLLECTION.BY_ID(slug, documentId));
    },

    /** Restores the published tree into the draft; a stale version is a 409. */
    discardDocument: async (
      slug: string,
      documentId: string,
      expectedVersion: number,
    ): Promise<WrittenRef> => {
      const { data } = await client.post<WrittenRef>(COLLECTION.DISCARD(slug, documentId), {
        [EXPECTED_VERSION_KEY]: expectedVersion,
      });
      return data;
    },

    /** Heartbeat: records the caller and lists everyone active on the draft. */
    sendPresence: async (slug: string, documentId: string): Promise<PresenceEntry[]> => {
      const { data } = await client.post<PresenceEntry[]>(
        COLLECTION.PRESENCE(slug, documentId),
        {},
      );
      return data;
    },

    /** CE-10: the type's one document in `readMode`, or `null` when it has none. */
    getSingle: async (slug: string, readMode: DocumentReadMode): Promise<DocumentRecord | null> => {
      const { data } = await client.get<{ data: DocumentBody | null }>(
        SINGLE.BY_SLUG(slug),
        statusParams(readMode),
      );
      if (data.data === null) return null;
      const { [MASKED_FIELDS_KEY]: maskedFields, ...record } = data.data;
      return { ...record, maskedFields };
    },

    /** CE-15: `409 DOCUMENT_SINGLE_EXISTS` when the type already has a document. */
    createSingle: async (slug: string, tree: DocumentTree): Promise<WrittenRef> => {
      const { data } = await client.post<WrittenRef>(SINGLE.BY_SLUG(slug), tree);
      return data;
    },

    updateSingle: async (
      slug: string,
      version: number,
      tree: DocumentTree,
    ): Promise<WrittenRef> => {
      const { data } = await client.put<WrittenRef>(SINGLE.BY_SLUG(slug), { ...tree, version });
      return data;
    },

    deleteSingle: async (slug: string): Promise<void> => {
      await client.delete(SINGLE.BY_SLUG(slug));
    },

    publishSingle: async (slug: string, expectedVersion: number): Promise<WrittenRef> => {
      const { data } = await client.post<WrittenRef>(SINGLE.PUBLISH(slug), {
        [EXPECTED_VERSION_KEY]: expectedVersion,
      });
      return data;
    },

    unpublishSingle: async (slug: string): Promise<void> => {
      await client.post(SINGLE.UNPUBLISH(slug));
    },

    discardSingle: async (slug: string, expectedVersion: number): Promise<WrittenRef> => {
      const { data } = await client.post<WrittenRef>(SINGLE.DISCARD(slug), {
        [EXPECTED_VERSION_KEY]: expectedVersion,
      });
      return data;
    },

    documentStats: async (): Promise<DocumentStats> => {
      const { data } = await client.get<DocumentStats>(API_ENDPOINTS.DOCUMENT_STATS);
      return data;
    },

    presenceSingle: async (slug: string): Promise<PresenceEntry[]> => {
      const { data } = await client.post<PresenceEntry[]>(SINGLE.PRESENCE(slug), {});
      return data;
    },
  };
}

export type ContentApi = ReturnType<typeof createContentApi>;
