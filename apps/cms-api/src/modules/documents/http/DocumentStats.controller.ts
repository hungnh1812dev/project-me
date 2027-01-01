import { Controller, Get, Header, Query, UseGuards } from '@nestjs/common';
import { z } from 'zod';

import { NO_STORE_HEADER } from '../../../common/constants/Http.constants';
import { Throttle } from '../../../common/guards/Throttle.guard';
import { parseRequest } from '../../../common/http/RequestParsing.rules';
import {
  ACTIVITY_STATS_SUBJECT,
  JwtAuthGuard,
  PermissionAction,
  PermissionGuard,
  RequirePermission,
  ReviewerReadable,
} from '../../access';
import { DocumentStatsService, type DocumentStats } from '../application/DocumentStats.service';
import { DOCUMENTS_RATE_LIMIT_POLICIES } from './DocumentsHttp.constants';

const DOCUMENT_STATS_ROUTE = 'document-stats';

const noQuerySchema = z.strictObject({});

/**
 * CE-25: totals over all types, so no caller learns which type or document a
 * number comes from. Opened by the grant of the home page charts (SA-18).
 */
@Controller(DOCUMENT_STATS_ROUTE)
export class DocumentStatsController {
  constructor(private readonly documentStats: DocumentStatsService) {}

  @Get()
  @Throttle(DOCUMENTS_RATE_LIMIT_POLICIES.DOCUMENT_STATS)
  @Header(NO_STORE_HEADER.NAME, NO_STORE_HEADER.VALUE)
  @ReviewerReadable()
  @RequirePermission({ action: PermissionAction.read, subject: ACTIVITY_STATS_SUBJECT })
  @UseGuards(JwtAuthGuard, PermissionGuard)
  read(@Query() query: unknown): Promise<DocumentStats> {
    parseRequest(noQuerySchema, query);
    return this.documentStats.stats();
  }
}
