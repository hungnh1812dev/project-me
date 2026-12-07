import {
  DeleteObjectCommand,
  PutObjectCommand,
  S3Client,
  S3ServiceException,
} from '@aws-sdk/client-s3';

import type { MediaStorage, PutObjectInput, StoredObject } from '../application/Media.port';
import type { MediaKind } from '../domain/Media.constants';

/** `Cache-Control` of every object: objects never change after the put (canonical-values "Media object cache"). */
const S3_OBJECT_CACHE_CONTROL = 'public, max-age=31536000, immutable';

/** Printable ASCII a `filename` fallback may keep; the quote and backslash are replaced too. */
const NON_FALLBACK_CHARACTERS = /[^\x20-\x7e]|["\\]/g;

/** What `encodeURIComponent` leaves unescaped but RFC 8187 `filename*` must escape. */
const RFC8187_UNRESERVED_EXTRAS = /['()*]/g;

const FALLBACK_REPLACEMENT = '_';

const NOT_FOUND_ERROR_NAMES: ReadonlySet<string> = new Set(['NoSuchKey', 'NotFound']);

/** The values the adapter needs from `MEDIA_S3_*` (already validated by the config). */
export interface S3MediaOptions {
  readonly bucket: string;
  readonly region: string;
  /** Set for a non-AWS store (R2): its S3 API origin; makes the client path-style. */
  readonly endpoint: string | undefined;
  readonly accessKeyId: string;
  readonly secretAccessKey: string;
  /** Absolute URL the files are delivered from, without a trailing slash. */
  readonly publicUrl: string;
  /** One or more path segments, no leading or trailing `/`. */
  readonly prefix: string | undefined;
}

/** SDK client; the region and credentials come from the validated config only. */
export function createS3MediaClient(
  options: Pick<S3MediaOptions, 'region' | 'endpoint' | 'accessKeyId' | 'secretAccessKey'>,
): S3Client {
  return new S3Client({
    region: options.region,
    credentials: { accessKeyId: options.accessKeyId, secretAccessKey: options.secretAccessKey },
    ...(options.endpoint === undefined ? {} : { endpoint: options.endpoint, forcePathStyle: true }),
  });
}

/** `<prefix>/<key>` or `<key>`: no extension and no file name in it. */
export function s3ObjectKeyOf(key: string, prefix: string | undefined): string {
  return prefix === undefined || prefix === '' ? key : `${prefix}/${key}`;
}

/** `inline` with the stored name as an ASCII `filename` fallback and a UTF-8 `filename*`. */
export function contentDispositionOf(fileName: string): string {
  const fallback = fileName.replace(NON_FALLBACK_CHARACTERS, FALLBACK_REPLACEMENT);
  const encoded = encodeURIComponent(fileName).replace(
    RFC8187_UNRESERVED_EXTRAS,
    (character) => `%${character.charCodeAt(0).toString(16).toUpperCase()}`,
  );
  return `inline; filename="${fallback}"; filename*=UTF-8''${encoded}`;
}

/** S3 API storage: AWS S3, Cloudflare R2 or another S3 API store (MEDIA_PROVIDER=s3). */
export class S3MediaStorage implements MediaStorage {
  readonly provider = 's3';
  readonly deliveryOrigin: string;

  constructor(
    private readonly client: Pick<S3Client, 'send'>,
    private readonly options: Pick<S3MediaOptions, 'bucket' | 'publicUrl' | 'prefix'>,
  ) {
    this.deliveryOrigin = new URL(options.publicUrl).origin;
  }

  async put(input: PutObjectInput): Promise<StoredObject> {
    const objectKey = s3ObjectKeyOf(input.key, this.options.prefix);
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.options.bucket,
        Key: objectKey,
        Body: input.body,
        ContentLength: input.size,
        ContentType: input.mimeType,
        CacheControl: S3_OBJECT_CACHE_CONTROL,
        ContentDisposition: contentDispositionOf(input.fileName),
      }),
    );
    const url = `${this.options.publicUrl}/${objectKey}`;
    return { url, thumbnailUrl: input.kind === 'image' ? url : null };
  }

  async delete(key: string, _kind: MediaKind): Promise<void> {
    try {
      await this.client.send(
        new DeleteObjectCommand({
          Bucket: this.options.bucket,
          Key: s3ObjectKeyOf(key, this.options.prefix),
        }),
      );
    } catch (error) {
      if (isNotFound(error)) return;
      throw new Error(`S3 delete failed: ${describeFailure(error)}`, { cause: error });
    }
  }
}

function isNotFound(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const status = error instanceof S3ServiceException ? error.$metadata.httpStatusCode : undefined;
  return NOT_FOUND_ERROR_NAMES.has(error.name) || status === 404;
}

/** The error name only: SDK messages may echo request details. */
function describeFailure(error: unknown): string {
  return error instanceof Error ? error.name : 'unknown error';
}
