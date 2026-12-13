import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';

import { ID_PARAM } from '../../../common/constants/Api.constants';
import { NO_STORE_HEADER } from '../../../common/constants/Http.constants';
import {
  ONE_HOUR_MS,
  RATE_LIMIT_KEY_SOURCES,
  type RateLimitRule,
} from '../../../common/constants/Limits.constants';
import { Throttle } from '../../../common/guards/Throttle.guard';
import { ClientIpResolver, clientMetaOf } from '../../../common/http/ClientIp.resolver';
import { parseRequest } from '../../../common/http/RequestParsing.rules';
import {
  documentIdSchema,
  pageQuerySchema,
  type PageMeta,
} from '../../../common/validation/SharedSchemas.rules';
import {
  JwtAuthGuard,
  MEDIA_SUBJECT,
  PermissionAction,
  PermissionGuard,
  requireAccountActor,
  RequirePermission,
  ReviewerReadable,
  type ActorContext,
  type AuthenticatedRequest,
} from '../../access';
import type { UploadStream } from '../application/Media.port';
import { MediaLibraryService } from '../application/MediaLibrary.service';
import { ReplaceMediaFileService } from '../application/ReplaceMediaFile.service';
import { UploadMediaService } from '../application/UploadMedia.service';
import { MEDIA_KINDS } from '../domain/Media.constants';
import {
  mediaForbidden,
  type MediaRecord,
  type MediaView,
  type ReviewerMediaView,
} from '../domain/Media.entity';
import { reviewerMediaViewOf } from '../domain/MediaPlaceholders.rules';
import { isAltWithinLimit, MEDIA_MIME_FILTERS, normalizeAlt } from '../domain/MediaUpload.rules';

/** SPEC §9 media (upload, list, delete). */
const MEDIA_ROUTES = {
  ROOT: 'media',
  BY_ID: ':id',
} as const;

export const MEDIA_RATE_LIMIT_POLICIES = {
  /**
   * `POST /media`: uploads re-encode images and call the storage
   * provider, so they are bounded per signed-in caller and per IP. In memory.
   */
  MEDIA_UPLOAD: [
    {
      name: 'media-upload:ip',
      keySource: RATE_LIMIT_KEY_SOURCES.IP,
      maxHits: 120,
      windowMs: ONE_HOUR_MS,
    },
    {
      name: 'media-upload:actor',
      keySource: RATE_LIMIT_KEY_SOURCES.ACTOR,
      maxHits: 60,
      windowMs: ONE_HOUR_MS,
    },
  ],
} as const satisfies Record<string, readonly RateLimitRule[]>;

/**
 * `PATCH /media/:id`: the alt text only. A blank string or `null` clears it
 * (same rule as the upload's `alt` field); more than 500 characters is 400.
 */
const updateMediaSchema = z.strictObject({
  alt: z.string().trim().refine(isAltWithinLimit).transform(normalizeAlt).nullable(),
});

const SEARCH_MAX_LENGTH = 100;

/** `?kind=a&kind=b`: one value arrives as a string, repeats as an array; at most one per kind. */
const kindQuerySchema = z.preprocess(
  (value) => (typeof value === 'string' ? [value] : value),
  z.array(z.enum(MEDIA_KINDS)).min(1).max(MEDIA_KINDS.length),
);

/** `GET /media`: the page query plus `search` (file name, 1-100 chars), `mimeType` and `kind`; nothing else. */
const mediaListQuerySchema = pageQuerySchema.extend({
  search: z.string().trim().min(1).max(SEARCH_MAX_LENGTH).optional(),
  mimeType: z.enum(MEDIA_MIME_FILTERS).optional(),
  kind: kindQuerySchema.optional(),
});

