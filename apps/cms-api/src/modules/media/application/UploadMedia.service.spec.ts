import { Readable } from 'node:stream';

import { systemRole } from '../../../../test/fixtures/Access.fixture';
import { Clock } from '../../../common/time/Clock.service';
import type { AccountActor } from '../../access';
import { FakeMediaStorage } from '../adapters/Fake.adapter';
import type {
  MediaRepository,
  PreparedUpload,
  ReceivedUpload,
  UploadProcessor,
  UploadStream,
} from './Media.port';
import { UploadMediaService } from './UploadMedia.service';

const actor: AccountActor = {
  kind: 'account',
  accountId: 5,
  role: systemRole('editor'),
};

class LocalProviderStorage extends FakeMediaStorage {
  override readonly provider = 'local';
}

function stubs(createError?: Error, storage: FakeMediaStorage = new FakeMediaStorage()) {
  const dispose = jest.fn(() => Promise.resolve());
  const received = {
    fileName: 'a.png',
    alt: null,
    dispose,
  } as unknown as ReceivedUpload;
  const prepared: PreparedUpload = {
    fileName: 'a_ffffffff.png',
    mimeType: 'image/png',
    kind: 'image',
    size: 3,
    sha256: 'f'.repeat(64),
    width: 1,
    height: 1,
    open: () => Readable.from([Buffer.from('abc')]),
  };
  const processor = {
    receive: jest.fn(() => Promise.resolve(received)),
    prepare: jest.fn(() => Promise.resolve(prepared)),
  } as unknown as UploadProcessor;
  const create = jest.fn(() =>
    createError === undefined
      ? Promise.resolve({
          documentId: 'doc',
          fileName: 'a_ffffffff.png',
          mimeType: 'image/png',
          size: 3,
          width: 1,
          height: 1,
          alt: null,
          url: 'u',
          thumbnailUrl: 't',
          isReviewerPreset: false,
          sha256: 'ab',
          createdAt: new Date(0),
          updatedAt: new Date(0),
        })
      : Promise.reject(createError),
  );
  const repository = { create } as unknown as MediaRepository;
  const logger = { info: jest.fn(), warn: jest.fn(), error: jest.fn() };
  const service = new UploadMediaService(processor, repository, new Clock(), storage, logger);
  return { service, storage, create, dispose };
}

describe('UploadMediaService.upload', () => {
  const upload = {} as UploadStream;

  it('stores under a UUIDv7 key, records the row and removes the temp file', async () => {
    const { service, storage, create, dispose } = stubs();
    const view = await service.upload(actor, upload);
    expect(view.documentId).toBe('doc');
    expect(storage.keys()).toHaveLength(1);
    expect(storage.get(storage.keys()[0]!)?.fileName).toBe('a_ffffffff.png');
    const [call] = create.mock.calls as unknown as [[Record<string, unknown>]];
    expect(call[0]).toMatchObject({
      storageKey: storage.keys()[0],
      createdById: 5,
      provider: storage.provider,
    });
    expect(dispose).toHaveBeenCalledTimes(1);
  });

  it('records the provider of the storage that stored the file', async () => {
    const { service, create } = stubs(undefined, new LocalProviderStorage());
    await service.upload(actor, upload);
    const [call] = create.mock.calls as unknown as [[Record<string, unknown>]];
    expect(call[0]).toMatchObject({ provider: 'local' });
  });

  it('removes the stored object when the row cannot be written', async () => {
    const { service, storage, dispose } = stubs(new Error('db down'));
    await expect(service.upload(actor, upload)).rejects.toThrow('db down');
    expect(storage.keys()).toEqual([]);
    expect(dispose).toHaveBeenCalledTimes(1);
  });
});
