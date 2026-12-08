import { CLOUDINARY_DELIVERY_ORIGIN } from '../domain/Media.constants';
import { DocumentMediaService } from './DocumentMedia.service';
import type { MediaRepository, MediaStorage, StoredMediaProvider } from './Media.port';

const S3_ORIGIN = 'https://bucket.s3.example.com';

function build(provider: StoredMediaProvider, hasLiveCloudinary: boolean) {
  const hasLiveFiles = jest.fn().mockResolvedValue(hasLiveCloudinary);
  const origin = provider === 'cloudinary' ? CLOUDINARY_DELIVERY_ORIGIN : S3_ORIGIN;
  const service = new DocumentMediaService(
    { hasLiveFiles } as unknown as MediaRepository,
    { provider, deliveryOrigin: origin } as unknown as MediaStorage,
    {} as never,
    {} as never,
  );
  return { service, hasLiveFiles };
}

describe('DocumentMediaService.richtextImageOrigins', () => {
  it('adds the Cloudinary origin when a live Cloudinary file remains after a switch', async () => {
    const { service, hasLiveFiles } = build('s3', true);
    await expect(service.richtextImageOrigins()).resolves.toEqual([
      S3_ORIGIN,
      CLOUDINARY_DELIVERY_ORIGIN,
    ]);
    expect(hasLiveFiles).toHaveBeenCalledWith('cloudinary');
  });

  it('keeps only the active origin without a live Cloudinary file', async () => {
    const { service } = build('s3', false);
    await expect(service.richtextImageOrigins()).resolves.toEqual([S3_ORIGIN]);
  });

  it('answers one origin and runs no query while Cloudinary is active', async () => {
    const { service, hasLiveFiles } = build('cloudinary', true);
    await expect(service.richtextImageOrigins()).resolves.toEqual([CLOUDINARY_DELIVERY_ORIGIN]);
    expect(hasLiveFiles).not.toHaveBeenCalled();
  });
});
