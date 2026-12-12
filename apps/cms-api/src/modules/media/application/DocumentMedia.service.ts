import { Inject, Injectable } from '@nestjs/common';

import {
  AccessPolicyService,
  MEDIA_SUBJECT,
  PermissionAction,
  type ActorContext,
} from '../../access';
import {
  allowedMediaKindsByTable,
  ContentRegistry,
  mediaFieldNamesByTable,
  richtextFieldNamesByTable,
  type TableNode,
  type TreeInput,
} from '../../content-engine';
import { CLOUDINARY_DELIVERY_ORIGIN } from '../domain/Media.constants';
import { mediaKindNotAllowed, mediaRefInvalid, type EmbeddedMedia } from '../domain/Media.entity';
import { withPlaceholderImages, withPlaceholderUrls } from '../domain/MediaPlaceholders.rules';
import {
  cloneTree,
  mediaSlots,
  type MediaSlot,
  type TreeNodeLike,
} from '../domain/MediaSlots.rules';
import { allowedMediaTypeOf, originalFileNameOf } from '../domain/MediaUpload.rules';
import { mediaIdsInRichtext, rewriteRichtextImages } from '../domain/RichtextImages.rules';
import {
  MEDIA_REPOSITORY,
  MEDIA_STORAGE,
  type MediaRepository,
  type MediaStorage,
  type ReadableFile,
} from './Media.port';

type ReviewerEmbeddedMedia = Omit<EmbeddedMedia, 'provider' | 'sha256'>;

function reviewerEmbeddedMediaOf(file: EmbeddedMedia): ReviewerEmbeddedMedia {
  const { provider: _provider, sha256: _sha256, ...view } = withPlaceholderUrls(file);
  return { ...view, fileName: originalFileNameOf(file.fileName) };
}

/**
 * Document <-> media file mapping. Documents speak the file's public
 * `document_id` (uuid); `media` columns store `file_library.id`. Writes map
 * uuid -> id here, reads embed the file instead of the id. The reference
 * check of a delete (`MediaReferenceChecker`) works on the stored ids.
 */
@Injectable()
export class DocumentMediaService {
  constructor(
    @Inject(MEDIA_REPOSITORY) private readonly repository: MediaRepository,
    @Inject(MEDIA_STORAGE) private readonly storage: MediaStorage,
    private readonly access: AccessPolicyService,
    private readonly registry: ContentRegistry,
  ) {}

  /**
   * Origins a richtext `img` may point to: the active storage's delivery
   * origin, plus Cloudinary's while Cloudinary files that are not deleted
   * remain after a provider switch (older richtext still points at them).
   */
  async richtextImageOrigins(): Promise<readonly string[]> {
    const active = this.storage.deliveryOrigin;
    if (this.storage.provider === 'cloudinary') return [active];
    return (await this.repository.hasLiveFiles('cloudinary'))
      ? [active, CLOUDINARY_DELIVERY_ORIGIN]
      : [active];
  }

