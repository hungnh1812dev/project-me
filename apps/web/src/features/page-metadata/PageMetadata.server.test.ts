import { beforeEach, describe, expect, it, vi } from 'vitest';

import { allowedImageOrigins, getServerEnv } from '@/config/env/Server.env';
import { loadSiteHeader } from '@/features/site-header/SiteHeader.server';

import {
  descriptionOf,
  pageMetadataOf,
  pageUrlOf,
  siteMetadataOf,
  TITLE_MAX_LENGTH,
  titleOf,
} from './PageMetadata.server';

const connectionMock = vi.hoisted(() => vi.fn<() => Promise<void>>(() => Promise.resolve()));
vi.mock('next/server', () => ({ connection: connectionMock }));
vi.mock('@/config/env/Server.env', () => ({
  getServerEnv: vi.fn<() => ReturnType<typeof getServerEnv>>(),
  allowedImageOrigins: vi.fn<typeof allowedImageOrigins>(),
}));
vi.mock('@/features/site-header/SiteHeader.server', () => ({
  loadSiteHeader: vi.fn<typeof loadSiteHeader>(),
}));

const WEB_ORIGIN = 'https://domain.example';
const CDN_ORIGIN = 'https://res.cloudinary.com';

function runOn(appEnv: 'production' | 'staging') {
  vi.mocked(getServerEnv).mockReturnValue({ appEnv, webOrigin: WEB_ORIGIN } as ReturnType<
    typeof getServerEnv
  >);
}

function siteHeaderIs(header: Record<string, unknown> | null) {
  vi.mocked(loadSiteHeader).mockResolvedValue(
    header === null ? null : ({ header } as unknown as Awaited<ReturnType<typeof loadSiteHeader>>),
  );
}

beforeEach(() => {
  vi.clearAllMocks();
  runOn('production');
  vi.mocked(allowedImageOrigins).mockReturnValue([CDN_ORIGIN]);
  siteHeaderIs({ appName: 'Site' });
});

describe('titleOf and descriptionOf', () => {
  it('joins the parts that have text', () => {
    expect(titleOf('Name', null, '  ', 'Headline')).toBe('Name - Headline');
    expect(titleOf(null, '')).toBeNull();
  });

  it('caps an over-long title at the title limit', () => {
    const title = titleOf('A'.repeat(3000), 'Headline');
    expect(title).not.toBeNull();
    expect(title!.length).toBeLessThanOrEqual(TITLE_MAX_LENGTH);
    expect(title!.endsWith('…')).toBe(true);
  });

  it('removes tags, decodes entities and cuts a long text at a word with an ellipsis', () => {
    expect(descriptionOf('<p>One <b>two</b> &amp; three</p>')).toBe('One two & three');
    expect(descriptionOf('<p></p>')).toBeUndefined();
    const long = descriptionOf(`<p>${'word '.repeat(80)}</p>`);
    expect(long).toBeDefined();
    expect(long!.length).toBeLessThanOrEqual(160);
    expect(long!.endsWith('word…')).toBe(true);
  });
});

