import { Inject, Injectable } from '@nestjs/common';

import type { UnitOfWork } from '../../../infrastructure/database/TransactionRunner.port';
import {
  AccessPolicyService,
  MEDIA_SUBJECT,
  PermissionAction,
  type ActorContext,
} from '../../access';
import { mediaPlaceholderUrlOf } from '../domain/MediaPlaceholders.rules';
import { mimeTypesOfKinds } from '../domain/MediaUpload.rules';
import { MEDIA_REPOSITORY, type LiveMediaFile, type MediaRepository } from './Media.port';

const IMAGE_MIME_TYPES = mimeTypesOfKinds(['image']);

/** Lookups other modules make on library images (an account's avatar). */
@Injectable()
export class MediaImagesService {
  constructor(
    @Inject(MEDIA_REPOSITORY) private readonly repository: MediaRepository,
    private readonly access: AccessPolicyService,
  ) {}

  /** The file's delivery values when it exists, has no tombstone and is an image; `null` otherwise. */
  async findLiveImage(mediaId: number, unit?: UnitOfWork): Promise<LiveMediaFile | null> {
    const file = await this.repository.findLiveOfMimeTypes(mediaId, IMAGE_MIME_TYPES, unit);
    return file ?? null;
  }

  /**
   * The live image with that public id when the actor may read it (the
   * `media` read row filter); `null` for an unknown, deleted, out-of-scope or
   * non-image file. Its `id` is the internal `file_library.id`. A reviewer
   * gets the placeholder URLs, never the stored ones (RV-12).
   */
  async findReadableLiveImage(
    actor: ActorContext,
    documentId: string,
    unit?: UnitOfWork,
  ): Promise<LiveMediaFile | null> {
    const { evaluator } = await this.access.policy();
    const filter = evaluator.rowFilter(actor, PermissionAction.read, MEDIA_SUBJECT);
    if (!filter.allowed) return null;
    const files = await this.repository.findReadableFiles([documentId], filter.where);
    const file = files.get(documentId);
    if (file === undefined) return null;
    const image = await this.findLiveImage(file.id, unit);
    if (image === null || actor.kind !== 'reviewer') return image;
    const url = mediaPlaceholderUrlOf('image');
    return { id: image.id, url, thumbnailUrl: image.thumbnailUrl === null ? null : url };
  }
}