  /**
   * A copy of the validated tree with every media uuid replaced by the
   * internal id. The file must exist, not be deleted and be readable by the
   * actor (`media` read row filter), else 400. Richtext image ids are checked
   * the same way (the value stays as it is). Needs no `media` permission
   * beyond that.
   */
  async toStored(actor: ActorContext, root: TableNode, tree: TreeInput): Promise<TreeInput> {
    const copy = cloneTree(tree);
    const registry = await this.registry.registry();
    const slots = this.presentSlots(mediaFieldNamesByTable(registry), root, [copy]);
    const richtextImages = this.presentSlots(richtextFieldNamesByTable(registry), root, [copy])
      .map(({ values, name, path }) => ({
        path,
        ids: typeof values[name] === 'string' ? mediaIdsInRichtext(values[name]) : [],
      }))
      .filter(({ ids }) => ids.length > 0);
    if (slots.length === 0 && richtextImages.length === 0) return copy;
    const { evaluator } = await this.access.policy();
    const filter = evaluator.rowFilter(actor, PermissionAction.read, MEDIA_SUBJECT);
    const documentIds = [
      ...new Set([
        ...slots.map(({ values, name }) => values[name] as string),
        ...richtextImages.flatMap(({ ids }) => ids),
      ]),
    ];
    const files = filter.allowed
      ? await this.repository.findReadableFiles(documentIds, filter.where)
      : new Map<string, ReadableFile>();
    const allowedKinds = allowedMediaKindsByTable(registry);
    const checked = slots.map((slot) => {
      const file = files.get(slot.values[slot.name] as string);
      if (file === undefined) throw mediaRefInvalid(slot.path);
      return { slot, file };
    });
    for (const { path, ids: imageIds } of richtextImages) {
      if (imageIds.some((imageId) => !files.has(imageId))) throw mediaRefInvalid(path);
    }
    for (const { slot, file } of checked) {
      const kinds = allowedKinds.get(slot.tableName)?.get(slot.name);
      const kind = allowedMediaTypeOf(file.mimeType)?.kind;
      if (kinds !== undefined && (kind === undefined || !kinds.includes(kind))) {
        throw mediaKindNotAllowed(slot.path, kinds);
      }
      slot.values[slot.name] = file.id;
    }
    return copy;
  }

  /**
   * Replaces, in serialized records, every media value by the embedded file
   * (null when the file is gone), and points every richtext image at its
   * file's current url (removed when the file is gone or not an image).
   * Accepts a stored id or an uuid (the submitted side of a 409). Masked
   * values stay as they are. One batched lookup per call. For a reviewer
   * `actor` every URL is a placeholder and the provider is left out (RV-12).
   */
  async embed<T extends TreeNodeLike>(
    root: TableNode,
    records: readonly T[],
    actor?: ActorContext,
  ): Promise<void> {
    const isReviewer = actor?.kind === 'reviewer';
    const registry = await this.registry.registry();
    const mediaValueSlots = this.presentSlots(mediaFieldNamesByTable(registry), root, records);
    const richtextSlots = this.presentSlots(richtextFieldNamesByTable(registry), root, records);
    const richtextIds = richtextSlots.flatMap(({ values, name }) =>
      typeof values[name] === 'string' ? mediaIdsInRichtext(values[name]) : [],
    );
    if (mediaValueSlots.length === 0 && richtextSlots.length === 0) return;
    const internalIds = new Set<number>();
    const documentIds = new Set<string>(richtextIds);
    for (const { values, name } of mediaValueSlots) {
      const value = values[name];
      if (typeof value === 'number') internalIds.add(value);
      else if (typeof value === 'string') documentIds.add(value);
    }
    const found =
      internalIds.size + documentIds.size === 0
        ? []
        : await this.repository.findEmbeddable({
            internalIds: [...internalIds],
            documentIds: [...documentIds],
          });
    const byKey = new Map<number | string, EmbeddedMedia | ReviewerEmbeddedMedia>();
    for (const { internalId, file: stored } of found) {
      const file = isReviewer ? reviewerEmbeddedMediaOf(stored) : stored;
      byKey.set(internalId, file);
      byKey.set(file.id, file);
    }
    for (const { values, name } of mediaValueSlots) {
      values[name] = byKey.get(values[name] as number | string) ?? null;
    }
    const filesById = new Map(found.map(({ file }) => [file.id.toLowerCase(), file]));
    for (const { values, name } of richtextSlots) {
      if (typeof values[name] === 'string') {
        const rewritten = rewriteRichtextImages(values[name], filesById);
        values[name] = isReviewer ? withPlaceholderImages(rewritten) : rewritten;
      }
    }
  }

  private presentSlots(
    fieldsByTable: ReadonlyMap<string, readonly string[]>,
    root: TableNode,
    nodes: readonly TreeNodeLike[],
  ): MediaSlot[] {
    return nodes
      .flatMap((node) => mediaSlots(fieldsByTable, root, node, ''))
      .filter(({ values, name }) => values[name] != null);
  }
}