describe('pageMetadataOf with nothing stored', () => {
  const input = {
    path: '/about-me/projects',
    title: 'All projects',
    description: '<p>Everything I built.</p>',
  };

  it('sends the title, description, canonical, Open Graph and Twitter tags with absolute addresses', async () => {
    const metadata = await pageMetadataOf({ ...input, imageAlt: 'All projects' });
    const url = `${WEB_ORIGIN}/about-me/projects`;
    const image = `${url}/opengraph-image`;
    expect(connectionMock).toHaveBeenCalled();
    expect(metadata).toMatchObject({
      title: 'All projects',
      description: 'Everything I built.',
      alternates: { canonical: url },
      openGraph: {
        type: 'website',
        url,
        title: 'All projects',
        description: 'Everything I built.',
        images: [{ url: image, width: 1200, height: 630, alt: 'All projects' }],
      },
      twitter: {
        card: 'summary_large_image',
        title: 'All projects',
        description: 'Everything I built.',
        images: [{ url: image, alt: 'All projects' }],
      },
    });
  });

  it('allows indexing in production', async () => {
    expect(await pageMetadataOf(input)).not.toHaveProperty('robots');
  });

  it('keeps the page out of search off production and keeps the sharing tags', async () => {
    runOn('staging');
    expect(await pageMetadataOf(input)).toMatchObject({
      robots: { index: false, follow: false },
      openGraph: { title: 'All projects' },
      twitter: { card: 'summary_large_image' },
    });
  });

  it('uses a given cover address as the picture, made absolute, without the drawn size', async () => {
    const metadata = await pageMetadataOf({ ...input, imageUrl: '/media/cover.png' });
    expect(metadata.openGraph?.images).toEqual([{ url: `${WEB_ORIGIN}/media/cover.png` }]);
  });

  it('keeps an absolute cover address and falls back to the app name for a missing title', async () => {
    const metadata = await pageMetadataOf({
      path: '/about-me',
      title: null,
      description: null,
      imageUrl: 'https://res.cloudinary.com/x/cover.jpg',
    });
    expect(metadata.title).toBe('Site');
    expect(metadata).not.toHaveProperty('description');
    expect(metadata.openGraph?.images).toEqual([{ url: 'https://res.cloudinary.com/x/cover.jpg' }]);
  });

  it('falls back to the last-resort app name when the site header cannot be read', async () => {
    siteHeaderIs(null);
    expect((await pageMetadataOf({ ...input, title: null })).title).toBe('Abyss');
  });

  it('leaves out the picture of a page that has none and no site image', async () => {
    const metadata = await pageMetadataOf({ ...input, hasOwnShareImage: false });
    expect(metadata.openGraph).not.toHaveProperty('images');
    expect(metadata.twitter).not.toHaveProperty('images');
  });
});

