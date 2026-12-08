import { Inject, Injectable } from '@nestjs/common';

import type { UnitOfWork } from '../../../infrastructure/database/TransactionRunner.port';
import { mimeTypesOfKinds } from '../domain/MediaUpload.rules';
import { MEDIA_REPOSITORY, type LiveMediaFile, type MediaRepository } from './Media.port';

const IMAGE_MIME_TYPES = mimeTypesOfKinds(['image']);

/** Lookups other modules make on library images (an account's avatar). */
@Injectable()
export class MediaImagesService {
  constructor(@Inject(MEDIA_REPOSITORY) private readonly repository: MediaRepository) {}

  /** The file's delivery values when it exists, has no tombstone and is an image; `null` otherwise. */
  async findLiveImage(mediaId: number, unit?: UnitOfWork): Promise<LiveMediaFile | null> {
    const file = await this.repository.findLiveOfMimeTypes(mediaId, IMAGE_MIME_TYPES, unit);
    return file ?? null;
  }
}
