import { Readable } from 'node:stream';

import { DeleteObjectCommand, PutObjectCommand, S3ServiceException } from '@aws-sdk/client-s3';

import type { PutObjectInput } from '../application/Media.port';
import {
  contentDispositionOf,
  createS3MediaClient,
  S3MediaStorage,
  s3ObjectKeyOf,
} from './S3.adapter';

const KEY = '01900000-0000-7000-8000-000000000001';
const PUBLIC_URL = 'https://media.example.com';
const BUCKET = 'abyss-media';
const BYTE_LENGTH = 7;

function createStorage(prefix?: string, send: jest.Mock = jest.fn().mockResolvedValue({})) {
  const storage = new S3MediaStorage({ send }, { bucket: BUCKET, publicUrl: PUBLIC_URL, prefix });
  return { storage, send };
}

function putInput(overrides: Partial<PutObjectInput> = {}): PutObjectInput {
  return {
    key: KEY,
    kind: 'image',
    mimeType: 'image/webp',
    fileName: 'photo_abcd1234.webp',
    size: BYTE_LENGTH,
    body: Readable.from([Buffer.from('payload')]),
    ...overrides,
  };
}

function firstSentCommand<T>(send: jest.Mock): T {
  const [calls] = send.mock.calls as [T][];
  return calls[0];
}

function notFound(name: string, status: number) {
  return new S3ServiceException({
    name,
    $fault: 'client',
    $metadata: { httpStatusCode: status },
    message: 'missing',
  });
}

describe('s3ObjectKeyOf', () => {
  it('joins the prefix and the key, or returns the key alone', () => {
    expect(s3ObjectKeyOf(KEY, 'media/v1')).toBe(`media/v1/${KEY}`);
    expect(s3ObjectKeyOf(KEY, undefined)).toBe(KEY);
  });
});

describe('contentDispositionOf', () => {
  it('quotes a plain name and repeats it percent-encoded', () => {
    expect(contentDispositionOf('photo_abcd1234.webp')).toBe(
      `inline; filename="photo_abcd1234.webp"; filename*=UTF-8''photo_abcd1234.webp`,
    );
  });

  it('replaces non-ASCII, quote, backslash and control characters in the fallback', () => {
    const header = contentDispositionOf('Tài "liệu"\\\n_1.pdf');
    expect(header).toContain('filename="T_i _li_u____1.pdf"');
    expect(header).toContain("filename*=UTF-8''T%C3%A0i%20%22li%E1%BB%87u%22%5C%0A_1.pdf");
  });

  it('escapes the characters encodeURIComponent keeps', () => {
    expect(contentDispositionOf("a'(b)*.pdf")).toContain("UTF-8''a%27%28b%29%2A.pdf");
  });
});

describe('S3MediaStorage', () => {
  it('reports provider s3 and the origin of the public URL', () => {
    const { storage } = createStorage();
    expect(storage.provider).toBe('s3');
    expect(storage.deliveryOrigin).toBe('https://media.example.com');
  });

  it('sends one PutObject with the metadata and no ACL', async () => {
    const { storage, send } = createStorage('media');
    const input = putInput();
    await storage.put(input);

    expect(send).toHaveBeenCalledTimes(1);
    const command = firstSentCommand<PutObjectCommand>(send);
    expect(command).toBeInstanceOf(PutObjectCommand);
    expect(command.input).toEqual({
      Bucket: BUCKET,
      Key: `media/${KEY}`,
      Body: input.body,
      ContentLength: BYTE_LENGTH,
      ContentType: 'image/webp',
      CacheControl: 'public, max-age=31536000, immutable',
      ContentDisposition: contentDispositionOf('photo_abcd1234.webp'),
    });
    expect(command.input).not.toHaveProperty('ACL');
  });

  it('returns the public URL, the thumbnail being the URL for an image only', async () => {
    const { storage } = createStorage('media');
    const image = await storage.put(putInput());
    expect(image).toEqual({
      url: `${PUBLIC_URL}/media/${KEY}`,
      thumbnailUrl: `${PUBLIC_URL}/media/${KEY}`,
    });

    for (const [kind, mimeType] of [
      ['pdf', 'application/pdf'],
      ['video', 'video/mp4'],
      ['audio', 'audio/mpeg'],
    ] as const) {
      const stored = await storage.put(putInput({ kind, mimeType }));
      expect(stored).toEqual({ url: `${PUBLIC_URL}/media/${KEY}`, thumbnailUrl: null });
    }
  });

  it('uses the storage key alone without a prefix', async () => {
    const { storage } = createStorage();
    expect((await storage.put(putInput())).url).toBe(`${PUBLIC_URL}/${KEY}`);
  });

  it('puts a name with non-ASCII and quote characters in Content-Disposition only', async () => {
    const { storage, send } = createStorage();
    await storage.put(putInput({ fileName: 'Tài "liệu"_abcd1234.pdf', kind: 'pdf' }));
    const { input } = firstSentCommand<PutObjectCommand>(send);
    expect(input.Key).toBe(KEY);
    expect(input.ContentDisposition).toContain('filename="T_i _li_u__');
  });

  it('deletes the same object key for every kind', async () => {
    const { storage, send } = createStorage('media');
    for (const kind of ['image', 'pdf', 'video', 'audio'] as const) {
      await storage.delete(KEY, kind);
    }
    expect(send).toHaveBeenCalledTimes(4);
    for (const [command] of send.mock.calls as [DeleteObjectCommand][]) {
      expect(command).toBeInstanceOf(DeleteObjectCommand);
      expect(command.input).toEqual({ Bucket: BUCKET, Key: `media/${KEY}` });
    }
  });

  it('treats a not-found answer as success', async () => {
    const send = jest.fn().mockRejectedValue(notFound('NoSuchKey', 404));
    await expect(
      createStorage(undefined, send).storage.delete(KEY, 'image'),
    ).resolves.toBeUndefined();
    send.mockRejectedValue(notFound('Other', 404));
    await expect(
      createStorage(undefined, send).storage.delete(KEY, 'image'),
    ).resolves.toBeUndefined();
  });

  it('throws any other delete error without leaking its message', async () => {
    const send = jest
      .fn()
      .mockRejectedValue(
        Object.assign(new Error('secret-access-key rejected'), { name: 'AccessDenied' }),
      );
    const failure = await createStorage(undefined, send)
      .storage.delete(KEY, 'image')
      .catch((e: Error) => e);
    expect(failure).toBeInstanceOf(Error);
    expect((failure as Error).message).toBe('S3 delete failed: AccessDenied');
  });
});

describe('createS3MediaClient', () => {
  const credentials = { accessKeyId: 'id', secretAccessKey: 'secret' };

  it('is virtual-hosted on AWS (no endpoint)', async () => {
    const client = createS3MediaClient({
      region: 'eu-west-1',
      endpoint: undefined,
      ...credentials,
    });
    expect(await client.config.region()).toBe('eu-west-1');
    expect(client.config.forcePathStyle).toBe(false);
  });

  it('is path-style exactly when an endpoint is given', async () => {
    const client = createS3MediaClient({
      region: 'auto',
      endpoint: 'https://acct.r2.cloudflarestorage.com',
      ...credentials,
    });
    expect(client.config.forcePathStyle).toBe(true);
    expect((await client.config.endpoint?.())?.hostname).toBe('acct.r2.cloudflarestorage.com');
  });
});