describe('pageMetadataOf with a stored value (WEB-16)', () => {
  const input = {
    path: '/about-me',
    title: 'Default title',
    description: '<p>Default description.</p>',
    imageAlt: 'Default alt',
  };

  it('lets each stored key win over its default, key by key', async () => {
    const metadata = await pageMetadataOf({
      ...input,
      stored: { title: ' Stored title ', description: null, canonical: '/hello' },
    });
    expect(metadata).toMatchObject({
      title: 'Stored title',
      description: 'Default description.',
      alternates: { canonical: `${WEB_ORIGIN}/hello` },
      openGraph: { url: `${WEB_ORIGIN}/hello`, title: 'Stored title' },
      twitter: { title: 'Stored title' },
    });
  });

  it('takes Open Graph values from their own stored key, then the merged title and description', async () => {
    const metadata = await pageMetadataOf({
      ...input,
      stored: { description: 'Stored description', openGraph: { title: 'Share title' } },
    });
    expect(metadata).toMatchObject({
      title: 'Default title',
      description: 'Stored description',
      openGraph: { title: 'Share title', description: 'Stored description' },
      twitter: { title: 'Share title', description: 'Stored description' },
    });
  });

  it('puts the site metadata under the page defaults and above the app name', async () => {
    siteHeaderIs({
      appName: 'Site',
      metadata: {
        title: 'Site title',
        description: 'Site description',
        openGraph: { title: 'Site share', description: 'Site share description' },
        image: { url: '/site.png', alt: 'Site alt' },
      },
    });
    const own = await pageMetadataOf(input);
    expect(own).toMatchObject({ title: 'Default title', description: 'Default description.' });
    const bare = await pageMetadataOf({
      path: '/status',
      title: null,
      description: null,
      hasOwnShareImage: false,
    });
    expect(bare).toMatchObject({
      title: 'Site title',
      description: 'Site description',
      openGraph: {
        title: 'Site share',
        description: 'Site share description',
        images: [{ url: `${WEB_ORIGIN}/site.png`, alt: 'Site alt' }],
      },
    });
  });

  it('uses the stored image, with the alt text it came with, over the page picture and the site image', async () => {
    siteHeaderIs({ appName: 'Site', metadata: { image: { url: '/site.png', alt: 'Site alt' } } });
    const metadata = await pageMetadataOf({
      ...input,
      stored: { image: { url: `${CDN_ORIGIN}/mine.jpg`, alt: 'Mine' } },
    });
    expect(metadata.openGraph?.images).toEqual([{ url: `${CDN_ORIGIN}/mine.jpg`, alt: 'Mine' }]);
    expect(metadata.twitter?.images).toEqual([{ url: `${CDN_ORIGIN}/mine.jpg`, alt: 'Mine' }]);
  });

  it('keeps the page picture and replaces only its alt text when only the alt text is stored', async () => {
    const metadata = await pageMetadataOf({ ...input, stored: { image: { alt: 'Mine' } } });
    expect(metadata.openGraph?.images).toEqual([
      { url: `${WEB_ORIGIN}/about-me/opengraph-image`, width: 1200, height: 630, alt: 'Mine' },
    ]);
  });

  it('replaces a cover with the stored image', async () => {
    const metadata = await pageMetadataOf({
      ...input,
      imageUrl: '/cover.png',
      stored: { image: { url: '/mine.png' } },
    });
    expect(metadata.openGraph?.images).toEqual([{ url: `${WEB_ORIGIN}/mine.png` }]);
  });

  it('drops a stored key that breaks a rule and keeps the default', async () => {
    const metadata = await pageMetadataOf({
      ...input,
      stored: {
        title: 'x'.repeat(TITLE_MAX_LENGTH + 1),
        canonical: 'https://evil.example/x',
        image: { url: 'https://evil.example/pic.png' },
      },
    });
    expect(metadata).toMatchObject({
      title: 'Default title',
      alternates: { canonical: `${WEB_ORIGIN}/about-me` },
      openGraph: { images: [{ url: `${WEB_ORIGIN}/about-me/opengraph-image` }] },
    });
  });

  it('hands the text on as a plain value, never built into markup here', async () => {
    const hostile = '</title><script>alert(1)</script>"\'';
    const metadata = await pageMetadataOf({ ...input, stored: { title: hostile } });
    expect(metadata.title).toBe(hostile);
    expect(metadata.openGraph?.title).toBe(hostile);
  });

  describe('robots', () => {
    it('adds noindex with follow on production when noindex is stored', async () => {
      expect(await pageMetadataOf({ ...input, stored: { noindex: true } })).toMatchObject({
        robots: { index: false, follow: true },
      });
    });

    it('adds nothing for noindex false or absent on production', async () => {
      expect(await pageMetadataOf({ ...input, stored: { noindex: false } })).not.toHaveProperty(
        'robots',
      );
    });

    it('never lifts the stack-wide noindex, whatever is stored', async () => {
      runOn('staging');
      for (const stored of [{ noindex: false }, { noindex: true }, {}]) {
        expect(await pageMetadataOf({ ...input, stored })).toMatchObject({
          robots: { index: false, follow: false },
        });
      }
    });
  });
});

describe('siteMetadataOf', () => {
  it('gives the app name as title and nothing else with no site metadata', async () => {
    expect(await siteMetadataOf()).toEqual({ title: 'Site' });
  });

  it('gives the stored site title and description and sets no canonical, robots or Open Graph tag', async () => {
    siteHeaderIs({ appName: 'Site', metadata: { title: 'Site title', description: 'About' } });
    expect(await siteMetadataOf()).toEqual({ title: 'Site title', description: 'About' });
  });

  it('falls back to the last-resort app name', async () => {
    siteHeaderIs(null);
    expect(await siteMetadataOf()).toEqual({ title: 'Abyss' });
  });
});

describe('pageUrlOf', () => {
  it('gives a page address on the origin', () => {
    expect(pageUrlOf('/about-me')).toBe(`${WEB_ORIGIN}/about-me`);
  });
});
