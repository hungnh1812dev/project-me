import {
  DEFAULT_TRUST_PROXY_HOPS,
  parseServerEnv as parseServerEnvWithBuild,
  SESSION_SECRET_MIN_BYTES,
  SMOKE_STACK_OPT_IN,
} from './Server.env';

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

/** What a production start needs besides the base values: the Turnstile hostname and the API token. */
const PRODUCTION_HOSTNAME = {
  APP_API_TOKEN: 'ak_live_abc',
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

  describe('APP_API_TOKEN', () => {
    const TOKEN = `ak_live_${'Ab3_-'.repeat(8)}`;
    const PRODUCTION = {
      ...VALID,
      ...PRODUCTION_HOSTNAME,
      NODE_ENV: 'production',
      WEB_SESSION_SECRET: 'x'.repeat(40),
    };

    it('is optional outside production and read trimmed when set', () => {
      expect(parseServerEnv(VALID).appApiToken).toBeUndefined();
      expect(parseServerEnv({ ...VALID, APP_API_TOKEN: ` ${TOKEN} ` }).appApiToken).toBe(TOKEN);
    });

    it.each([undefined, ' '])('is required in production when the key is %j', (value) => {
      expect(() => parseServerEnv({ ...PRODUCTION, APP_API_TOKEN: value })).toThrow(
        /APP_API_TOKEN is required in production/,
      );
    });

    it('starts in production with a valid token', () => {
      expect(parseServerEnv({ ...PRODUCTION, APP_API_TOKEN: TOKEN }).appApiToken).toBe(TOKEN);
    });

    it.each(['ak_test_abc', 'ak_live_', 'ak_live_a b', 'ak_live_a+b', 'plain-secret'])(
      'refuses a malformed token without printing it',
      (value) => {
        let message = '';
        try {
          parseServerEnv({ ...VALID, APP_API_TOKEN: value });
        } catch (error) {
          message = (error as Error).message;
        }
        expect(message).toMatch(/APP_API_TOKEN must be an API token/);
        expect(message).not.toContain(value.slice('ak_live_'.length) || 'ak_test_abc');
      },
    );
  });

  describe('APP_ENV', () => {
    it.each([undefined, '', ' '])('fails when the key is %j', (value) => {
      expect(() => parseServerEnv({ ...VALID, APP_ENV: value })).toThrow(/APP_ENV is not set/);
    });

    it.each(['prod', 'Production', 'test'])('fails on the unknown value %s', (value) => {
      expect(() => parseServerEnv({ ...VALID, APP_ENV: value })).toThrow(/APP_ENV must be one of/);
    });

    it.each([undefined, 'production', 'development'])(
      'fails when the build value is %j and the runtime value is staging',
      (build) => {
        expect(() => parseServerEnvWithBuild(VALID, build)).toThrow(
          /APP_ENV at runtime must equal/,
        );
      },
    );

    it.each([
      ['development', true],
      ['staging', true],
      ['production', false],
    ])('%s turns the mock fallback on: %s', (appEnv, isOn) => {
      const env = parseServerEnv({ ...VALID, APP_ENV: appEnv });
      expect(env.appEnv).toBe(appEnv);
      expect(env.isMockFallbackOn).toBe(isOn);
    });

    it('ignores NODE_ENV and the retired ALLOW_MOCK_FALLBACK key', () => {
      const env = {
        ...VALID,
        ...PRODUCTION_HOSTNAME,
        NODE_ENV: 'production',
        WEB_SESSION_SECRET: 'x'.repeat(40),
        ALLOW_MOCK_FALLBACK: SMOKE_STACK_OPT_IN,
      };
      expect(parseServerEnv(env).isMockFallbackOn).toBe(true);
      expect(parseServerEnv({ ...env, APP_ENV: 'production' }).isMockFallbackOn).toBe(false);
    });
  });

  it.each(['WEB_ORIGIN', 'WEB_SESSION_SECRET'])('fails without %s', (key) => {
    expect(() => parseServerEnv({ ...VALID, [key]: ' ' })).toThrow(new RegExp(`${key} is not set`));
  });

  it.each(['/path', 'ftp://example.test', 'https://example.test/app', 'example.test'])(
    'fails on WEB_ORIGIN=%s',
    (value) => {
      expect(() => parseServerEnv({ ...VALID, WEB_ORIGIN: value })).toThrow(/WEB_ORIGIN must be/);
    },
  );

  it('requires a long WEB_SESSION_SECRET only in production', () => {
    expect(() =>
      parseServerEnv({ ...VALID, ...PRODUCTION_HOSTNAME, NODE_ENV: 'production' }),
    ).toThrow(/WEB_SESSION_SECRET must be at least 32 bytes/);
    const secret = 'a'.repeat(SESSION_SECRET_MIN_BYTES);
    expect(
      parseServerEnv({
        ...VALID,
        ...PRODUCTION_HOSTNAME,
        NODE_ENV: 'production',
        WEB_SESSION_SECRET: secret,
      }).sessionSecret,
    ).toBe(secret);
  });

  it('reads the optional proxy keys', () => {
    const env = parseServerEnv({
      ...VALID,
      TRUST_PROXY_HOPS: '0',
      CLIENT_IP_HEADER: ' CF-Connecting-IP ',
    });
    expect(env).toMatchObject({ trustProxyHops: 0, clientIpHeader: 'CF-Connecting-IP' });
  });

  it.each(['-1', '1.5', 'abc'])('fails on TRUST_PROXY_HOPS=%s', (value) => {
    expect(() => parseServerEnv({ ...VALID, TRUST_PROXY_HOPS: value })).toThrow(/TRUST_PROXY_HOPS/);
  });

  describe('BFF rate limit override', () => {
    const PRODUCTION = {
      ...VALID,
      NODE_ENV: 'production',
      WEB_SESSION_SECRET: 'x'.repeat(40),
      APP_API_TOKEN: 'ak_live_abc',
    };
    const WITH_HOSTNAME = { ...PRODUCTION, ...PRODUCTION_HOSTNAME };

    const BUCKET_KEYS = [
      ['auth', 'BFF_AUTH_RATE_LIMIT_IP'],
      ['read', 'BFF_READ_RATE_LIMIT_IP'],
    ] as const;

    describe.each(BUCKET_KEYS)('the %s bucket key %s', (bucket, key) => {
      it.each([undefined, '', ' '])('has no override when the key is %j', (value) => {
        expect(parseServerEnv({ ...VALID, [key]: value }).bffRateLimitOverrides).toEqual({});
      });

      it('reads a valid override outside production without the opt-in', () => {
        expect(parseServerEnv({ ...VALID, [key]: '10000' }).bffRateLimitOverrides).toEqual({
          [bucket]: 10000,
        });
      });

      it.each(['0', '-1', '1.5', 'abc'])('fails on the value %s', (value) => {
        expect(() => parseServerEnv({ ...VALID, [key]: value })).toThrow(new RegExp(key));
      });

      it('refuses the override in production without the opt-in, naming the key', () => {
        expect(() => parseServerEnv({ ...WITH_HOSTNAME, [key]: '100' })).toThrow(new RegExp(key));
      });

      it('allows the override in production with the smoke opt-in', () => {
        const env = parseServerEnv({
          ...WITH_HOSTNAME,
          [key]: '100',
          ALLOW_BFF_RATE_LIMIT_OVERRIDE: SMOKE_STACK_OPT_IN,
        });
        expect(env.bffRateLimitOverrides).toEqual({ [bucket]: 100 });
      });
    });

    it('reads both overrides when both keys are set', () => {
      const env = parseServerEnv({
        ...VALID,
        BFF_AUTH_RATE_LIMIT_IP: '10000',
        BFF_READ_RATE_LIMIT_IP: '20000',
      });
      expect(env.bffRateLimitOverrides).toEqual({ auth: 10000, read: 20000 });
    });

    it('starts in production with neither key', () => {
      expect(parseServerEnv(WITH_HOSTNAME).bffRateLimitOverrides).toEqual({});
    });

    it.each(['true', '1', 'Smoke'])('refuses the opt-in value %s in any environment', (value) => {
      expect(() => parseServerEnv({ ...VALID, ALLOW_BFF_RATE_LIMIT_OVERRIDE: value })).toThrow(
        /ALLOW_BFF_RATE_LIMIT_OVERRIDE/,
      );
      expect(() =>
        parseServerEnv({ ...WITH_HOSTNAME, ALLOW_BFF_RATE_LIMIT_OVERRIDE: value }),
      ).toThrow(/ALLOW_BFF_RATE_LIMIT_OVERRIDE/);
    });
  });

  it('no longer reads the Turnstile secret, hostname or test-secret opt-in (cms-api owns them)', () => {
    const env = parseServerEnv({
      ...VALID,
      TURNSTILE_SECRET_KEY: 'turnstile-secret',
      TURNSTILE_EXPECTED_HOSTNAME: 'example.test',
      ALLOW_TURNSTILE_TEST_SECRET: 'anything',
    });
    expect(env).not.toHaveProperty('turnstileSecretKey');
    expect(env).not.toHaveProperty('turnstileExpectedHostname');
  });
});

