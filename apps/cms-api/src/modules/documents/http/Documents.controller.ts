import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { z } from 'zod';

import { SLUG_PARAM } from '../../../common/constants/Api.constants';
import { NO_STORE_HEADER } from '../../../common/constants/Http.constants';
import { Throttle } from '../../../common/guards/Throttle.guard';
import { parseRequest } from '../../../common/http/RequestParsing.rules';
import { documentIdSchema } from '../../../common/validation/SharedSchemas.rules';
import {
  PermissionAction,
  PermissionGuard,
  RequirePermission,
  ReviewerReadable,
  type SerializedRecord,
} from '../../access';
import { DocumentAuthGuard, type DocumentRequest } from '../../access/document-auth';
import { CONTENT_STATUSES } from '../../content-engine';
import { DiscardService } from '../application/Discard.service';
import {
  DocumentsCommandService,
  type WriteResult,
  type WrittenRef,
} from '../application/DocumentsCommand.service';
import { DocumentsQueryService, type DocumentRowPage } from '../application/DocumentsQuery.service';
import { PresenceService, type PresenceEntry } from '../application/Presence.service';
import { PublishService } from '../application/Publish.service';
import { DEFAULT_DOCUMENT_STATUS } from '../domain/Documents.constants';
import {
  parseCreateBody,
  parseListQuery,
  parsePresenceBody,
  parsePublishBody,
  parseUpdateBody,
} from './Documents.requests';
import {
  DOCUMENT_ID_PARAM,
  DOCUMENT_QUERY_KEYS,
  DOCUMENTS_RATE_LIMIT_POLICIES,
  DOCUMENTS_ROUTES,
  FILTER_KEY_PREFIX,
} from './DocumentsHttp.constants';

const detailQuerySchema = z.strictObject({
  [DOCUMENT_QUERY_KEYS.STATUS]: z
    .enum(CONTENT_STATUSES)
    .optional()
    .transform((value) => value ?? DEFAULT_DOCUMENT_STATUS),
});

/**
 * SPEC §9 document reads. `DocumentAuthGuard` accepts a JWT session,
 * an API token or no credentials (the `public` role); `PermissionGuard`
 * then needs `read` on the `:slug` content type. Bodies are
 * `SerializedRecord`s only: field masking happens in the service.
 */
@Controller(DOCUMENTS_ROUTES.ROOT)
@UseGuards(DocumentAuthGuard, PermissionGuard)
export class DocumentsController {
  constructor(
    private readonly documents: DocumentsQueryService,
    private readonly commands: DocumentsCommandService,
    private readonly publishing: PublishService,
    private readonly discarding: DiscardService,
    private readonly presence: PresenceService,
  ) {}

  @Get(DOCUMENTS_ROUTES.BY_SLUG)
  @ReviewerReadable({ listKeyPrefixes: [FILTER_KEY_PREFIX] })
  @Throttle(DOCUMENTS_RATE_LIMIT_POLICIES.DOCUMENT_READ_ANONYMOUS)
  @RequirePermission({
    action: PermissionAction.read,
    subjectParam: SLUG_PARAM,
  })
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  list(
    @Req() req: DocumentRequest,
    @Param(SLUG_PARAM) slug: string,
    @Query() query: unknown,
  ): Promise<DocumentRowPage> {
    return this.documents.listRows(req.user.actor, slug, parseListQuery(query));
  }

  @Get(DOCUMENTS_ROUTES.BY_ID)
  @ReviewerReadable()
  @Throttle(DOCUMENTS_RATE_LIMIT_POLICIES.DOCUMENT_READ_ANONYMOUS)
  @RequirePermission({
    action: PermissionAction.read,
    subjectParam: SLUG_PARAM,
  })
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  get(
    @Req() req: DocumentRequest,
    @Param(SLUG_PARAM) slug: string,
    @Param(DOCUMENT_ID_PARAM) documentId: string,
    @Query() query: unknown,
  ): Promise<SerializedRecord> {
    const { status } = parseRequest(detailQuerySchema, query);
    return this.documents.get(
      req.user.actor,
      slug,
      parseRequest(documentIdSchema, documentId),
      status,
    );
  }

  /** SPEC §9: creates the draft (version 1). `PermissionGuard` needs `create` on `:slug`. */
  @Post(DOCUMENTS_ROUTES.BY_SLUG)
  @RequirePermission({
    action: PermissionAction.create,
    subjectParam: SLUG_PARAM,
  })
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  create(
    @Req() req: DocumentRequest,
    @Param(SLUG_PARAM) slug: string,
    @Body() body: unknown,
  ): Promise<WriteResult> {
    return this.commands.create(req.user.actor, slug, parseCreateBody(body));
  }