/** The API view of a library file: never the storage key or the internal id. */
function mediaViewOf(record: MediaRecord): MediaView {
  return {
    id: record.documentId,
    fileName: record.fileName,
    mimeType: record.mimeType,
    size: record.size,
    width: record.width,
    height: record.height,
    alt: record.alt,
    url: record.url,
    thumbnailUrl: record.thumbnailUrl,
    provider: record.provider,
    isReviewerPreset: record.isReviewerPreset,
    sha256: record.sha256,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

/** RV-12: the reviewer view of a library file. */
const reviewerViewOf = (record: MediaRecord): ReviewerMediaView =>
  reviewerMediaViewOf(mediaViewOf(record));

/** An actor kind with no view here is refused, never given the full one. */
function viewForActorOf(
  actor: ActorContext,
): (record: MediaRecord) => MediaView | ReviewerMediaView {
  switch (actor.kind) {
    case 'reviewer':
      return reviewerViewOf;
    case 'account':
      return mediaViewOf;
    default:
      throw mediaForbidden();
  }
}

function uploadStreamOf(req: AuthenticatedRequest): UploadStream {
  const declaredLength = Number(req.headers['content-length']);
  return {
    headers: req.headers,
    declaredLength: Number.isFinite(declaredLength) ? declaredLength : null,
    body: req,
  };
}

/**
 * SPEC §9 media. JWT sessions only.
 * `PermissionGuard` needs `media` create / read. The multipart body is read
 * by `UploadProcessor` straight from the request, never buffered whole.
 */
@Controller(MEDIA_ROUTES.ROOT)
@UseGuards(JwtAuthGuard, PermissionGuard)
export class MediaController {
  constructor(
    private readonly library: MediaLibraryService,
    private readonly uploads: UploadMediaService,
    private readonly replacements: ReplaceMediaFileService,
    private readonly clientIp: ClientIpResolver,
  ) {}

  /** `multipart/form-data`: one `file` part, optional `alt` text field. */
  @Post()
  @HttpCode(HttpStatus.CREATED)
  @Throttle(MEDIA_RATE_LIMIT_POLICIES.MEDIA_UPLOAD)
  @RequirePermission({
    action: PermissionAction.create,
    subject: MEDIA_SUBJECT,
  })
  async upload(@Req() req: AuthenticatedRequest): Promise<MediaView> {
    const record = await this.uploads.upload(
      requireAccountActor(req.user.actor),
      uploadStreamOf(req),
    );
    return mediaViewOf(record);
  }

  /**
   * Replaces the bytes in place and keeps the id and alt. One `file` part only;
   * same upload pipeline and throttle counters as `POST /media`.
   */
  @Put(`${MEDIA_ROUTES.BY_ID}/file`)
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  @Throttle(MEDIA_RATE_LIMIT_POLICIES.MEDIA_UPLOAD)
  @RequirePermission({
    action: PermissionAction.update,
    subject: MEDIA_SUBJECT,
  })
  async replaceFile(
    @Req() req: AuthenticatedRequest,
    @Param(ID_PARAM) id: string,
  ): Promise<MediaView> {
    const record = await this.replacements.replace(
      requireAccountActor(req.user.actor),
      parseRequest(documentIdSchema, id),
      uploadStreamOf(req),
      clientMetaOf(this.clientIp, req),
    );
    return mediaViewOf(record);
  }

  @Get()
  @ReviewerReadable()
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  @RequirePermission({ action: PermissionAction.read, subject: MEDIA_SUBJECT })
  async list(
    @Req() req: AuthenticatedRequest,
    @Query() query: unknown,
  ): Promise<{ data: Array<MediaView | ReviewerMediaView>; meta: PageMeta }> {
    const page = await this.library.list(req.user.actor, parseRequest(mediaListQuerySchema, query));
    return { data: page.data.map(viewForActorOf(req.user.actor)), meta: page.meta };
  }

  /** Alt text only (strict body); 404 for an unknown, deleted or out-of-scope file. */
  @Patch(MEDIA_ROUTES.BY_ID)
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  @RequirePermission({
    action: PermissionAction.update,
    subject: MEDIA_SUBJECT,
  })
  async update(
    @Req() req: AuthenticatedRequest,
    @Param(ID_PARAM) id: string,
    @Body() body: unknown,
  ): Promise<MediaView> {
    const record = await this.library.updateAlt(
      requireAccountActor(req.user.actor),
      parseRequest(documentIdSchema, id),
      parseRequest(updateMediaSchema, body).alt,
    );
    return mediaViewOf(record);
  }

  /** Soft delete; 409 `MEDIA_IN_USE` while a document references the file. */
  @Delete(MEDIA_ROUTES.BY_ID)
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission({
    action: PermissionAction.delete,
    subject: MEDIA_SUBJECT,
  })
  remove(@Req() req: AuthenticatedRequest, @Param(ID_PARAM) id: string): Promise<void> {
    return this.library.remove(
      requireAccountActor(req.user.actor),
      parseRequest(documentIdSchema, id),
      clientMetaOf(this.clientIp, req),
    );
  }
}
