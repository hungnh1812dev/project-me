import { beforeEach, describe, expect, it, vi } from 'vitest';

import { getServerEnv } from '@/config/env/Server.env';
import { loadSiteHeader } from '@/features/site-header/SiteHeader.server';

import {
  breadcrumbOf,
  descriptionOf,
  pageMetadataOf,
  pageUrlOf,
  TITLE_MAX_LENGTH,
  titleOf,
} from './PageMetadata.server';

const connectionMock = vi.hoisted(() => vi.fn<() => Promise<void>>(() => Promise.resolve()));
vi.mock('next/server', () => ({ connection: connectionMock }));
vi.mock('@/config/env/Server.env', () => ({
  getServerEnv: vi.fn<() => ReturnType<typeof getServerEnv>>(),
}));
vi.mock('@/features/site-header/SiteHeader.server', () => ({
  loadSiteHeader: vi.fn<typeof loadSiteHeader>(),
}));

const WEB_ORIGIN = 'https://domain.example';

function runOn(appEnv: 'production' | 'staging') {
  vi.mocked(getServerEnv).mockReturnValue({ appEnv, webOrigin: WEB_ORIGIN } as ReturnType<
    typeof getServerEnv
  >);
}

beforeEach(() => {
  vi.clearAllMocks();
  runOn('production');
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

describe('pageMetadataOf', () => {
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
        images: [{ url: image, width: 1200, height: 630, alt: 'All projects' }],
      },
      twitter: {
        card: 'summary_large_image',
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
    expect(metadata.openGraph).toMatchObject({
      images: [{ url: `${WEB_ORIGIN}/media/cover.png` }],
    });
    expect(metadata.openGraph?.images).toEqual([{ url: `${WEB_ORIGIN}/media/cover.png` }]);
  });

  it('keeps an absolute cover address and leaves out an empty title or description', async () => {
    const metadata = await pageMetadataOf({
      path: '/about-me',
      title: null,
      description: null,
      imageUrl: 'https://res.cloudinary.com/x/cover.jpg',
    });
    expect(metadata).not.toHaveProperty('title');
    expect(metadata).not.toHaveProperty('description');
    expect(metadata.openGraph?.images).toEqual([{ url: 'https://res.cloudinary.com/x/cover.jpg' }]);
  });
});

describe('breadcrumbOf and pageUrlOf', () => {
  it('lists the site name at /about-me, then each named step, as absolute addresses', async () => {
    vi.mocked(loadSiteHeader).mockResolvedValue({
      header: { appName: 'Site' },
    } as Awaited<ReturnType<typeof loadSiteHeader>>);
    const data = await breadcrumbOf([
      { name: 'Projects', path: '/about-me/projects' },
      { name: null, path: '/skipped' },
    ]);
    expect(data).toMatchObject({
      '@type': 'BreadcrumbList',
      itemListElement: [
        { position: 1, name: 'Site', item: `${WEB_ORIGIN}/about-me` },
        { position: 2, name: 'Projects', item: `${WEB_ORIGIN}/about-me/projects` },
      ],
    });
  });

  it('falls back to the last-resort site name', async () => {
    vi.mocked(loadSiteHeader).mockResolvedValue(null);
    expect(await breadcrumbOf([])).toMatchObject({
      itemListElement: [{ name: 'Abyss' }],
    });
  });

  it('gives a page address on the origin', () => {
    expect(pageUrlOf('/about-me')).toBe(`${WEB_ORIGIN}/about-me`);
  });
});