  /** SPEC §9: update with optimistic concurrency; a stale `version` is a 409 with the masked conflict body. */
  @Put(DOCUMENTS_ROUTES.BY_ID)
  @RequirePermission({
    action: PermissionAction.update,
    subjectParam: SLUG_PARAM,
  })
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  update(
    @Req() req: DocumentRequest,
    @Param(SLUG_PARAM) slug: string,
    @Param(DOCUMENT_ID_PARAM) documentId: string,
    @Body() body: unknown,
  ): Promise<WriteResult> {
    const { version, tree } = parseUpdateBody(body);
    return this.commands.update(
      req.user.actor,
      slug,
      parseRequest(documentIdSchema, documentId),
      version,
      tree,
    );
  }

  /** SPEC §9: copies the draft over the published row; a stale `expectedVersion` is a 409. */
  @Post(DOCUMENTS_ROUTES.PUBLISH)
  @HttpCode(HttpStatus.OK)
  @RequirePermission({
    action: PermissionAction.publish,
    subjectParam: SLUG_PARAM,
  })
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  publish(
    @Req() req: DocumentRequest,
    @Param(SLUG_PARAM) slug: string,
    @Param(DOCUMENT_ID_PARAM) documentId: string,
    @Body() body: unknown,
  ): Promise<WrittenRef> {
    return this.publishing.publish(
      req.user.actor,
      slug,
      parseRequest(documentIdSchema, documentId),
      parsePublishBody(body),
    );
  }

  /** SPEC §16.3: restores the published tree into the draft; a stale `expectedVersion` is a 409. */
  @Post(DOCUMENTS_ROUTES.DISCARD)
  @HttpCode(HttpStatus.OK)
  @RequirePermission({
    action: PermissionAction.update,
    subjectParam: SLUG_PARAM,
  })
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  discard(
    @Req() req: DocumentRequest,
    @Param(SLUG_PARAM) slug: string,
    @Param(DOCUMENT_ID_PARAM) documentId: string,
    @Body() body: unknown,
  ): Promise<WrittenRef> {
    return this.discarding.discard(
      req.user.actor,
      slug,
      parseRequest(documentIdSchema, documentId),
      parsePublishBody(body),
    );
  }

  /** SPEC §9: removes the published row; the draft stays. */
  @Post(DOCUMENTS_ROUTES.UNPUBLISH)
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission({
    action: PermissionAction.unpublish,
    subjectParam: SLUG_PARAM,
  })
  unpublish(
    @Req() req: DocumentRequest,
    @Param(SLUG_PARAM) slug: string,
    @Param(DOCUMENT_ID_PARAM) documentId: string,
  ): Promise<void> {
    return this.publishing.unpublish(
      req.user.actor,
      slug,
      parseRequest(documentIdSchema, documentId),
    );
  }

  /** SPEC §9: removes the draft and the published row. */
  @Delete(DOCUMENTS_ROUTES.BY_ID)
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission({
    action: PermissionAction.delete,
    subjectParam: SLUG_PARAM,
  })
  remove(
    @Req() req: DocumentRequest,
    @Param(SLUG_PARAM) slug: string,
    @Param(DOCUMENT_ID_PARAM) documentId: string,
  ): Promise<void> {
    return this.publishing.remove(req.user.actor, slug, parseRequest(documentIdSchema, documentId));
  }

  /**
   * SPEC D16: heartbeat of an editor; returns who is active on the document
   * (`{accountId, displayName, state, lastSeenAt}` each). Needs `update` on `:slug`.
   */
  @Post(DOCUMENTS_ROUTES.PRESENCE)
  @HttpCode(HttpStatus.OK)
  @RequirePermission({
    action: PermissionAction.update,
    subjectParam: SLUG_PARAM,
  })
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  heartbeat(
    @Req() req: DocumentRequest,
    @Param(SLUG_PARAM) slug: string,
    @Param(DOCUMENT_ID_PARAM) documentId: string,
    @Body() body: unknown,
  ): Promise<PresenceEntry[]> {
    return this.presence.heartbeat(
      req.user.actor,
      slug,
      parseRequest(documentIdSchema, documentId),
      parsePresenceBody(body),
    );
  }
}
