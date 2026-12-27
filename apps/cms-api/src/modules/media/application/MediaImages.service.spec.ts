import type { AccessPolicyService, ActorContext } from '../../access';
import type { LiveMediaFile, MediaRepository } from './Media.port';
import { MediaImagesService } from './MediaImages.service';

function serviceWith(found: LiveMediaFile | undefined) {
  const findLiveOfMimeTypes = jest.fn(() => Promise.resolve(found));
  const findReadableFiles = jest.fn(() => Promise.resolve(new Map()));
  const rowFilter = jest.fn(() => ({ allowed: true, where: null }));
  const service = new MediaImagesService(
    { findLiveOfMimeTypes, findReadableFiles } as unknown as MediaRepository,
    {
      policy: () => Promise.resolve({ evaluator: { rowFilter } }),
    } as unknown as AccessPolicyService,
  );
  return { service, findLiveOfMimeTypes, findReadableFiles, rowFilter };
}

describe('MediaImagesService.findLiveImage', () => {
  it('returns the delivery values of a live image', async () => {
    const file = {
      id: 4,
      documentId: 'uuid-1',
      url: 'https://x/a.png',
      thumbnailUrl: 'https://x/a_t.png',
    };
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

describe('MediaImagesService.findReadableLiveImage', () => {
  const actor = {} as ActorContext;
  const live = { id: 4, documentId: 'uuid-1', url: 'https://x/a.png', thumbnailUrl: null };

  it('resolves the public id to the internal one and returns the live image', async () => {
    const { service, findReadableFiles, findLiveOfMimeTypes } = serviceWith(live);
    findReadableFiles.mockResolvedValue(new Map([['uuid-1', { id: 4, mimeType: 'image/png' }]]));
    await expect(service.findReadableLiveImage(actor, 'uuid-1')).resolves.toEqual(live);
    expect((findLiveOfMimeTypes.mock.calls[0] as unknown[])[0]).toBe(4);
  });

  it('is null when the actor cannot read media or the file is not readable', async () => {
    const denied = serviceWith(live);
    denied.rowFilter.mockReturnValue({ allowed: false, where: null });
    await expect(denied.service.findReadableLiveImage(actor, 'uuid-1')).resolves.toBeNull();
    expect(denied.findReadableFiles).not.toHaveBeenCalled();

    const unknown = serviceWith(live);
    await expect(unknown.service.findReadableLiveImage(actor, 'uuid-1')).resolves.toBeNull();
  });

  it('is null for a readable file that is not a live image', async () => {
    const { service, findReadableFiles } = serviceWith(undefined);
    findReadableFiles.mockResolvedValue(
      new Map([['uuid-1', { id: 5, mimeType: 'application/pdf' }]]),
    );
    await expect(service.findReadableLiveImage(actor, 'uuid-1')).resolves.toBeNull();
  });

  it('gives a reviewer the placeholder URLs, never the stored ones (RV-12)', async () => {
    const { service, findReadableFiles } = serviceWith({
      id: 4,
      documentId: 'uuid-1',
      url: 'https://x/a.png',
      thumbnailUrl: 'https://x/a_t.png',
    });
    findReadableFiles.mockResolvedValue(new Map([['uuid-1', { id: 4, mimeType: 'image/png' }]]));
    const reviewer = { kind: 'reviewer' } as ActorContext;
    await expect(service.findReadableLiveImage(reviewer, 'uuid-1')).resolves.toEqual({
      id: 4,
      documentId: 'uuid-1',
      url: '/api/v1/media-placeholders/image.svg',
      thumbnailUrl: '/api/v1/media-placeholders/image.svg',
    });
  });
});
