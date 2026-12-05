import { randomUUID } from 'node:crypto';

import sharp from 'sharp';

import type { PrismaClient } from '../../src/infrastructure/database/PrismaClient.adapter';
import { sha256Hex, type AllowedMime } from '../../src/modules/media/domain/MediaUpload.rules';

/** Marker written into EXIF so tests can prove it is gone after re-encoding. */
export const EXIF_MARKER = 'abyss-secret-camera-owner';
const GPS_LATITUDE = '51/1 30/1 0/1';

async function exifJpeg(): Promise<Buffer> {
  return sharp({
    create: {
      width: 8,
      height: 4,
      channels: 3,
      background: { r: 200, g: 20, b: 20 },
    },
  })
    .withExif({
      IFD0: { Copyright: EXIF_MARKER, Artist: EXIF_MARKER },
      IFD3: { GPSLatitudeRef: 'N', GPSLatitude: GPS_LATITUDE },
    })
    .jpeg()
    .toBuffer();
}

function plain(format: 'png' | 'webp' | 'gif' | 'avif'): Promise<Buffer> {
  const image = sharp({
    create: {
      width: 6,
      height: 3,
      channels: 3,
      background: { r: 10, g: 120, b: 200 },
    },
  });
  return image.toFormat(format).toBuffer();
}

export const MINIMAL_PDF = Buffer.from(
  '%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF\n',
);

/** Smallest buffer `file-type` reads as video/mp4 (an `ftyp` box). */
export const MINIMAL_MP4 = Buffer.concat([
  Buffer.from([0x00, 0x00, 0x00, 0x18]),
  Buffer.from('ftypmp42'),
  Buffer.from([0x00, 0x00, 0x00, 0x00]),
  Buffer.from('mp42isom'),
]);

function mp4Box(brand: string): Buffer {
  return Buffer.concat([
    Buffer.from([0x00, 0x00, 0x00, 0x18]),
    Buffer.from(`ftyp${brand}`),
    Buffer.from([0x00, 0x00, 0x00, 0x00]),
    Buffer.from(`${brand}isom`),
  ]);
}

function oggPage(codecMarker: string): Buffer {
  return Buffer.concat([
    Buffer.from('OggS'),
    Buffer.from([0x00, 0x02]),
    Buffer.alloc(22),
    Buffer.from(codecMarker, 'latin1'),
    Buffer.alloc(64),
  ]);
}

/** Smallest buffers `file-type` reads as each allowed audio type (an MP3 frame header, an `M4A `/`M4B ` ftyp box, a RIFF WAVE header, an Ogg Vorbis page). */
export const MINIMAL_AUDIO = {
  'audio/mpeg': Buffer.concat([Buffer.from([0xff, 0xfb, 0x90, 0x64]), Buffer.alloc(64)]),
  'audio/x-m4a': mp4Box('M4A '),
  'audio/mp4': mp4Box('M4B '),
  'audio/wav': Buffer.concat([
    Buffer.from('RIFF'),
    Buffer.from([0x24, 0x00, 0x00, 0x00]),
    Buffer.from('WAVEfmt '),
    Buffer.alloc(64),
  ]),
  'audio/ogg': oggPage('\x01vorbis'),
} as const satisfies Partial<Record<AllowedMime, Buffer>>;

/** Detected by `file-type` as `audio/ogg; codecs=opus`, which is not allowed. */
export const OGG_OPUS = oggPage('OpusHead');

export const HTML_DOCUMENT = Buffer.from(
  '<!doctype html><html><body><script>alert(1)</script></body></html>',
);
export const SVG_DOCUMENT = Buffer.from(
  '<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)"><rect width="1" height="1"/></svg>',
);

export interface MediaFixtures {
  readonly exifJpeg: Buffer;
  /** A valid JPEG with an HTML document appended. */
  readonly polyglotJpeg: Buffer;
  readonly png: Buffer;
  readonly webp: Buffer;
  readonly gif: Buffer;
  readonly avif: Buffer;
  /** A JPEG header followed by bytes that do not decode. */
  readonly brokenJpeg: Buffer;
}

export async function buildMediaFixtures(): Promise<MediaFixtures> {
  const exif = await exifJpeg();
  return {
    exifJpeg: exif,
    polyglotJpeg: Buffer.concat([exif, HTML_DOCUMENT]),
    png: await plain('png'),
    webp: await plain('webp'),
    gif: await plain('gif'),
    avif: await plain('avif'),
    brokenJpeg: Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(64, 0x41)]),
  };
}

/** Inserts a readable media row without an upload and returns its document id. */
export async function seedMediaFile(prisma: PrismaClient): Promise<string> {
  const row = await prisma.fileLibrary.create({
    data: {
      fileName: 'seeded.png',
      mimeType: 'image/png',
      size: 1,
      storageKey: randomUUID(),
      sha256: 'a'.repeat(64),
      url: 'https://fake-media.invalid/seeded.png',
      provider: 'local',
    },
  });
  return row.documentId;
}

/** A `file_library` row as stored before names became `<stem>_<hash8>.<ext>`. */
export interface LegacyMediaRow {
  readonly label: string;
  readonly fileName: string;
  readonly mimeType: AllowedMime;
  readonly isTombstone?: boolean;
}

/** Old-name rows for the rename migration; `storedFileNameOf` is the oracle for each. */
export function legacyMediaRows(): readonly LegacyMediaRow[] {
  const sha8 = (label: string) => sha256Hex(Buffer.from(label)).slice(0, 8);
  return [
    { label: 'plain', fileName: 'photo.jpg', mimeType: 'image/jpeg' },
    { label: 'no extension', fileName: 'scan', mimeType: 'application/pdf' },
    { label: 'upper-case extension', fileName: 'Photo.JPG', mimeType: 'image/jpeg' },
    { label: 'alternate extension', fileName: 'holiday.jpeg', mimeType: 'image/jpeg' },
    { label: 'mismatched extension', fileName: 'fake.png', mimeType: 'image/jpeg' },
    { label: 'dots in the stem', fileName: 'report.v2.final.pdf', mimeType: 'application/pdf' },
    { label: 'trailing dot', fileName: 'clip.', mimeType: 'video/mp4' },
    { label: 'leading dot only', fileName: '.hidden', mimeType: 'image/png' },
    { label: '255-character name', fileName: `${'a'.repeat(251)}.png`, mimeType: 'image/png' },
    {
      label: 'multi-byte 255-character name',
      fileName: `${'é'.repeat(251)}.webp`,
      mimeType: 'image/webp',
    },
    { label: 'tombstone', fileName: 'old.gif', mimeType: 'image/gif', isTombstone: true },
    {
      label: 'already in the new format',
      fileName: `done_${sha8('already in the new format')}.avif`,
      mimeType: 'image/avif',
    },
  ];
}
