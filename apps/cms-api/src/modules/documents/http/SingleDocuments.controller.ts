import { Body, Controller, Get, Header, Param, Post, Query, Req } from '@nestjs/common';

import { SLUG_PARAM } from '../../../common/constants/Api.constants';
import { NO_STORE_HEADER } from '../../../common/constants/Http.constants';
import { Throttle } from '../../../common/guards/Throttle.guard';
import { PermissionAction, RequirePermission, ReviewerReadable } from '../../access';
import type { DocumentRequest } from '../../access/document-auth';
import { DocumentsCommandService, type WriteResult } from '../application/DocumentsCommand.service';
import { DocumentsQueryService, type DocumentRecord } from '../application/DocumentsQuery.service';
import { parseCreateBody, parseStatusQuery } from './Documents.requests';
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
  ) {}

  /** `{ data }`: the type's one document in `status`, masked like an item read, or `null`. */
  @Get(DOCUMENTS_ROUTES.BY_SLUG)
  @ReviewerReadable()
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
  @Post(DOCUMENTS_ROUTES.BY_SLUG)
  @RequirePermission({ action: PermissionAction.create, subjectParam: SLUG_PARAM })
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  create(
    @Req() req: DocumentRequest,
    @Param(SLUG_PARAM) slug: string,
    @Body() body: unknown,
  ): Promise<WriteResult> {
    return this.commands.create(req.user.actor, slug, parseCreateBody(body));
  }
}
