import { Module } from '@nestjs/common';

import { DatabaseModule } from '../../infrastructure/database/Database.module';
import { AccessModule } from '../access';
import { DocumentAuthModule } from '../access/document-auth';
import { ContentEngineModule } from '../content-engine';
import { MediaModule } from '../media';
import { KyselyDocumentRepository } from './adapters/KyselyDocument.repository';
import { KyselyPublishStateCounter } from './adapters/KyselyPublishState.counter';
import { PrismaPresenceAccountAdapter } from './adapters/PrismaPresenceAccount.adapter';
import { BulkService } from './application/Bulk.service';
import { DiscardService } from './application/Discard.service';
import {
  ACTIVITY_RECORDER,
  DOCUMENT_REPOSITORY,
  PRESENCE_ACCOUNT_LOOKUP,
  type ActivityRecorder,
} from './application/Documents.port';
import { DocumentsCommandService } from './application/DocumentsCommand.service';
import { DocumentsQueryService } from './application/DocumentsQuery.service';
import { DocumentStatsService, PUBLISH_STATE_COUNTER } from './application/DocumentStats.service';
import { PresenceService } from './application/Presence.service';
import { PublishService } from './application/Publish.service';
import { SingleDocumentService } from './application/SingleDocument.service';
import { CollectionBulkController } from './http/Bulk.controller';
import { CollectionDocumentsController } from './http/CollectionDocuments.controller';
import { DocumentStatsController } from './http/DocumentStats.controller';
import { SingleDocumentsController } from './http/SingleDocuments.controller';
import { TypeKindGuard } from './http/TypeKind.guard';

/** Activity tracking `none`: the default; records nothing. A `database` recorder replaces this binding. */
const NO_ACTIVITY_RECORDER: ActivityRecorder = {
  record: () => Promise.resolve(),
};

/** Document reads, writes, publish and delete: JWT, API token or anonymous, through the access layer. */
@Module({
  imports: [AccessModule, ContentEngineModule, DatabaseModule, DocumentAuthModule, MediaModule],
  // The bulk controller first: `documents/collection/:slug/bulk/publish` must not match `:slug/:documentId/publish`.
  controllers: [
    CollectionBulkController,
    SingleDocumentsController,
    CollectionDocumentsController,
    DocumentStatsController,
  ],
  providers: [
    TypeKindGuard,
    DocumentStatsService,
    DocumentsQueryService,
    DocumentsCommandService,
    PublishService,
    DiscardService,
    BulkService,
    PresenceService,
    SingleDocumentService,
    { provide: DOCUMENT_REPOSITORY, useClass: KyselyDocumentRepository },
    { provide: PUBLISH_STATE_COUNTER, useClass: KyselyPublishStateCounter },
    {
      provide: PRESENCE_ACCOUNT_LOOKUP,
      useClass: PrismaPresenceAccountAdapter,
    },
    { provide: ACTIVITY_RECORDER, useValue: NO_ACTIVITY_RECORDER },
  ],
  exports: [DocumentsQueryService, DocumentStatsService],
})
export class DocumentsModule {}
