import { Inject, Injectable } from '@nestjs/common';

import type { UnitOfWork } from '../../../infrastructure/database/TransactionRunner.port';
import type { RegisteredContentType } from '../../content-engine';
import { documentNotFound } from '../domain/Documents.errors';
import { DOCUMENT_REPOSITORY, type DocumentRepository } from './Documents.port';

/** The document a write acts on: one by id (collection) or the type's only document (single). */
export const SINGLE_DOCUMENT = { documentId: null } as const;

export type DocumentTarget = { documentId: string } | typeof SINGLE_DOCUMENT;

/** CE-15: the one place that turns a `DocumentTarget` into a document id, inside the caller's transaction. */
@Injectable()
export class SingleDocumentService {
  constructor(@Inject(DOCUMENT_REPOSITORY) private readonly documents: DocumentRepository) {}

  /** The target's id; for `SINGLE_DOCUMENT` the most recently updated document of the type, row locked, else 404. */
  async idWithin(
    unit: UnitOfWork,
    type: RegisteredContentType,
    target: DocumentTarget,
  ): Promise<string> {
    if (target.documentId !== null) return target.documentId;
    const documentId = await this.documents.findSingleDocumentId(unit, type);
    if (documentId === undefined) throw documentNotFound();
    return documentId;
  }
}
