import { DEFAULT_TRUST_PROXY_HOPS, parseServerEnv as parseServerEnvWithBuild } from './Server.env';

/** The build value defaults to the runtime one, as in a correct image. */
function parseServerEnv(source: Record<string, string | undefined>, buildAppEnv = source.APP_ENV) {
  return parseServerEnvWithBuild(source, buildAppEnv);
}

const VALID = {
  APP_ENV: 'staging',
  APP_API_URL: 'http://cms-api:3000/api/v1/',
  WEB_ORIGIN: 'https://example.test/',
  WEB_SESSION_SECRET: 'short-dev-secret',
};

describe('parseServerEnv', () => {
  it('reads the values and strips the trailing slash', () => {
    expect(parseServerEnv({ ...VALID, WEB_REVALIDATE_SECONDS: '0' })).toEqual({
      appApiUrl: 'http://cms-api:3000/api/v1',
      appApiOrigin: 'http://cms-api:3000',
      appApiToken: undefined,
      revalidateOverrideSeconds: 0,
      appEnv: 'staging',
      isMockFallbackOn: true,
      webOrigin: 'https://example.test',
      sessionSecret: 'short-dev-secret',
      trustProxyHops: DEFAULT_TRUST_PROXY_HOPS,
      clientIpHeader: undefined,
      bffRateLimitOverrides: {},
      mediaImageOrigin: undefined,
      tagManagerId: undefined,
    });
  });

  describe('WEB_GTM_ID', () => {
    it.each([undefined, '', ' '])('is unset when the key is %j', (value) => {
      expect(parseServerEnv({ ...VALID, WEB_GTM_ID: value }).tagManagerId).toBeUndefined();
    });

    it('accepts a container ID, trimmed', () => {
      expect(parseServerEnv({ ...VALID, WEB_GTM_ID: ' GTM-WQG2FLQK ' }).tagManagerId).toBe(
        'GTM-WQG2FLQK',
      );
    });

    it.each(['gtm-abc123', 'GTM-', 'GTM-AB"C', 'GTM-ABC<1', 'UA-12345-1', 'GTM-ABCD12 GTM-EFGH34'])(
      'stops the start on %s, names the key and not the value',
      (value) => {
        expect(() => parseServerEnv({ ...VALID, WEB_GTM_ID: value })).toThrow(/WEB_GTM_ID/);
        let message = '';
        try {
          parseServerEnv({ ...VALID, WEB_GTM_ID: value });
        } catch (error) {
          message = (error as Error).message;
        }
        expect(message).not.toContain(value);
      },
    );
  });

  describe('WEB_MEDIA_ORIGIN', () => {
    it.each([undefined, '', ' '])('is unset when the key is %j', (value) => {
      expect(
        parseServerEnv({ ...VALID, WEB_MEDIA_ORIGIN: value }).mediaImageOrigin,
      ).toBeUndefined();
    });

    it.each(['https://media.example.com', 'https://bucket.s3.example.com:9000'])(
      'accepts the origin %s',
      (origin) => {
        expect(parseServerEnv({ ...VALID, WEB_MEDIA_ORIGIN: origin }).mediaImageOrigin).toBe(
          origin,
        );
      },
    );

    it.each([
      'https://media.example.com/path',
      'https://media.example.com/',
      'https://*.example.com',
      'https://a.example.com https://b.example.com',
      'https://media.example.com;',
      'https://user@media.example.com',
      'https://media.example.com?x=1',
      'https://media.example.com#x',
      'media.example.com',
    ])('stops the start on %s and names the key', (origin) => {
      expect(() => parseServerEnv({ ...VALID, WEB_MEDIA_ORIGIN: origin })).toThrow(
        /WEB_MEDIA_ORIGIN/,
      );
    });

    describe('http origin and ALLOW_HTTP_MEDIA_ORIGIN', () => {
      const HTTP_ORIGIN = 'http://minio:9000';

      it('accepts an http origin with the smoke opt-in', () => {
        expect(
          parseServerEnv({
            ...VALID,
            WEB_MEDIA_ORIGIN: HTTP_ORIGIN,
            ALLOW_HTTP_MEDIA_ORIGIN: 'smoke',
          }).mediaImageOrigin,
        ).toBe(HTTP_ORIGIN);
      });

      it.each([undefined, '', ' '])(
        'refuses an http origin when the opt-in is %j and names both keys',
        (optIn) => {
          expect(() =>
            parseServerEnv({
              ...VALID,
              WEB_MEDIA_ORIGIN: HTTP_ORIGIN,
              ALLOW_HTTP_MEDIA_ORIGIN: optIn,
            }),
          ).toThrow(/WEB_MEDIA_ORIGIN.*ALLOW_HTTP_MEDIA_ORIGIN/);
        },
      );

      it.each(['true', '1', 'Smoke'])('refuses the opt-in value %j', (optIn) => {
        expect(() =>
          parseServerEnv({
            ...VALID,
            WEB_MEDIA_ORIGIN: 'https://media.example.com',
            ALLOW_HTTP_MEDIA_ORIGIN: optIn,
          }),
        ).toThrow(/ALLOW_HTTP_MEDIA_ORIGIN/);
      });

      it.each(['http://minio:9000/path', 'http://minio:9000/', 'http://user@minio:9000'])(
        'refuses the http origin %s even with the opt-in',
        (origin) => {
          expect(() =>
            parseServerEnv({
              ...VALID,
              WEB_MEDIA_ORIGIN: origin,
              ALLOW_HTTP_MEDIA_ORIGIN: 'smoke',
            }),
          ).toThrow(/WEB_MEDIA_ORIGIN/);
        },
      );

      it('keeps an https origin accepted with the opt-in', () => {
        expect(
          parseServerEnv({
            ...VALID,
            WEB_MEDIA_ORIGIN: 'https://media.example.com',
            ALLOW_HTTP_MEDIA_ORIGIN: 'smoke',
          }).mediaImageOrigin,
        ).toBe('https://media.example.com');
      });
    });
  });

  it.each([
    ['http://cms-api:3000/api/v1/', 'http://cms-api:3000'],
    ['https://api.example.test/api/v1', 'https://api.example.test'],
  ])('gives the origin of APP_API_URL %s as %s', (url, origin) => {
    expect(parseServerEnv({ ...VALID, APP_API_URL: url }).appApiOrigin).toBe(origin);
  });

  it.each([undefined, '', ' '])('has no revalidate override when the key is %j', (value) => {
    expect(
      parseServerEnv({ ...VALID, WEB_REVALIDATE_SECONDS: value }).revalidateOverrideSeconds,
    ).toBeUndefined();
  });

  it('reads the revalidate override', () => {
    expect(
      parseServerEnv({ ...VALID, WEB_REVALIDATE_SECONDS: ' 15 ' }).revalidateOverrideSeconds,
    ).toBe(15);
  });

  it.each([undefined, ' ', '/api/v1'])('fails when APP_API_URL is %j', (value) => {
    expect(() => parseServerEnv({ ...VALID, APP_API_URL: value })).toThrow(/APP_API_URL/);
  });

  it('does not accept API_INTERNAL_URL in place of APP_API_URL', () => {
    expect(() =>
      parseServerEnv({
        ...VALID,
        APP_API_URL: undefined,
        API_INTERNAL_URL: 'http://cms-api:3000/api/v1',
      }),
    ).toThrow(/APP_API_URL is not set/);
  });

  it.each(['-1', '1.5', 'abc'])('fails on WEB_REVALIDATE_SECONDS=%s', (value) => {
    expect(() => parseServerEnv({ ...VALID, WEB_REVALIDATE_SECONDS: value })).toThrow(
      /WEB_REVALIDATE_SECONDS/,
    );
  });
});
