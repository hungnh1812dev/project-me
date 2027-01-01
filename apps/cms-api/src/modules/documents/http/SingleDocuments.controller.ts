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
} from '@nestjs/common';

import { SLUG_PARAM } from '../../../common/constants/Api.constants';
import { NO_STORE_HEADER } from '../../../common/constants/Http.constants';
import { Throttle } from '../../../common/guards/Throttle.guard';
import { PermissionAction, RequirePermission, ReviewerReadable } from '../../access';
import type { DocumentRequest } from '../../access/document-auth';
import { DiscardService } from '../application/Discard.service';
import {
  DocumentsCommandService,
  type WriteResult,
  type WrittenRef,
} from '../application/DocumentsCommand.service';
import { DocumentsQueryService, type DocumentRecord } from '../application/DocumentsQuery.service';
import { PresenceService, type PresenceEntry } from '../application/Presence.service';
import { PublishService } from '../application/Publish.service';
import { SINGLE_DOCUMENT } from '../application/SingleDocument.service';
import {
  parseCreateBody,
  parsePresenceBody,
  parsePublishBody,
  parseStatusQuery,
  parseUpdateBody,
} from './Documents.requests';
import {
  DOCUMENT_KINDS,
  DOCUMENTS_RATE_LIMIT_POLICIES,
  DOCUMENTS_ROUTES,
} from './DocumentsHttp.constants';
import { DocumentsOfKind } from './TypeKind.guard';

/** CE-10: the routes of single types (`documents/single/:slug`). */
@Controller(DOCUMENTS_ROUTES.SINGLE_ROOT)
@DocumentsOfKind(DOCUMENT_KINDS.SINGLE)
export class SingleDocumentsController {
  constructor(
    private readonly documents: DocumentsQueryService,
    private readonly commands: DocumentsCommandService,
    private readonly publishing: PublishService,
    private readonly discarding: DiscardService,
    private readonly presence: PresenceService,
  ) {}

  /** `{ data }`: the type's one document in `status`, masked like an item read, or `null`. */
  @Get(DOCUMENTS_ROUTES.SLUG)
  @ReviewerReadable({ isDocumentRead: true })
  @Throttle(DOCUMENTS_RATE_LIMIT_POLICIES.DOCUMENT_READ_ANONYMOUS)
  @RequirePermission({ action: PermissionAction.read, subjectParam: SLUG_PARAM })
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  async get(
    @Req() req: DocumentRequest,
    @Param(SLUG_PARAM) slug: string,
    @Query() query: unknown,
  ): Promise<{ data: DocumentRecord | null }> {
    const { status } = parseStatusQuery(query);
    return { data: await this.documents.getSingle(req.user.actor, slug, status) };
  }

  /** CE-15: creates the type's document (draft, version 1); `409 DOCUMENT_SINGLE_EXISTS` when it has one. */
  @Post(DOCUMENTS_ROUTES.SLUG)
  @RequirePermission({ action: PermissionAction.create, subjectParam: SLUG_PARAM })
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  create(
    @Req() req: DocumentRequest,
    @Param(SLUG_PARAM) slug: string,
    @Body() body: unknown,
  ): Promise<WriteResult> {
    return this.commands.create(req.user.actor, slug, parseCreateBody(body));
  }

  /** CE-15: saves the type's document; a stale `version` is a 409 with the masked conflict body. */
  @Put(DOCUMENTS_ROUTES.SLUG)
  @RequirePermission({ action: PermissionAction.update, subjectParam: SLUG_PARAM })
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  update(
    @Req() req: DocumentRequest,
    @Param(SLUG_PARAM) slug: string,
    @Body() body: unknown,
  ): Promise<WriteResult> {
    const { version, tree } = parseUpdateBody(body);
    return this.commands.update(req.user.actor, slug, SINGLE_DOCUMENT, version, tree);
  }

  @Delete(DOCUMENTS_ROUTES.SLUG)
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission({ action: PermissionAction.delete, subjectParam: SLUG_PARAM })
  remove(@Req() req: DocumentRequest, @Param(SLUG_PARAM) slug: string): Promise<void> {
    return this.publishing.remove(req.user.actor, slug, SINGLE_DOCUMENT);
  }

  @Post(DOCUMENTS_ROUTES.SINGLE_PUBLISH)
  @HttpCode(HttpStatus.OK)
  @RequirePermission({ action: PermissionAction.publish, subjectParam: SLUG_PARAM })
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  publish(
    @Req() req: DocumentRequest,
    @Param(SLUG_PARAM) slug: string,
    @Body() body: unknown,
  ): Promise<WrittenRef> {
    return this.publishing.publish(req.user.actor, slug, SINGLE_DOCUMENT, parsePublishBody(body));
  }

  @Post(DOCUMENTS_ROUTES.SINGLE_UNPUBLISH)
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission({ action: PermissionAction.unpublish, subjectParam: SLUG_PARAM })
  unpublish(@Req() req: DocumentRequest, @Param(SLUG_PARAM) slug: string): Promise<void> {
    return this.publishing.unpublish(req.user.actor, slug, SINGLE_DOCUMENT);
  }

  @Post(DOCUMENTS_ROUTES.SINGLE_DISCARD)
  @HttpCode(HttpStatus.OK)
  @RequirePermission({ action: PermissionAction.update, subjectParam: SLUG_PARAM })
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  discard(
    @Req() req: DocumentRequest,
    @Param(SLUG_PARAM) slug: string,
    @Body() body: unknown,
  ): Promise<WrittenRef> {
    return this.discarding.discard(req.user.actor, slug, SINGLE_DOCUMENT, parsePublishBody(body));
  }

  @Post(DOCUMENTS_ROUTES.SINGLE_PRESENCE)
  @HttpCode(HttpStatus.OK)
  @RequirePermission({ action: PermissionAction.update, subjectParam: SLUG_PARAM })
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  heartbeat(
    @Req() req: DocumentRequest,
    @Param(SLUG_PARAM) slug: string,
    @Body() body: unknown,
  ): Promise<PresenceEntry[]> {
    return this.presence.heartbeat(req.user.actor, slug, SINGLE_DOCUMENT, parsePresenceBody(body));
  }
}