describe('allowedImageOrigins', () => {
  const baseEnv = { ...VALID, APP_ENV_BUILD: VALID.APP_ENV };

  async function loadAllowedImageOrigins(mediaOrigin: string | undefined, httpOptIn?: string) {
    vi.resetModules();
    for (const [key, value] of Object.entries({
      ...baseEnv,
      WEB_MEDIA_ORIGIN: mediaOrigin,
      ALLOW_HTTP_MEDIA_ORIGIN: httpOptIn,
    })) {
      vi.stubEnv(key, value);
    }
    const actual = await vi.importActual<typeof import('./Server.env')>('./Server.env');
    return actual.allowedImageOrigins;
  }

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('lists Cloudinary alone when WEB_MEDIA_ORIGIN is unset', async () => {
    expect((await loadAllowedImageOrigins(undefined))()).toEqual(['https://res.cloudinary.com']);
  });

  it('adds the media origin when WEB_MEDIA_ORIGIN is set', async () => {
    expect((await loadAllowedImageOrigins('https://media.example.com'))()).toEqual([
      'https://res.cloudinary.com',
      'https://media.example.com',
    ]);
  });

  it('adds an http media origin accepted by the smoke opt-in', async () => {
    expect((await loadAllowedImageOrigins('http://minio:9000', 'smoke'))()).toEqual([
      'https://res.cloudinary.com',
      'http://minio:9000',
    ]);
  });
});
