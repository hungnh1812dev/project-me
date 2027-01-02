import { Injectable } from '@nestjs/common';

import type { UnitOfWork } from '../../../infrastructure/database/TransactionRunner.port';

/**
 * A module that holds media ids of its own (an account's avatar) registers one
 * so a file it holds counts as in use for delete and purge, without media
 * reading that module's tables.
 */
export interface MediaReferenceSource {
  /** True when the module still holds the file. With a `unit` it reads inside that transaction. */
  isReferenced(mediaId: number, unit?: UnitOfWork): Promise<boolean>;
}

/** The sources other modules register at start-up (see `MediaReferenceSource`). */
@Injectable()
export class MediaReferenceSources {
  private readonly sources: MediaReferenceSource[] = [];

  register(source: MediaReferenceSource): void {
    this.sources.push(source);
  }

  async anyReferences(mediaId: number, unit?: UnitOfWork): Promise<boolean> {
    for (const source of this.sources) {
      if (await source.isReferenced(mediaId, unit)) return true;
    }
    return false;
  }
}
