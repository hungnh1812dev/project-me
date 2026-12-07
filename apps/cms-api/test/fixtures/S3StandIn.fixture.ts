import { CreateBucketCommand, S3Client } from '@aws-sdk/client-s3';
import { GenericContainer, Wait, type StartedTestContainer } from 'testcontainers';

/** S3 stand-in. MinIO no longer publishes images on Docker Hub, so SeaweedFS (Apache-2.0). */
const S3_STAND_IN_IMAGE = 'chrislusf/seaweedfs:4.51';
const S3_STAND_IN_PORT = 8333;
const HTTP_FORBIDDEN = 403;

export const S3_STAND_IN_ACCESS_KEY_ID = 'test-access-key-id';
export const S3_STAND_IN_SECRET_ACCESS_KEY = 'test-secret-access-key-0123456789';
export const S3_STAND_IN_REGION = 'auto';

export interface S3StandIn {
  readonly endpoint: string;
  /** Client with the stand-in credentials, path-style; `stop` destroys it. */
  readonly client: S3Client;
  stop(): Promise<void>;
}

/** Starts the stand-in and creates `bucket` in it. */
export async function startS3StandIn(bucket: string): Promise<S3StandIn> {
  const container: StartedTestContainer = await new GenericContainer(S3_STAND_IN_IMAGE)
    .withEnvironment({
      AWS_ACCESS_KEY_ID: S3_STAND_IN_ACCESS_KEY_ID,
      AWS_SECRET_ACCESS_KEY: S3_STAND_IN_SECRET_ACCESS_KEY,
    })
    .withCommand(['server', '-s3', '-dir=/data'])
    .withExposedPorts(S3_STAND_IN_PORT)
    .withWaitStrategy(
      Wait.forHttp('/', S3_STAND_IN_PORT).forStatusCodeMatching(
        (status) => status === HTTP_FORBIDDEN,
      ),
    )
    .start();
  const endpoint = `http://${container.getHost()}:${container.getMappedPort(S3_STAND_IN_PORT)}`;
  const client = new S3Client({
    endpoint,
    region: S3_STAND_IN_REGION,
    forcePathStyle: true,
    credentials: {
      accessKeyId: S3_STAND_IN_ACCESS_KEY_ID,
      secretAccessKey: S3_STAND_IN_SECRET_ACCESS_KEY,
    },
  });
  await client.send(new CreateBucketCommand({ Bucket: bucket }));
  return {
    endpoint,
    client,
    stop: async () => {
      client.destroy();
      await container.stop();
    },
  };
}
