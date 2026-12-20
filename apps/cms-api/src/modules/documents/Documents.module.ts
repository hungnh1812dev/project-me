import { Module } from '@nestjs/common';

import { DatabaseModule } from '../../infrastructure/database/Database.module';
import { AccessModule } from '../access';
import { DocumentAuthModule } from '../access/document-auth';
import { ContentEngineModule } from '../content-engine';
import { MediaModule } from '../media';
import { KyselyDocumentRepository } from './adapters/KyselyDocument.repository';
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
import { PresenceService } from './application/Presence.service';
import { PublishService } from './application/Publish.service';
import { SingleDocumentService } from './application/SingleDocument.service';
import { BulkController, CollectionBulkController } from './http/Bulk.controller';
import { CollectionDocumentsController } from './http/CollectionDocuments.controller';
import { DocumentsController } from './http/Documents.controller';
import { SingleDocumentsController } from './http/SingleDocuments.controller';
import { TypeKindGuard } from './http/TypeKind.guard';

/** Activity tracking `none`: the default; records nothing. A `database` recorder replaces this binding. */
const NO_ACTIVITY_RECORDER: ActivityRecorder = {
  record: () => Promise.resolve(),
};

/** Document reads, writes, publish and delete: JWT, API token or anonymous, through the access layer. */
@Module({
  imports: [AccessModule, ContentEngineModule, DatabaseModule, DocumentAuthModule, MediaModule],
  // BulkController first: `documents/:slug/bulk/publish` must not match `:slug/:documentId/publish`.
  // The kind controllers come before DocumentsController so `single` and `collection` never match its `:slug`.
  controllers: [
    CollectionBulkController,
    BulkController,
    SingleDocumentsController,
    CollectionDocumentsController,
    DocumentsController,
  ],
  providers: [
    TypeKindGuard,
    DocumentsQueryService,
    DocumentsCommandService,
    PublishService,
    DiscardService,
    BulkService,
    PresenceService,
    SingleDocumentService,
    { provide: DOCUMENT_REPOSITORY, useClass: KyselyDocumentRepository },
    {
      provide: PRESENCE_ACCOUNT_LOOKUP,
      useClass: PrismaPresenceAccountAdapter,
    },
    { provide: ACTIVITY_RECORDER, useValue: NO_ACTIVITY_RECORDER },
  ],
  exports: [DocumentsQueryService],
})
export class DocumentsModule {}
