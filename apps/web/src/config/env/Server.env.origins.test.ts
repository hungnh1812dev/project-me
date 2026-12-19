const VALID = {
  APP_ENV: 'staging',
  APP_API_URL: 'http://cms-api:3000/api/v1/',
  WEB_ORIGIN: 'https://example.test/',
  WEB_SESSION_SECRET: 'short-dev-secret',
};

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
