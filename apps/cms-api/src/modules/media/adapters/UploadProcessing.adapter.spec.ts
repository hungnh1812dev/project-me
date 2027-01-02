import { stat } from 'node:fs/promises';
import { Readable } from 'node:stream';

import sharp from 'sharp';

import {
  buildMediaFixtures,
  EXIF_MARKER,
  HTML_DOCUMENT,
  MINIMAL_AUDIO,
  MINIMAL_MP4,
  MINIMAL_PDF,
  OGG_OPUS,
  SVG_DOCUMENT,
  type MediaFixtures,
} from '../../../../test/fixtures/Media.fixture';
import { multipart } from '../../../../test/fixtures/Multipart.fixture';
import { DOMAIN_ERROR_KINDS, DomainError } from '../../../common/errors/Domain.errors';
import type { PreparedUpload, UploadStream } from '../application/Media.port';
import { MEDIA_ERROR_CODES } from '../domain/Media.constants';
import { MEDIA_MAX_BYTES, storedFileNameOf } from '../domain/MediaUpload.rules';
import { UploadProcessingAdapter } from './UploadProcessing.adapter';

type Part = Parameters<typeof multipart>[0][number];

function requestOf(parts: readonly Part[], headers: Record<string, string> = {}): UploadStream {
  const { body, contentType } = multipart(parts);
  const allHeaders: Record<string, string> = {
    'content-type': contentType,
    ...headers,
  };
  const declared = Number(allHeaders['content-length']);
  return {
    headers: allHeaders,
    declaredLength: Number.isFinite(declared) ? declared : null,
    body: Readable.from([body]),
  };
}

const fileOf = (data: Buffer, fileName = 'photo.jpg', field = 'file'): Part => ({
  field,
  fileName,
  data,
  contentType: 'image/jpeg',
});

const STATUS_OF_KIND: Partial<Record<DomainError['kind'], number>> = {
  [DOMAIN_ERROR_KINDS.UNSUPPORTED_MEDIA_TYPE]: 415,
  [DOMAIN_ERROR_KINDS.TOO_LARGE]: 413,
  [DOMAIN_ERROR_KINDS.INVALID_INPUT]: 400,
};

async function statusOf(promise: Promise<unknown>): Promise<{
  status: number | undefined;
  code: unknown;
}> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof DomainError) {
      return { status: STATUS_OF_KIND[error.kind], code: error.errorCode };
    }
    throw error;
  }
  throw new Error('expected the pipeline to refuse the upload');
}

async function bytesOf(prepared: PreparedUpload): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of prepared.open()) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

