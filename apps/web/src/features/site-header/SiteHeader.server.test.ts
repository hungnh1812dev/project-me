import { headers } from 'next/headers';

import { executeGraphql } from '@/apis/server/graphql/Graphql.server';
import { SITE_HEADER_MOCK } from '@/apis/server/graphql/mocks/SiteHeader.mock';
import { API_ERROR_CODES, API_ERROR_SOURCES, WebApiError } from '@/apis/WebApi.errors';
import { APP_ICON_PATHS } from '@/config/http/Api.endpoints';
import { CLOUDINARY_IMAGE_ORIGIN } from '@/config/security/Security.constants';

import { SITE_HEADER_QUERY, type SiteHeader } from './SiteHeader.graphql';
import { chooseHeaderIconSrc, loadSiteHeader } from './SiteHeader.server';

vi.mock('../../apis/server/graphql/Graphql.server', () => ({
  executeGraphql: vi.fn<typeof executeGraphql>(),
  requireRootField: () => (data: unknown) => data,
}));

const imageOrigins = vi.hoisted(() => ({ current: ['https://res.cloudinary.com'] as string[] }));
vi.mock('@/config/env/Server.env', () => ({ allowedImageOrigins: () => imageOrigins.current }));

vi.mock('next/headers', () => ({ headers: vi.fn<typeof headers>() }));

beforeEach(() => {
  vi.clearAllMocks();
  imageOrigins.current = [CLOUDINARY_IMAGE_ORIGIN];
  vi.mocked(headers).mockImplementation(() => Promise.resolve(new Headers()));
});

describe('loadSiteHeader', () => {
  it('asks its query with its mock key', async () => {
    vi.mocked(executeGraphql).mockResolvedValue(SITE_HEADER_MOCK);
    await loadSiteHeader();
    expect(executeGraphql).toHaveBeenCalledWith(
      SITE_HEADER_QUERY,
      expect.objectContaining({ mock: 'site-header' }),
    );
  });

  it('returns the header', async () => {
    vi.mocked(executeGraphql).mockResolvedValue(SITE_HEADER_MOCK);
    await expect(loadSiteHeader()).resolves.toEqual(SITE_HEADER_MOCK);
  });

  it('returns null when the read failed', async () => {
    vi.mocked(executeGraphql).mockRejectedValue(
      new WebApiError({
        source: API_ERROR_SOURCES.CMS_API_GRAPHQL,
        errorCode: API_ERROR_CODES.GRAPHQL.NO_DATA,
      }),
    );
    await expect(loadSiteHeader()).resolves.toBeNull();
  });

  it('does not hide an unexpected error', async () => {
    vi.mocked(executeGraphql).mockRejectedValue(new TypeError('bug'));
    await expect(loadSiteHeader()).rejects.toThrow(TypeError);
  });

  describe('per request', () => {
    const notFound = () =>
      new WebApiError({
        source: API_ERROR_SOURCES.CMS_API_GRAPHQL,
        errorCode: API_ERROR_CODES.GRAPHQL.NO_DATA,
      });

    it('sends one query for two calls with the same headers object', async () => {
      const requestHeaders = new Headers();
      vi.mocked(headers).mockResolvedValue(requestHeaders);
      vi.mocked(executeGraphql).mockResolvedValue(SITE_HEADER_MOCK);
      await loadSiteHeader();
      await loadSiteHeader();
      expect(executeGraphql).toHaveBeenCalledTimes(1);
    });

    it('reuses null when the first read failed', async () => {
      const requestHeaders = new Headers();
      vi.mocked(headers).mockResolvedValue(requestHeaders);
      vi.mocked(executeGraphql).mockRejectedValue(notFound());
      await expect(loadSiteHeader()).resolves.toBeNull();
      await expect(loadSiteHeader()).resolves.toBeNull();
      expect(executeGraphql).toHaveBeenCalledTimes(1);
    });

    it('sends one query per request for different headers objects', async () => {
      vi.mocked(executeGraphql).mockResolvedValue(SITE_HEADER_MOCK);
      await loadSiteHeader();
      await loadSiteHeader();
      expect(executeGraphql).toHaveBeenCalledTimes(2);
    });
  });
});

