import { Module } from '@nestjs/common';

import { AccessModule } from '../access';
import { ContentEngineModule } from '../content-engine';
import { CONTENT_SDL_FILE } from '../graphql';
import { ContentTypesService } from './application/ContentTypes.service';
import { DefinitionValidationService } from './application/DefinitionValidation.service';
import { SCHEMA_SAVE_DERIVED_FILES, SchemaSaveService } from './application/SchemaSave.service';
import { ContentTypesController } from './http/ContentTypes.controller';

/** Content types API: reads need the access policy, the owner's validate and save the content engine. */
@Module({
  imports: [AccessModule, ContentEngineModule],
  controllers: [ContentTypesController],
  providers: [
    ContentTypesService,
    DefinitionValidationService,
    SchemaSaveService,
    { provide: SCHEMA_SAVE_DERIVED_FILES, useValue: [CONTENT_SDL_FILE] },
  ],
})
export class ContentTypesModule {}
