const API_PREFIX = '/api/v1';

export type DocumentKind = 'single' | 'collection';

/** The document route root of a kind; specs append `/<slug>` and the rest of the path. */
export const documentsRootOf = (kind: DocumentKind): string => `${API_PREFIX}/documents/${kind}`;

export const COLLECTION_DOCUMENTS = documentsRootOf('collection');
export const SINGLE_DOCUMENTS = documentsRootOf('single');
