import { Inject, Injectable } from '@nestjs/common';

import type { UnitOfWork } from '../../../infrastructure/database/TransactionRunner.port';
import type { MediaReferenceSource } from '../../media';
import { ACCOUNT_REPOSITORY, type AccountRepository } from '../application/Identity.port';

/** Tells media that a file an account holds as its avatar is in use (delete and purge refuse it). */
@Injectable()
export class AccountAvatarReference implements MediaReferenceSource {
  constructor(@Inject(ACCOUNT_REPOSITORY) private readonly accounts: AccountRepository) {}

  isReferenced(mediaId: number, unit?: UnitOfWork): Promise<boolean> {
    return this.accounts.hasLiveAccountWithAvatar(mediaId, unit);
  }
}
