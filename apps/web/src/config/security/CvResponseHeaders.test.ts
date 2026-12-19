import { CV_RESPONSE_HEADERS, CV_ROBOTS_HEADER } from './SecurityHeaders.constants';

type HeaderEntry = { source: string; headers: { key: string; value: string }[] };

/** Next's `/:path*` is any number of further segments; the only pattern the sources here use. */
const matches = (source: string, pathname: string) =>
  new RegExp(`^${source.replace('/:path*', '(?:/.*)?')}$`).test(pathname);

async function headersOf(pathname: string) {
  vi.stubEnv('APP_ENV', 'development');
  const { default: nextConfig } = await import('../../../next.config');
  const entries = (await nextConfig.headers?.()) as HeaderEntry[];
  return entries
    .filter(({ source }) => matches(source, pathname))
    .flatMap(({ headers }) => headers);
}

describe('CV response headers (PS-5)', () => {
  it.each([
    '/cv',
    '/cv/3f6c1a52-9d4e-4b7a-8c21-5e0a7d9b1f34',
    '/cv/b',
    '/cv/b/3f6c1a52-9d4e-4b7a-8c21-5e0a7d9b1f34',
  ])('sends no-index and private no-store on %s through the one /cv entry', async (pathname) => {
    const headers = await headersOf(pathname);
    for (const header of CV_RESPONSE_HEADERS) expect(headers).toContainEqual(header);
  });

  it('keeps the CV headers off the public pages', async () => {
    expect(await headersOf('/')).not.toContainEqual(CV_RESPONSE_HEADERS[0]);
  });

  it.each([
    '/api/v1/cv/3f6c1a52-9d4e-4b7a-8c21-5e0a7d9b1f34',
    '/api/v1/cv/b/3f6c1a52-9d4e-4b7a-8c21-5e0a7d9b1f34',
  ])('sends no-index on the BFF answer %s', async (pathname) => {
    expect(await headersOf(pathname)).toContainEqual(CV_ROBOTS_HEADER);
  });

  it.each(['/api/v1/health', '/api/v1/session'])('keeps no-index off %s', async (pathname) => {
    expect(await headersOf(pathname)).not.toContainEqual(CV_ROBOTS_HEADER);
  });
});
