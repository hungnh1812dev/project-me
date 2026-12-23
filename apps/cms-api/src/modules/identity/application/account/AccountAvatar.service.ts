import { Inject, Injectable } from '@nestjs/common';

import { requireAccountActor, type AuthenticatedAccount } from '../../../access';
import { MediaImagesService } from '../../../media';
import { avatarNotAnImage, notSignedIn } from '../../domain/Identity.errors';
import { AuthService, type AccountProfile } from '../Auth.service';
import { ACCOUNT_REPOSITORY, type AccountRepository } from '../Identity.port';

/** `PATCH /auth/me`: the signed-in account sets or removes its own avatar. */
@Injectable()
export class AccountAvatarService {
  constructor(
    @Inject(ACCOUNT_REPOSITORY) private readonly accounts: AccountRepository,
    private readonly images: MediaImagesService,
    private readonly auth: AuthService,
  ) {}

  /**
   * Only the session's own account. A reviewer session is refused (403, like
   * every reviewer write); a file that is not a live image the account may
   * read answers 422. `null` removes the avatar. Answers like `GET /auth/me`.
   */
  async setAvatar(
    session: AuthenticatedAccount,
    mediaDocumentId: string | null,
  ): Promise<AccountProfile> {
    const actor = requireAccountActor(session.actor);
    const avatarMediaId = await this.resolveAvatarMediaId(session, mediaDocumentId);
    const isStored = await this.accounts.storeAvatar(actor.accountId, avatarMediaId);
    if (!isStored) throw notSignedIn();
    return this.auth.me(session.accountId);
  }

  private async resolveAvatarMediaId(
    session: AuthenticatedAccount,
    mediaDocumentId: string | null,
  ): Promise<number | null> {
    if (mediaDocumentId === null) return null;
    const image = await this.images.findReadableLiveImage(session.actor, mediaDocumentId);
    if (image === null) throw avatarNotAnImage();
    return image.id;
  }
}
