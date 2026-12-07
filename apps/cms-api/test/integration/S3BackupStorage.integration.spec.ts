import { PutObjectCommand, type S3Client } from '@aws-sdk/client-s3';

import type { BackupStorageConfig } from '../../src/config/AppConfig.setup';
import { S3BackupStorage } from '../../src/modules/backups/adapters/S3BackupStorage.adapter';
import {
  BackupStorageError,
  type StoredBackupObject,
} from '../../src/modules/backups/application/Backups.port';
import {
  S3_STAND_IN_ACCESS_KEY_ID as ACCESS_KEY_ID,
  S3_STAND_IN_REGION,
  S3_STAND_IN_SECRET_ACCESS_KEY as SECRET_ACCESS_KEY,
  startS3StandIn,
  type S3StandIn,
} from '../fixtures/S3StandIn.fixture';

const BUCKET = 'abyss-backups-test';
const PREFIX = 'postgres/';
const DAILY_PREFIX = `${PREFIX}daily/`;
const CONTENT_DISPOSITION = 'attachment; filename="abyss-20261027T020000Z.dump.age"';
const DOWNLOAD_TTL_SECONDS = 60;
const SHORT_TTL_SECONDS = 1;
const PAST_SHORT_TTL_MS = 3_000;
const HTTP_FORBIDDEN = 403;

const OLDER_DAILY_OBJECTS = [
  { key: `${DAILY_PREFIX}abyss-20261025T020000Z.dump.age`, body: 'aaaa' },
  { key: `${DAILY_PREFIX}abyss-20261026T020000Z.dump.age`, body: 'bbbbbb' },
];
const NON_MATCHING_OBJECT = { key: `${PREFIX}notes.txt`, body: 'x' };
const DOWNLOADED = {
  key: `${DAILY_PREFIX}abyss-20261027T020000Z.dump.age`,
  body: 'cccccccc',
};
const DAILY_OBJECTS = [...OLDER_DAILY_OBJECTS, DOWNLOADED];

describe('S3BackupStorage against an S3 stand-in', () => {
  let standIn: S3StandIn;
  let storage: S3BackupStorage;
  let config: BackupStorageConfig;

  beforeAll(async () => {
    standIn = await startS3StandIn(BUCKET);
    config = {
      endpoint: standIn.endpoint,
      region: S3_STAND_IN_REGION,
      bucket: BUCKET,
      prefix: PREFIX,
      accessKeyId: ACCESS_KEY_ID,
      secretAccessKey: SECRET_ACCESS_KEY,
    };
    await uploadFixtures(standIn.client, BUCKET);
    storage = new S3BackupStorage(config);
  });

  afterAll(async () => {
    await standIn?.stop();
  });

  it('lists every object under the prefix with its size', async () => {
    const listed = await storage.list(PREFIX);
    const expected: StoredBackupObject[] = [...DAILY_OBJECTS, NON_MATCHING_OBJECT].map(
      ({ key, body }) => ({ key, sizeBytes: body.length }),
    );
    expect(sortByKey(listed)).toEqual(sortByKey(expected));
  });

  it('lists only the objects under a narrower prefix', async () => {
    const listed = await storage.list(DAILY_PREFIX);
    expect(listed.map((object) => object.key).sort()).toEqual(
      DAILY_OBJECTS.map(({ key }) => key).sort(),
    );
  });

  it('finds an existing object and returns null for a missing key', async () => {
    expect(await storage.find(DOWNLOADED.key)).toEqual({
      key: DOWNLOADED.key,
      sizeBytes: DOWNLOADED.body.length,
    });
    expect(await storage.find(`${DAILY_PREFIX}missing.dump.age`)).toBeNull();
  });

  it('throws an error without credentials when the bucket call fails', async () => {
    const wrongSecret = new S3BackupStorage({
      ...config,
      secretAccessKey: 'wrong-secret-access-key-0123456789',
    });
    const failure: unknown = await wrongSecret
      .find(DOWNLOADED.key)
      .catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(BackupStorageError);
    const message = (failure as BackupStorageError).message;
    expect(message).not.toContain('wrong-secret');
    expect(message).not.toContain(ACCESS_KEY_ID);
  });

  it('issues a URL that downloads the exact bytes with the stored Content-Disposition', async () => {
    const url = await storage.createDownloadUrl(DOWNLOADED.key, DOWNLOAD_TTL_SECONDS);
    const response = await fetch(url);
    expect(response.status).toBe(200);
    expect(response.headers.get('content-disposition')).toBe(CONTENT_DISPOSITION);
    expect(Buffer.from(await response.arrayBuffer()).toString()).toBe(DOWNLOADED.body);
  });

  it('refuses the URL after it expired', async () => {
    const url = await storage.createDownloadUrl(DOWNLOADED.key, SHORT_TTL_SECONDS);
    await new Promise((resolve) => setTimeout(resolve, PAST_SHORT_TTL_MS));
    expect((await fetch(url)).status).toBe(HTTP_FORBIDDEN);
  });
});

function sortByKey(objects: StoredBackupObject[]): StoredBackupObject[] {
  return [...objects].sort((a, b) => a.key.localeCompare(b.key));
}

/** Uploads like the nightly job: octet-stream plus a Content-Disposition. */
async function uploadFixtures(writer: S3Client, bucket: string): Promise<void> {
  for (const { key, body } of [...DAILY_OBJECTS, NON_MATCHING_OBJECT]) {
    await writer.send(
      new PutObjectCommand({
        Bucket: bucket,
        Key: key,
        Body: body,
        ContentType: 'application/octet-stream',
        ContentDisposition: CONTENT_DISPOSITION,
      }),
    );
  }
}
