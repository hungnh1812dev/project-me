import { DomainError } from '../../../common/errors/Domain.errors';
import { AUTH_ERROR_CODES } from '../domain/Identity.constants';
import { hashPassword, verifyPassword } from './account/Password.service';
import { AuthService } from './Auth.service';

jest.mock('./account/Password.service', () => ({
  hashPassword: jest.fn(),
  verifyPassword: jest.fn(() => Promise.resolve(false)),
}));

describe('AuthService dummy hash', () => {
  it('retries after a failed hash so unknown emails still get the 401', async () => {
    jest
      .mocked(hashPassword)
      .mockRejectedValueOnce(new Error('out of memory'))
      .mockResolvedValue('dummy');
    const service = new AuthService(
      { findLoginAccount: jest.fn().mockResolvedValue(null) } as never,
      {} as never,
      {} as never,
      {} as never,
      {
        recordStandalone: jest.fn(),
        emailHmac: () => null,
      } as never,
      {} as never,
    );

    await expect(service.ready()).rejects.toThrow('out of memory');

    const refusal: unknown = await service
      .login({ email: 'nobody@example.test', password: 'x', rememberMe: false }, {} as never)
      .catch((error: unknown) => error);
    expect(refusal).toBeInstanceOf(DomainError);
    expect((refusal as DomainError).errorCode).toBe(AUTH_ERROR_CODES.INVALID_CREDENTIALS);
    expect(verifyPassword).toHaveBeenCalledWith('dummy', 'x');
  });
});

describe('AuthService.me avatar', () => {
  const profile = (avatarMediaId: number | null) => ({
    documentId: 'doc-1',
    email: 'a@example.test',
    displayName: 'A',
    roleSlug: 'editor',
    roleName: 'Editor',
    status: 'active',
    deletedAt: null,
    is2faEnabled: false,
    twoFaMethod: null,
    avatarMediaId,
  });
  const serviceWith = (avatarMediaId: number | null, findLiveImage: jest.Mock) =>
    new AuthService(
      { findProfile: jest.fn().mockResolvedValue(profile(avatarMediaId)) } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { findLiveImage } as never,
    );

  it('answers null without an avatar and does not look one up', async () => {
    const findLiveImage = jest.fn();
    const me = await serviceWith(null, findLiveImage).me('doc-1');
    expect(me.avatar).toBeNull();
    expect(findLiveImage).not.toHaveBeenCalled();
  });

  it('answers null for a deleted or non-image file', async () => {
    const findLiveImage = jest.fn().mockResolvedValue(null);
    const me = await serviceWith(7, findLiveImage).me('doc-1');
    expect(me.avatar).toBeNull();
    expect(findLiveImage).toHaveBeenCalledWith(7);
  });

  it('answers the public id, url and thumbnail of a live image', async () => {
    const findLiveImage = jest.fn().mockResolvedValue({
      id: 7,
      documentId: 'media-1',
      url: '/u/a.png',
      thumbnailUrl: '/u/a-t.png',
    });
    const me = await serviceWith(7, findLiveImage).me('doc-1');
    expect(me.avatar).toEqual({ id: 'media-1', url: '/u/a.png', thumbnailUrl: '/u/a-t.png' });
  });
});

describe('AuthService.reviewerMe', () => {
  const build = (record: object | null) =>
    new AuthService(
      { findProfile: jest.fn().mockResolvedValue(record) } as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
      { findLiveImage: jest.fn() } as never,
    );
  const record = {
    documentId: 'doc-1',
    email: 'r@example.test',
    displayName: 'Reviewer 1',
    roleSlug: 'reviewer',
    roleName: 'Reviewer',
    status: 'active',
    deletedAt: null,
    is2faEnabled: false,
    twoFaMethod: null,
    avatarMediaId: 3,
  };

  it('answers exactly the display name and the role slug and name', async () => {
    await expect(build(record).reviewerMe('doc-1')).resolves.toEqual({
      displayName: 'Reviewer 1',
      role: { slug: 'reviewer', name: 'Reviewer' },
    });
  });

  it('refuses a missing or disabled account', async () => {
    await expect(build(null).reviewerMe('doc-1')).rejects.toBeDefined();
    await expect(
      build({ ...record, status: 'disabled' }).reviewerMe('doc-1'),
    ).rejects.toBeDefined();
  });
});