describe('chooseHeaderIconSrc', () => {
  const cdn = `${CLOUDINARY_IMAGE_ORIGIN}/demo/image/upload`;
  const withIcon = (appIcon: { url: string | null; thumbnailUrl: string | null } | null) =>
    ({ header: { ...SITE_HEADER_MOCK.header, appIcon, navs: null } }) as unknown as SiteHeader;

  it.each<[string, SiteHeader | null, string]>([
    [
      'the Cloudinary thumbnailUrl',
      withIcon({ url: `${cdn}/full.png`, thumbnailUrl: `${cdn}/thumb.png` }),
      `${cdn}/thumb.png`,
    ],
    [
      'the Cloudinary url when there is no thumbnailUrl',
      withIcon({ url: `${cdn}/full.png`, thumbnailUrl: null }),
      `${cdn}/full.png`,
    ],
    [
      'the url when thumbnailUrl is empty',
      withIcon({ url: `${cdn}/full.png`, thumbnailUrl: '' }),
      `${cdn}/full.png`,
    ],
    [
      'the static icon for a thumbnailUrl on another origin, even with a good url',
      withIcon({ url: `${cdn}/full.png`, thumbnailUrl: 'https://other.example/t.png' }),
      APP_ICON_PATHS.ICON,
    ],
    [
      'the static icon for http:',
      withIcon({ url: null, thumbnailUrl: 'http://res.cloudinary.com/a.png' }),
      APP_ICON_PATHS.ICON,
    ],
    [
      'the static icon for the fake media origin',
      withIcon({ url: 'https://fake-media.invalid/a.png', thumbnailUrl: null }),
      APP_ICON_PATHS.ICON,
    ],
    [
      'the static icon for an unparsable string',
      withIcon({ url: 'not a url', thumbnailUrl: null }),
      APP_ICON_PATHS.ICON,
    ],
    [
      'the static icon for empty strings',
      withIcon({ url: '', thumbnailUrl: '' }),
      APP_ICON_PATHS.ICON,
    ],
    ['the static icon for appIcon null', withIcon(null), APP_ICON_PATHS.ICON],
    ['the static icon for a failed header', null, APP_ICON_PATHS.ICON],
  ])('gives %s', (_name, siteHeader, expected) => {
    expect(chooseHeaderIconSrc(siteHeader)).toBe(expected);
  });
});

describe('chooseHeaderIconSrc with a media origin', () => {
  const mediaOrigin = 'https://media.example.com';
  const withIcon = (thumbnailUrl: string) =>
    ({
      header: { ...SITE_HEADER_MOCK.header, appIcon: { url: null, thumbnailUrl }, navs: null },
    }) as unknown as SiteHeader;

  it('shows the icon on the media origin when it is allowed', () => {
    imageOrigins.current = [CLOUDINARY_IMAGE_ORIGIN, mediaOrigin];
    expect(chooseHeaderIconSrc(withIcon(`${mediaOrigin}/i.png`))).toBe(`${mediaOrigin}/i.png`);
  });

  it('shows the static icon on the media origin when the key is unset', () => {
    expect(chooseHeaderIconSrc(withIcon(`${mediaOrigin}/i.png`))).toBe(APP_ICON_PATHS.ICON);
  });

  it('still refuses http: and another origin when the media origin is allowed', () => {
    imageOrigins.current = [CLOUDINARY_IMAGE_ORIGIN, mediaOrigin];
    expect(chooseHeaderIconSrc(withIcon('http://media.example.com/i.png'))).toBe(
      APP_ICON_PATHS.ICON,
    );
    expect(chooseHeaderIconSrc(withIcon('https://other.example/i.png'))).toBe(APP_ICON_PATHS.ICON);
  });
});
