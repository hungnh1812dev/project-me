import { Controller, Get, Header, Param, Query, Req } from '@nestjs/common';

import { SLUG_PARAM } from '../../../common/constants/Api.constants';
import { NO_STORE_HEADER } from '../../../common/constants/Http.constants';
import { Throttle } from '../../../common/guards/Throttle.guard';
import { parseRequest } from '../../../common/http/RequestParsing.rules';
import { documentIdSchema } from '../../../common/validation/SharedSchemas.rules';
import { PermissionAction, RequirePermission, ReviewerReadable } from '../../access';
import type { DocumentRequest } from '../../access/document-auth';
import {
  DocumentsQueryService,
  type DocumentRecord,
  type DocumentRowPage,
} from '../application/DocumentsQuery.service';
import { parseListQuery, parseStatusQuery } from './Documents.requests';
import {
  DOCUMENT_ID_PARAM,
  DOCUMENT_KINDS,
  DOCUMENTS_RATE_LIMIT_POLICIES,
  DOCUMENTS_ROUTES,
  FILTER_KEY_PREFIX,
} from './DocumentsHttp.constants';
import { DocumentsOfKind } from './TypeKind.guard';

/** CE-11, CE-12: the routes of collection types (`documents/collection/:slug...`). */
@Controller(DOCUMENTS_ROUTES.COLLECTION_ROOT)
@DocumentsOfKind(DOCUMENT_KINDS.COLLECTION)
export class CollectionDocumentsController {
  constructor(private readonly documents: DocumentsQueryService) {}

  @Get(DOCUMENTS_ROUTES.BY_SLUG)
  @ReviewerReadable({ listKeyPrefixes: [FILTER_KEY_PREFIX] })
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

  @Get(DOCUMENTS_ROUTES.BY_ID)
  @ReviewerReadable()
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
    );
  }
}
