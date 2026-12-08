import type { MediaRepository } from './Media.port';
import { MediaImagesService } from './MediaImages.service';

function serviceWith(found: { id: number; url: string; thumbnailUrl: string | null } | undefined) {
  const findLiveOfMimeTypes = jest.fn(() => Promise.resolve(found));
  const service = new MediaImagesService({ findLiveOfMimeTypes } as unknown as MediaRepository);
  return { service, findLiveOfMimeTypes };
}

describe('MediaImagesService.findLiveImage', () => {
  it('returns the delivery values of a live image', async () => {
    const file = { id: 4, url: 'https://x/a.png', thumbnailUrl: 'https://x/a_t.png' };
    const { service, findLiveOfMimeTypes } = serviceWith(file);
    await expect(service.findLiveImage(4)).resolves.toEqual(file);
    const mimeTypes = (findLiveOfMimeTypes.mock.calls[0] as unknown[])[1] as string[];
    expect(mimeTypes).toContain('image/png');
    expect(mimeTypes.every((mime) => mime.startsWith('image/'))).toBe(true);
  });

  it('is null for a missing, deleted or non-image file (the repository finds none)', async () => {
    await expect(serviceWith(undefined).service.findLiveImage(9)).resolves.toBeNull();
  });

  it('passes the unit of work through', async () => {
    const { service, findLiveOfMimeTypes } = serviceWith(undefined);
    const unit = {} as never;
    await service.findLiveImage(9, unit);
    expect((findLiveOfMimeTypes.mock.calls[0] as unknown[])[2]).toBe(unit);
  });
});
