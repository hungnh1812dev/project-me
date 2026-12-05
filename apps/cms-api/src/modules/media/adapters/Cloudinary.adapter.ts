import type { Readable } from 'node:stream';

import { v2 as cloudinary } from 'cloudinary';

import type { CloudinaryConfig } from '../../../config/AppConfig.setup';
import type { MediaStorage, PutObjectInput, StoredObject } from '../application/Media.port';
import type { MediaKind } from '../domain/Media.constants';

/** Longest side of the generated image thumbnail, in pixels. */
const THUMBNAIL_MAX_SIZE_PX = 320;

/** Cloudinary resource types per media kind. */
const CLOUDINARY_RESOURCE_TYPES = {
  image: 'image',
  pdf: 'raw',
  video: 'video',
  audio: 'video',
} as const satisfies Record<MediaKind, string>;

/** Raw resources keep their extension in the public id. */
const CLOUDINARY_RAW_EXTENSION = '.pdf';

type ResourceType = (typeof CLOUDINARY_RESOURCE_TYPES)[MediaKind];

/** What the Cloudinary console shows: the stored file name and, when set, the asset folder. */
export interface CloudinaryNaming {
  readonly displayName: string;
  readonly assetFolder: string | undefined;
}

/** The slice of the Cloudinary SDK the adapter uses; tests stub it. */
export interface CloudinaryClient {
  uploadStream(
    publicId: string,
    resourceType: ResourceType,
    body: Readable,
    naming: CloudinaryNaming,
  ): Promise<{ secureUrl: string }>;
  destroy(publicId: string, resourceType: ResourceType): Promise<void>;
  thumbnailUrl(publicId: string): string;
}

/**
 * Options of every upload: fixed key-only id, never overwrite, no name
 * guessing. The folder is an asset folder (dynamic folder mode), never part
 * of the public id; it is left out when not configured.
 */
export function cloudinaryUploadOptions(
  publicId: string,
  resourceType: ResourceType,
  naming: CloudinaryNaming,
) {
  return {
    public_id: publicId,
    display_name: naming.displayName,
    ...(naming.assetFolder === undefined ? {} : { asset_folder: naming.assetFolder }),
    resource_type: resourceType,
    type: 'upload',
    overwrite: false,
    use_filename: false,
    unique_filename: false,
  } as const;
}

/** SDK-backed client. Credentials come from the validated config only. */
export function createCloudinaryClient(config: CloudinaryConfig): CloudinaryClient {
  cloudinary.config({
    cloud_name: config.cloudName,
    api_key: config.apiKey,
    api_secret: config.apiSecret,
    secure: true,
  });
  return {
    uploadStream: (publicId, resourceType, body, naming) =>
      new Promise((resolve, reject) => {
        const sink = cloudinary.uploader.upload_stream(
          cloudinaryUploadOptions(publicId, resourceType, naming),
          (error, result) => {
            if (error !== undefined || result === undefined) {
              reject(error instanceof Error ? error : new Error('Cloudinary upload failed'));
              return;
            }
            resolve({ secureUrl: result.secure_url });
          },
        );
        body.on('error', reject);
        body.pipe(sink);
      }),
    destroy: async (publicId, resourceType) => {
      await cloudinary.uploader.destroy(publicId, {
        resource_type: resourceType,
        invalidate: true,
      });
    },
    thumbnailUrl: (publicId) =>
      cloudinary.url(publicId, {
        secure: true,
        transformation: [
          {
            width: THUMBNAIL_MAX_SIZE_PX,
            height: THUMBNAIL_MAX_SIZE_PX,
            crop: 'limit',
            fetch_format: 'auto',
            quality: 'auto',
          },
        ],
      }),
  };
}

/** Delivery origin of every Cloudinary URL. */
const CLOUDINARY_DELIVERY_ORIGIN = 'https://res.cloudinary.com';

/** Cloudinary storage (MEDIA_PROVIDER=cloudinary). */
export class CloudinaryMediaStorage implements MediaStorage {
  readonly provider = 'cloudinary';
  readonly deliveryOrigin = CLOUDINARY_DELIVERY_ORIGIN;

  constructor(
    private readonly client: CloudinaryClient,
    private readonly folder: string | undefined,
  ) {}

  async put(input: PutObjectInput): Promise<StoredObject> {
    const publicId = this.publicIdOf(input.key, input.kind);
    const { secureUrl } = await this.client.uploadStream(
      publicId,
      CLOUDINARY_RESOURCE_TYPES[input.kind],
      input.body,
      { displayName: input.fileName, assetFolder: this.folder },
    );
    return {
      url: secureUrl,
      thumbnailUrl: input.kind === 'image' ? this.client.thumbnailUrl(publicId) : null,
    };
  }

  delete(key: string, kind: MediaKind): Promise<void> {
    return this.client.destroy(this.publicIdOf(key, kind), CLOUDINARY_RESOURCE_TYPES[kind]);
  }

  private publicIdOf(key: string, kind: MediaKind): string {
    return kind === 'pdf' ? `${key}${CLOUDINARY_RAW_EXTENSION}` : key;
  }
}
