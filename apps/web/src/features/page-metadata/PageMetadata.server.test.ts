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
      twitter: { card: 'summary_large_image' },
    });
    expect(metadata.twitter).toEqual({
      card: 'summary_large_image',
      images: [{ url: image, width: 1200, height: 630, alt: 'All projects' }],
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
    expect(metadata.openGraph?.images).toEqual([]);
    expect(metadata.twitter?.images).toEqual([]);
  });
});

describe('pageMetadataOf with a stored value (WEB-16)', () => {
  const input = {
    path: '/about-me',
    title: 'Default title',
    description: '<p>Default description.</p>',
    imageAlt: 'Default alt',
  };
  const drawnImage = {
    url: `${WEB_ORIGIN}/about-me/opengraph-image`,
    width: 1200,
    height: 630,
    alt: 'Default alt',
  };

  it('lets each stored key win over its default, key by key', async () => {
    const metadata = await pageMetadataOf({
      ...input,
      stored: { title: ' Stored title ', description: null, alternates: { canonical: '/hello' } },
    });
    expect(metadata).toMatchObject({
      title: 'Stored title',
      description: 'Default description.',
      alternates: { canonical: `${WEB_ORIGIN}/hello` },
      openGraph: { url: `${WEB_ORIGIN}/hello`, title: 'Stored title', images: [drawnImage] },
      twitter: { card: 'summary_large_image' },
    });
  });

  it('passes the stored keywords on', async () => {
    const metadata = await pageMetadataOf({ ...input, stored: { keywords: ['a', 'b'] } });
    expect(metadata.keywords).toEqual(['a', 'b']);
  });

  it('replaces a stored object whole: an openGraph without images drops the share picture', async () => {
    const metadata = await pageMetadataOf({
      ...input,
      stored: { openGraph: { title: 'Share title' } },
    });
    expect(metadata.openGraph).toMatchObject({
      title: 'Share title',
      description: 'Default description.',
    });
    expect(metadata.openGraph?.images).toEqual([]);
    expect(metadata.twitter?.images).toEqual([]);
  });

  it('fills the share texts of a stored openGraph from the merged title and description', async () => {
    const metadata = await pageMetadataOf({
      ...input,
      stored: {
        description: 'Stored description',
        openGraph: { images: [`${CDN_ORIGIN}/mine.jpg`] },
      },
    });
    expect(metadata.openGraph).toMatchObject({
      title: 'Default title',
      description: 'Stored description',
      images: [{ url: `${CDN_ORIGIN}/mine.jpg` }],
    });
  });

  it('makes stored image addresses absolute and keeps their alt text', async () => {
    const metadata = await pageMetadataOf({
      ...input,
      stored: {
        openGraph: { images: [{ url: '/mine.png', alt: 'Mine' }] },
        twitter: { images: [`${CDN_ORIGIN}/t.jpg`] },
      },
    });
    expect(metadata.openGraph?.images).toEqual([{ url: `${WEB_ORIGIN}/mine.png`, alt: 'Mine' }]);
    expect(metadata.twitter?.images).toEqual([{ url: `${CDN_ORIGIN}/t.jpg` }]);
  });

  it('gives a stored twitter without a card the default card, and keeps its own card', async () => {
    const plain = await pageMetadataOf({ ...input, stored: { twitter: { title: 'Tweet' } } });
    expect(plain.twitter).toEqual({
      card: 'summary_large_image',
      title: 'Tweet',
      images: [drawnImage],
    });
    const summary = await pageMetadataOf({ ...input, stored: { twitter: { card: 'summary' } } });
    expect(summary.twitter).toEqual({ card: 'summary', images: [drawnImage] });
  });

  it('uses the cover of the defaults as the share picture, made absolute, without the drawn size', async () => {
    const metadata = await pageMetadataOf({ ...input, imageUrl: '/cover.png' });
    expect(metadata.openGraph?.images).toEqual([
      { url: `${WEB_ORIGIN}/cover.png`, alt: 'Default alt' },
    ]);
  });

  describe('the site values and the layers', () => {
    const site = {
      title: 'Site title',
      description: 'Site description',
      keywords: ['site'],
      openGraph: { title: 'Site share', images: ['/site.png'] },
      twitter: { card: 'summary', title: 'Site tweet' },
      alternates: { canonical: '/site-canonical' },
    };

    it('puts the site values under the page defaults and above the app name', async () => {
      siteHeaderIs({ appName: 'Site', metadata: site });
      const own = await pageMetadataOf(input);
      expect(own).toMatchObject({
        title: 'Default title',
        description: 'Default description.',
        keywords: ['site'],
      });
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
          description: 'Site description',
          images: [{ url: `${WEB_ORIGIN}/site.png` }],
        },
      });
    });

    it('takes the share images only from the layer that won openGraph', async () => {
      siteHeaderIs({ appName: 'Site', metadata: site });
      const defaultsWon = await pageMetadataOf(input);
      expect(defaultsWon.openGraph).toMatchObject({ title: 'Default title', images: [drawnImage] });
    });

    it('never takes the site canonical, the page path stays the canonical', async () => {
      siteHeaderIs({ appName: 'Site', metadata: site });
      const metadata = await pageMetadataOf(input);
      expect(metadata.alternates).toEqual({ canonical: `${WEB_ORIGIN}/about-me` });
      expect(metadata.openGraph).toMatchObject({ url: `${WEB_ORIGIN}/about-me`, type: 'website' });
    });

    it('lets the default card replace the site twitter, as a code default replaces a site key', async () => {
      siteHeaderIs({ appName: 'Site', metadata: site });
      expect((await pageMetadataOf(input)).twitter).toEqual({
        card: 'summary_large_image',
        images: [drawnImage],
      });
    });

    it('keeps the stored value over the site and the defaults', async () => {
      siteHeaderIs({ appName: 'Site', metadata: site });
      const metadata = await pageMetadataOf({
        ...input,
        stored: { title: 'Mine', keywords: 'mine' },
      });
      expect(metadata).toMatchObject({ title: 'Mine', keywords: 'mine' });
    });
  });

  it('drops a stored key that breaks a rule and keeps the default', async () => {
    const metadata = await pageMetadataOf({
      ...input,
      stored: {
        title: 'x'.repeat(TITLE_MAX_LENGTH + 1),
        alternates: { canonical: 'https://evil.example/x' },
        openGraph: { images: ['https://evil.example/pic.png'] },
      },
    });
    expect(metadata).toMatchObject({
      title: 'Default title',
      alternates: { canonical: `${WEB_ORIGIN}/about-me` },
      openGraph: { images: [drawnImage] },
    });
  });

  it('ignores the keys of the shape stored before the migration', async () => {
    const metadata = await pageMetadataOf({
      ...input,
      stored: { image: { url: '/old.png' }, canonical: '/old', noindex: true },
    });
    expect(metadata).toMatchObject({
      alternates: { canonical: `${WEB_ORIGIN}/about-me` },
      openGraph: { images: [drawnImage] },
    });
    expect(metadata).not.toHaveProperty('robots');
  });

  it('caps a title and an alt text built from the defaults', async () => {
    const metadata = await pageMetadataOf({
      ...input,
      title: 'T'.repeat(300),
      imageAlt: 'A'.repeat(300),
    });
    expect(metadata.title).toBe(`${'T'.repeat(TITLE_MAX_LENGTH - 1)}…`);
    expect(metadata.openGraph?.images).toEqual([
      expect.objectContaining({ alt: `${'A'.repeat(159)}…` }),
    ]);
  });

  it('hands the text on as a plain value, never built into markup here', async () => {
    for (const hostile of [
      '</title><script>alert(1)</script>"\'',
      '"><img src=x onerror=alert(1)>',
    ]) {
      const metadata = await pageMetadataOf({ ...input, stored: { title: hostile } });
      expect(metadata.title).toBe(hostile);
      expect(metadata.openGraph?.title).toBe(hostile);
    }
  });

  describe('robots', () => {
    it('adds noindex with follow on production when hideSearchEngine is true', async () => {
      expect(await pageMetadataOf({ ...input, hideSearchEngine: true })).toMatchObject({
        robots: { index: false, follow: true },
      });
    });

    it('adds nothing for false, null, absent or a stored robots key on production', async () => {
      for (const hideSearchEngine of [false, null, undefined, 'true']) {
        expect(await pageMetadataOf({ ...input, hideSearchEngine })).not.toHaveProperty('robots');
      }
      expect(
        await pageMetadataOf({ ...input, stored: { robots: 'noindex', noindex: true } }),
      ).not.toHaveProperty('robots');
    });

    it('never lifts the stack-wide noindex, whatever is stored', async () => {
      runOn('staging');
      for (const hideSearchEngine of [false, true, null, undefined]) {
        expect(
          await pageMetadataOf({ ...input, hideSearchEngine, stored: { robots: 'index' } }),
        ).toMatchObject({ robots: { index: false, follow: false } });
      }
    });
  });
});

describe('siteMetadataOf', () => {
  it('gives the app name as title and nothing else with no site metadata', async () => {
    expect(await siteMetadataOf()).toEqual({ title: 'Site' });
  });

  it('gives the stored site title and description and sets no canonical, robots or Open Graph tag', async () => {
    siteHeaderIs({
      appName: 'Site',
      metadata: { title: 'Site title', description: 'About', alternates: { canonical: '/x' } },
    });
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