describe('UploadProcessingAdapter (SPEC D12, §12-13)', () => {
  const pipeline = new UploadProcessingAdapter();
  let fixtures: MediaFixtures;

  beforeAll(async () => {
    fixtures = await buildMediaFixtures();
  });

  async function receiveAndPrepare(parts: readonly Part[]) {
    const received = await pipeline.receive(requestOf(parts));
    try {
      return { received, prepared: await pipeline.prepare(received) };
    } finally {
      await received.dispose();
    }
  }

  it('strips EXIF and GPS from a JPEG and hashes the stored bytes', async () => {
    expect(fixtures.exifJpeg.includes(Buffer.from(EXIF_MARKER))).toBe(true);
    const received = await pipeline.receive(
      requestOf([fileOf(fixtures.exifJpeg), { field: 'alt', value: ' A red box ' }]),
    );
    try {
      expect(received.alt).toBe('A red box');
      expect(received.fileName).toBe('photo.jpg');
      const prepared = await pipeline.prepare(received);
      const stored = await bytesOf(prepared);
      expect(stored.includes(Buffer.from(EXIF_MARKER))).toBe(false);
      const meta = await sharp(stored).metadata();
      expect(meta.exif).toBeUndefined();
      expect(prepared).toMatchObject({
        mimeType: 'image/jpeg',
        kind: 'image',
        width: 8,
        height: 4,
        size: stored.length,
      });
      expect(prepared.sha256).toMatch(/^[0-9a-f]{64}$/);
      expect(prepared.fileName).toBe(`photo_${prepared.sha256.slice(0, 8)}.jpg`);
    } finally {
      await received.dispose();
    }
  });

  it('drops the HTML appended to a polyglot JPEG', async () => {
    const { prepared } = await receiveAndPrepare([fileOf(fixtures.polyglotJpeg)]);
    const stored = await bytesOf(prepared);
    expect(stored.includes(Buffer.from('<script>'))).toBe(false);
  });

  it.each([
    ['png', 'image/png'],
    ['webp', 'image/webp'],
    ['gif', 'image/gif'],
    ['avif', 'image/avif'],
  ] as const)('re-encodes %s and keeps its type', async (name, mime) => {
    const { prepared } = await receiveAndPrepare([fileOf(fixtures[name], `x.${name}`)]);
    expect(prepared.mimeType).toBe(mime);
    expect(prepared.width).toBe(6);
  });

  it('detects the type from the bytes, not the name or declared type', async () => {
    const { prepared } = await receiveAndPrepare([fileOf(fixtures.png, 'looks-like.pdf')]);
    expect(prepared.mimeType).toBe('image/png');
    expect(prepared.fileName).toBe(`looks-like_${prepared.sha256.slice(0, 8)}.png`);
  });

  it('stores pdf and mp4 as received, with their own hash', async () => {
    const pdf = await receiveAndPrepare([fileOf(MINIMAL_PDF, 'cv.pdf')]);
    expect(pdf.prepared).toMatchObject({
      mimeType: 'application/pdf',
      kind: 'pdf',
      size: MINIMAL_PDF.length,
      width: null,
    });
    const mp4 = await receiveAndPrepare([fileOf(MINIMAL_MP4, 'clip.mp4')]);
    expect(mp4.prepared).toMatchObject({
      mimeType: 'video/mp4',
      kind: 'video',
    });
  });

  it.each([
    ['audio/mpeg', 'mp3'],
    ['audio/x-m4a', 'm4a'],
    ['audio/mp4', 'm4a'],
    ['audio/wav', 'wav'],
    ['audio/ogg', 'ogg'],
  ] as const)('stores %s as received, kind audio, canonical extension .%s', async (mime, ext) => {
    const bytes = MINIMAL_AUDIO[mime];
    const { prepared } = await receiveAndPrepare([fileOf(bytes, 'song.bin')]);
    expect(prepared).toMatchObject({ mimeType: mime, kind: 'audio', size: bytes.length });
    expect(prepared.fileName).toBe(storedFileNameOf('song.bin', prepared.sha256, mime));
    expect(prepared.fileName).toBe(`song_${prepared.sha256.slice(0, 8)}.${ext}`);
  });

  it('serves the stored bytes of a pdf from the temp file during the call', async () => {
    const received = await pipeline.receive(requestOf([fileOf(MINIMAL_PDF, 'cv.pdf')]));
    try {
      const prepared = await pipeline.prepare(received);
      expect((await bytesOf(prepared)).equals(MINIMAL_PDF)).toBe(true);
    } finally {
      await received.dispose();
    }
    await expect(stat(received.path)).rejects.toThrow(/ENOENT/);
  });

  it.each([
    ['html renamed to .jpg', HTML_DOCUMENT, 'a.jpg'],
    ['svg', SVG_DOCUMENT, 'a.svg'],
    ['ogg opus (not allowlisted)', OGG_OPUS, 'a.ogg'],
    ['svg renamed to .png', SVG_DOCUMENT, 'a.png'],
    ['plain text', Buffer.from('hello'), 'a.txt'],
    ['an empty file', Buffer.alloc(0), 'a.jpg'],
  ])('refuses %s with 415', async (_name, data, fileName) => {
    expect(await statusOf(pipeline.receive(requestOf([fileOf(data, fileName)])))).toEqual({
      status: 415,
      code: MEDIA_ERROR_CODES.UNSUPPORTED_TYPE,
    });
  });

  it('refuses a JPEG that does not decode with 415', async () => {
    const received = await pipeline.receive(requestOf([fileOf(fixtures.brokenJpeg)]));
    try {
      expect(await statusOf(pipeline.prepare(received))).toEqual({
        status: 415,
        code: MEDIA_ERROR_CODES.UNSUPPORTED_TYPE,
      });
    } finally {
      await received.dispose();
    }
  });

  it('refuses a file over the limit of its type with 413 while streaming', async () => {
    const oversizedPdf = Buffer.concat([MINIMAL_PDF, Buffer.alloc(MEDIA_MAX_BYTES.pdf, 0x20)]);
    expect(await statusOf(pipeline.receive(requestOf([fileOf(oversizedPdf, 'big.pdf')])))).toEqual({
      status: 413,
      code: MEDIA_ERROR_CODES.FILE_TOO_LARGE,
    });
  });

  it('refuses an audio file over 50 MB with 413 while streaming', async () => {
    const oversized = Buffer.concat([
      MINIMAL_AUDIO['audio/mpeg'],
      Buffer.alloc(MEDIA_MAX_BYTES.audio, 0x00),
    ]);
    expect(await statusOf(pipeline.receive(requestOf([fileOf(oversized, 'big.mp3')])))).toEqual({
      status: 413,
      code: MEDIA_ERROR_CODES.FILE_TOO_LARGE,
    });
  });

  it('refuses a request whose declared length is far over the cap with 413', async () => {
    const upload = requestOf([fileOf(fixtures.png)], {
      'content-length': String(10 ** 10),
    });
    expect((await statusOf(pipeline.receive(upload))).status).toBe(413);
  });

  it.each([
    ['no file', [{ field: 'alt', value: 'x' }]],
    ['a file in the wrong field', [fileOf(MINIMAL_PDF, 'a.pdf', 'upload')]],
    ['two files', [fileOf(MINIMAL_PDF, 'a.pdf'), fileOf(MINIMAL_PDF, 'b.pdf')]],
    ['an unknown field', [{ field: 'folder', value: 'x' }, fileOf(MINIMAL_PDF, 'a.pdf')]],
    [
      'an alt text over the limit',
      [{ field: 'alt', value: 'x'.repeat(501) }, fileOf(MINIMAL_PDF, 'a.pdf')],
    ],
    ['U+0000 in the alt text', [{ field: 'alt', value: 'a\u0000b' }, fileOf(MINIMAL_PDF, 'a.pdf')]],
  ] as const)('refuses %s with 400', async (_name, parts) => {
    expect(await statusOf(pipeline.receive(requestOf(parts)))).toEqual({
      status: 400,
      code: MEDIA_ERROR_CODES.INVALID_UPLOAD,
    });
  });

  it.each([
    ['two files', [fileOf(MINIMAL_PDF, 'a.pdf'), fileOf(MINIMAL_PDF, 'b.pdf')]],
    ['a file in the wrong field', [fileOf(MINIMAL_PDF, 'a.pdf', 'upload')]],
  ])('leaves no stream error unhandled after refusing %s', async (_name, parts) => {
    // A refused file stream ends with an error; without a listener that error stops the process (jest hides it).
    const destroy = jest.spyOn(Readable.prototype, 'destroy');
    expect((await statusOf(pipeline.receive(requestOf(parts)))).status).toBe(400);
    const listeners = destroy.mock.calls.flatMap(([error], call) =>
      error === undefined ? [] : [(destroy.mock.contexts[call] as Readable).listenerCount('error')],
    );
    destroy.mockRestore();
    expect(listeners.length).toBeGreaterThan(0);
    expect(listeners).not.toContain(0);
  });

  it.each([
    ['cut inside the file', (body: Buffer) => body.subarray(0, body.length - 60)],
    ['cut after the first boundary', (body: Buffer) => body.subarray(0, 20)],
    ['without any part', () => Buffer.from('garbage')],
    [
      'with a NUL in a part header',
      (body: Buffer) =>
        Buffer.from(body.toString('latin1').replace('a.pdf', 'a\u0000.pdf'), 'latin1'),
    ],
  ])('refuses a multipart body %s with 400', async (_name, damage) => {
    const { body, contentType } = multipart([fileOf(MINIMAL_PDF, 'a.pdf')]);
    const upload: UploadStream = {
      headers: { 'content-type': contentType },
      declaredLength: null,
      body: Readable.from([damage(body)]),
    };
    expect(await statusOf(pipeline.receive(upload))).toEqual({
      status: 400,
      code: MEDIA_ERROR_CODES.INVALID_UPLOAD,
    });
  });

  it('refuses a body that is not multipart with 415', async () => {
    const upload: UploadStream = {
      headers: { 'content-type': 'application/json' },
      declaredLength: null,
      body: Readable.from([Buffer.from('{}')]),
    };
    expect((await statusOf(pipeline.receive(upload))).status).toBe(415);
  });
});
