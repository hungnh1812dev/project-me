import { DOMAIN_ERROR_KINDS, DomainError } from '../../../common/errors/Domain.errors';
import type { PageMeta, PageQuery } from '../../../common/validation/SharedSchemas.rules';
import {
  MEDIA_ERROR_CODES,
  MEDIA_ERROR_MESSAGES,
  MEDIA_REF_ERROR_CODES,
  mediaKindNotAllowedMessage,
  mediaRefInvalidMessage,
  type MediaKind,
} from './Media.constants';
import type { MediaMimeFilter } from './MediaUpload.rules';

/** A library file row: the fields the API may show, in the storage's own names. */
export interface MediaRecord {
  readonly documentId: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly size: number;
  readonly width: number | null;
  readonly height: number | null;
  readonly alt: string | null;
  readonly url: string;
  readonly thumbnailUrl: string | null;
  readonly provider: string;
  readonly isReviewerPreset: boolean;
  readonly sha256: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

/** A library file as the API returns it: no storage key, no internal id. */
export interface MediaView {
  readonly id: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly size: number;
  readonly width: number | null;
  readonly height: number | null;
  readonly alt: string | null;
  readonly url: string;
  readonly thumbnailUrl: string | null;
  readonly provider: string;
  readonly isReviewerPreset: boolean;
  readonly sha256: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** `GET /media` query: the page, an optional file-name search and an optional MIME type or family, and optional kinds. */
export interface MediaListQuery extends PageQuery {
  readonly search?: string | undefined;
  readonly mimeType?: MediaMimeFilter | undefined;
  readonly kind?: readonly MediaKind[] | undefined;
}

export interface MediaPage<T = MediaRecord> {
  readonly data: readonly T[];
  readonly meta: PageMeta;
}

/** A file as a document read embeds it. The internal integer id is never part of it. */
/** What a reviewer gets of a library file (RV-12): an allowlist, so a new `MediaView` field stays hidden until listed here. */
export const REVIEWER_MEDIA_VIEW_KEYS = [
  'id',
  'fileName',
  'mimeType',
  'size',
  'width',
  'height',
  'alt',
  'url',
  'thumbnailUrl',
  'createdAt',
  'updatedAt',
] as const satisfies ReadonlyArray<keyof MediaView>;
export type ReviewerMediaView = Pick<MediaView, (typeof REVIEWER_MEDIA_VIEW_KEYS)[number]>;

/** What a reviewer gets of a file embedded in a document: an allowlist, like `REVIEWER_MEDIA_VIEW_KEYS`. */
export const REVIEWER_EMBEDDED_MEDIA_KEYS = [
  'id',
  'fileName',
  'mimeType',
  'url',
  'thumbnailUrl',
  'alt',
  'size',
  'width',
  'height',
  'createdAt',
  'updatedAt',
] as const satisfies ReadonlyArray<keyof EmbeddedMedia>;
export type ReviewerEmbeddedMedia = Pick<
  EmbeddedMedia,
  (typeof REVIEWER_EMBEDDED_MEDIA_KEYS)[number]
>;

export interface EmbeddedMedia {
  readonly id: string;
  readonly fileName: string;
  readonly mimeType: string;
  readonly url: string;
  readonly thumbnailUrl: string | null;
  readonly provider: string;
  readonly alt: string | null;
  readonly size: number;
  readonly width: number | null;
  readonly height: number | null;
  readonly sha256: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

/** 403 with the default body: the actor may not use the library this way at all. */
export const mediaForbidden = () => new DomainError({ kind: DOMAIN_ERROR_KINDS.FORBIDDEN });

/** Unknown, deleted and out-of-scope files all answer the same. */
export const mediaNotFound = () =>
  new DomainError({
    kind: DOMAIN_ERROR_KINDS.NOT_FOUND,
    errorCode: MEDIA_ERROR_CODES.NOT_FOUND,
    message: MEDIA_ERROR_MESSAGES.NOT_FOUND,
  });

/** A replacement of another kind than the stored file (image, pdf, video). */
export const mediaFamilyMismatch = () =>
  new DomainError({
    kind: DOMAIN_ERROR_KINDS.INVALID_INPUT,
    errorCode: MEDIA_ERROR_CODES.INVALID_UPLOAD,
    message: MEDIA_ERROR_MESSAGES.FAMILY_MISMATCH,
  });

export const mediaInUse = () =>
  new DomainError({
    kind: DOMAIN_ERROR_KINDS.CONFLICT,
    errorCode: MEDIA_ERROR_CODES.IN_USE,
    message: MEDIA_ERROR_MESSAGES.IN_USE,
  });

/** A document points a media field at a file the writer cannot use. */
export const mediaRefInvalid = (inputPath: string) =>
  new DomainError({
    kind: DOMAIN_ERROR_KINDS.INVALID_INPUT,
    errorCode: MEDIA_REF_ERROR_CODES.INVALID,
    message: mediaRefInvalidMessage(inputPath),
  });

/** A document write puts a file of a kind the media field does not allow. */
export const mediaKindNotAllowed = (inputPath: string, allowedKinds: readonly MediaKind[]) =>
  new DomainError({
    kind: DOMAIN_ERROR_KINDS.INVALID_INPUT,
    errorCode: MEDIA_REF_ERROR_CODES.INVALID,
    message: mediaKindNotAllowedMessage(inputPath, allowedKinds),
    details: { path: inputPath },
  });
