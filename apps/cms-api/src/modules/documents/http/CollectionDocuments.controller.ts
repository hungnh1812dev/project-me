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
import { parseRequest } from '../../../common/http/RequestParsing.rules';
import { documentIdSchema } from '../../../common/validation/SharedSchemas.rules';
import { PermissionAction, RequirePermission, ReviewerReadable } from '../../access';
import type { DocumentRequest } from '../../access/document-auth';
import { DiscardService } from '../application/Discard.service';
import {
  DocumentsCommandService,
  type WriteResult,
  type WrittenRef,
} from '../application/DocumentsCommand.service';
import {
  DocumentsQueryService,
  type DocumentRecord,
  type DocumentRowPage,
} from '../application/DocumentsQuery.service';
import { PresenceService, type PresenceEntry } from '../application/Presence.service';
import { PublishService } from '../application/Publish.service';
import {
  parseCreateBody,
  parseListQuery,
  parsePresenceBody,
  parsePublishBody,
  parseStatusQuery,
  parseUpdateBody,
} from './Documents.requests';
import {
  DOCUMENT_ID_PARAM,
  DOCUMENT_KINDS,
  DOCUMENTS_RATE_LIMIT_POLICIES,
  DOCUMENTS_ROUTES,
  FILTER_KEY_PREFIX,
} from './DocumentsHttp.constants';
import { DocumentsOfKind } from './TypeKind.guard';

function targetOf(documentId: string): { documentId: string } {
  return { documentId: parseRequest(documentIdSchema, documentId) };
}

/** CE-11, CE-12, CE-16: the routes of collection types (`documents/collection/:slug...`). */
@Controller(DOCUMENTS_ROUTES.COLLECTION_ROOT)
@DocumentsOfKind(DOCUMENT_KINDS.COLLECTION)
export class CollectionDocumentsController {
  constructor(
    private readonly documents: DocumentsQueryService,
    private readonly commands: DocumentsCommandService,
    private readonly publishing: PublishService,
    private readonly discarding: DiscardService,
    private readonly presence: PresenceService,
  ) {}

  @Get(DOCUMENTS_ROUTES.SLUG)
  @ReviewerReadable({ listKeyPrefixes: [FILTER_KEY_PREFIX], isDocumentRead: true })
  @Throttle(DOCUMENTS_RATE_LIMIT_POLICIES.DOCUMENT_READ_ANONYMOUS)
  @RequirePermission({ action: PermissionAction.read, subjectParam: SLUG_PARAM })
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  list(
    @Req() req: DocumentRequest,
    @Param(SLUG_PARAM) slug: string,
    @Query() query: unknown,
  ): Promise<DocumentRowPage> {
    return this.documents.listRows(req.user.actor, slug, parseListQuery(query));
  }

  @Get(DOCUMENTS_ROUTES.SLUG_DOCUMENT)
  @ReviewerReadable({ isDocumentRead: true })
  @Throttle(DOCUMENTS_RATE_LIMIT_POLICIES.DOCUMENT_READ_ANONYMOUS)
  @RequirePermission({ action: PermissionAction.read, subjectParam: SLUG_PARAM })
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  get(
    @Req() req: DocumentRequest,
    @Param(SLUG_PARAM) slug: string,
    @Param(DOCUMENT_ID_PARAM) documentId: string,
    @Query() query: unknown,
  ): Promise<DocumentRecord> {
    const { status } = parseStatusQuery(query);
    return this.documents.get(
      req.user.actor,
      slug,
      parseRequest(documentIdSchema, documentId),
      status,
      'rest',
    );
  }

  /** Creates the draft (version 1); `create` on `:slug`. */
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

  /** Update with optimistic concurrency; a stale `version` is a 409 with the masked conflict body. */
  @Put(DOCUMENTS_ROUTES.SLUG_DOCUMENT)
  @RequirePermission({ action: PermissionAction.update, subjectParam: SLUG_PARAM })
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  update(
    @Req() req: DocumentRequest,
    @Param(SLUG_PARAM) slug: string,
    @Param(DOCUMENT_ID_PARAM) documentId: string,
    @Body() body: unknown,
  ): Promise<WriteResult> {
    const { version, tree } = parseUpdateBody(body);
    return this.commands.update(req.user.actor, slug, targetOf(documentId), version, tree);
  }

  /** Removes the draft and the published row. */
  @Delete(DOCUMENTS_ROUTES.SLUG_DOCUMENT)
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission({ action: PermissionAction.delete, subjectParam: SLUG_PARAM })
  remove(
    @Req() req: DocumentRequest,
    @Param(SLUG_PARAM) slug: string,
    @Param(DOCUMENT_ID_PARAM) documentId: string,
  ): Promise<void> {
    return this.publishing.remove(req.user.actor, slug, targetOf(documentId));
  }

  /** Copies the draft over the published row; a stale `expectedVersion` is a 409. */
  @Post(DOCUMENTS_ROUTES.PUBLISH)
  @HttpCode(HttpStatus.OK)
  @RequirePermission({ action: PermissionAction.publish, subjectParam: SLUG_PARAM })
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
      targetOf(documentId),
      parsePublishBody(body),
    );
  }

  /** Removes the published row; the draft stays. */
  @Post(DOCUMENTS_ROUTES.UNPUBLISH)
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequirePermission({ action: PermissionAction.unpublish, subjectParam: SLUG_PARAM })
  unpublish(
    @Req() req: DocumentRequest,
    @Param(SLUG_PARAM) slug: string,
    @Param(DOCUMENT_ID_PARAM) documentId: string,
  ): Promise<void> {
    return this.publishing.unpublish(req.user.actor, slug, targetOf(documentId));
  }

  /** Restores the published tree into the draft; a stale `expectedVersion` is a 409. */
  @Post(DOCUMENTS_ROUTES.DISCARD)
  @HttpCode(HttpStatus.OK)
  @RequirePermission({ action: PermissionAction.update, subjectParam: SLUG_PARAM })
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
      targetOf(documentId),
      parsePublishBody(body),
    );
  }

  /** D16: heartbeat of an editor; returns who is active on the document. */
  @Post(DOCUMENTS_ROUTES.PRESENCE)
  @HttpCode(HttpStatus.OK)
  @RequirePermission({ action: PermissionAction.update, subjectParam: SLUG_PARAM })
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
      targetOf(documentId),
      parsePresenceBody(body),
    );
  }
}
