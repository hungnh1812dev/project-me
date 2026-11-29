import { Module } from '@nestjs/common';

import { type IAppConfig } from '../../config/AppConfig.setup';
import { APP_CONFIG } from '../../config/Config.constants';
import { CONTENT_TRANSACTION_RUNNER } from '../../infrastructure/database/TransactionRunner.port';
import { ContentDbProvider, createMigrationDb } from './adapters/ContentDatabase.adapter';
import { FsContentFolder } from './adapters/ContentFolder.adapter';
import { KyselyContentTransactionRunner } from './adapters/KyselyContentTransactionRunner.adapter';
import { PgContentTypeRepository } from './adapters/PgContentType.repository';
import { CONTENT_FOLDER, CONTENT_TYPE_REPOSITORY } from './application/ContentEngine.port';
import { ContentRegistry } from './application/ContentRegistry.service';
import { ContentTypeFilesService } from './application/ContentTypeFiles.service';

@Module({
  providers: [
    ContentRegistry,
    ContentTypeFilesService,
    { provide: CONTENT_FOLDER, useFactory: () => new FsContentFolder() },
    ContentDbProvider,
    {
      provide: CONTENT_TYPE_REPOSITORY,
      inject: [APP_CONFIG],
      useFactory: (config: IAppConfig) =>
        new PgContentTypeRepository(createMigrationDb(config.database)),
    },
    {
      provide: CONTENT_TRANSACTION_RUNNER,
      useClass: KyselyContentTransactionRunner,
    },
  ],
  exports: [
    ContentRegistry,
    ContentTypeFilesService,
    ContentDbProvider,
    CONTENT_TRANSACTION_RUNNER,
  ],
})
export class ContentEngineModule {}
