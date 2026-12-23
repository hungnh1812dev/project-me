import { DOMAIN_ERROR_KINDS, DomainError } from '../../../../common/errors/Domain.errors';
import type { AuthenticatedAccount } from '../../../access';
import type { MediaImagesService } from '../../../media';
import { AUTH_ERROR_CODES } from '../../domain/Identity.constants';
import type { AuthService } from '../Auth.service';
import type { AccountRepository } from '../Identity.port';
import { AccountAvatarService } from './AccountAvatar.service';

const OWN_ACCOUNT_ID = 11;
const MEDIA_UUID = '0b0e2c58-6f4e-4c53-9a35-0f4b8f4e5a11';
const profile = { id: 'acc-1', avatar: null };

function sessionOf(kind: 'account' | 'reviewer'): AuthenticatedAccount {
  return {
    accountId: 'acc-1',
    tokenVersion: 0,
    policyVersion: 0,
    actor: { kind, accountId: OWN_ACCOUNT_ID } as never,
  };
}

function setup(image: { id: number } | null = { id: 42 }) {
  const storeAvatar = jest.fn().mockResolvedValue(true);
  const findReadableLiveImage = jest.fn().mockResolvedValue(image);
  const me = jest.fn().mockResolvedValue(profile);
  const service = new AccountAvatarService(
    { storeAvatar } as unknown as AccountRepository,
    { findReadableLiveImage } as unknown as MediaImagesService,
    { me } as unknown as AuthService,
  );
  return { service, storeAvatar, findReadableLiveImage, me };
}

describe('AccountAvatarService.setAvatar', () => {
  it('stores the internal id on the session account only and answers the profile', async () => {
    const { service, storeAvatar, findReadableLiveImage, me } = setup();
    const session = sessionOf('account');
    await expect(service.setAvatar(session, MEDIA_UUID)).resolves.toBe(profile);
    expect(findReadableLiveImage).toHaveBeenCalledWith(session.actor, MEDIA_UUID);
    expect(storeAvatar).toHaveBeenCalledWith(OWN_ACCOUNT_ID, 42);
    expect(me).toHaveBeenCalledWith('acc-1');
  });

  it('null removes the avatar without a media lookup', async () => {
    const { service, storeAvatar, findReadableLiveImage } = setup();
    await service.setAvatar(sessionOf('account'), null);
    expect(findReadableLiveImage).not.toHaveBeenCalled();
    expect(storeAvatar).toHaveBeenCalledWith(OWN_ACCOUNT_ID, null);
  });

  it('422 AVATAR_NOT_AN_IMAGE for a missing, deleted, unreadable or non-image file', async () => {
    const { service, storeAvatar } = setup(null);
    const refusal: unknown = await service
      .setAvatar(sessionOf('account'), MEDIA_UUID)
      .catch((error: unknown) => error);
    expect(refusal).toBeInstanceOf(DomainError);
    expect((refusal as DomainError).kind).toBe(DOMAIN_ERROR_KINDS.UNPROCESSABLE);
    expect((refusal as DomainError).errorCode).toBe(AUTH_ERROR_CODES.AVATAR_NOT_AN_IMAGE);
    expect(storeAvatar).not.toHaveBeenCalled();
  });

  it('refuses a reviewer session with 403 and changes nothing', async () => {
    const { service, storeAvatar } = setup();
    const refusal: unknown = await service
      .setAvatar(sessionOf('reviewer'), null)
      .catch((error: unknown) => error);
    expect((refusal as DomainError).kind).toBe(DOMAIN_ERROR_KINDS.FORBIDDEN);
    expect(storeAvatar).not.toHaveBeenCalled();
  });

  it('401 when the account row is gone', async () => {
    const { service, storeAvatar } = setup();
    storeAvatar.mockResolvedValue(false);
    const refusal: unknown = await service
      .setAvatar(sessionOf('account'), null)
      .catch((error: unknown) => error);
    expect((refusal as DomainError).kind).toBe(DOMAIN_ERROR_KINDS.UNAUTHENTICATED);
  });
});
