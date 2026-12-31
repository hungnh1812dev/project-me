import {
  PAGE_METADATA_KEY_PATHS,
  PAGE_METADATA_LIMITS,
} from '@/config/security/Security.constants';

import {
  isHiddenFromSearch,
  isListedInSitemap,
  PAGE_METADATA_SELECTION,
  storedPageMetadataOf,
} from './PageMetadata.graphql';

const CDN = 'https://res.cloudinary.com';
const ORIGINS = [CDN, 'https://domain.example'];
const storedOf = (value: unknown) => storedPageMetadataOf(value, ORIGINS);

describe('PAGE_METADATA_SELECTION and isHiddenFromSearch', () => {
  it('selects the JSON value and the switch with no sub-selection', () => {
    expect(PAGE_METADATA_SELECTION).toBe('metadata hideSearchEngine');
  });

  it('counts only the boolean true', () => {
    expect(isHiddenFromSearch(true)).toBe(true);
    for (const value of [false, null, undefined, 'true', 1, {}]) {
      expect(isHiddenFromSearch(value)).toBe(false);
    }
  });
});

describe('storedPageMetadataOf', () => {
  it('keeps every valid key of the shape, trims texts and treats null as absent', () => {
    expect(
      storedOf({
        title: ' A title ',
        description: null,
        keywords: ['one', ' two '],
        openGraph: {
          title: 'Share',
          description: null,
          images: [{ url: `${CDN}/a.jpg`, alt: 'Alt' }, '/b.png'],
        },
        twitter: { card: 'summary', title: 'Tweet', images: `${CDN}/c.jpg` },
        alternates: { canonical: '/page' },
      }),
    ).toEqual({
      title: 'A title',
      keywords: ['one', 'two'],
      openGraph: {
        title: 'Share',
        images: [{ url: `${CDN}/a.jpg`, alt: 'Alt' }, { url: '/b.png' }],
      },
      twitter: { card: 'summary', title: 'Tweet', images: [{ url: `${CDN}/c.jpg` }] },
      alternates: { canonical: '/page' },
    });
  });

  it('reads one keyword text and one image as they are', () => {
    expect(
      storedOf({ keywords: 'solo', openGraph: { images: { url: '/x.png', alt: 'X' } } }),
    ).toEqual({ keywords: 'solo', openGraph: { images: [{ url: '/x.png', alt: 'X' }] } });
  });

  it('drops a bad text, a bad list entry and a bad image on their own', () => {
    expect(
      storedOf({
        title: 'x'.repeat(PAGE_METADATA_LIMITS.titleMaxLength + 1),
        description: 'two\nlines',
        keywords: ['ok', '', 'k'.repeat(PAGE_METADATA_LIMITS.keywordMaxLength + 1), 5],
        openGraph: {
          title: 'Share',
          images: [
            'https://evil.example/pic.png',
            { url: 'javascript:alert(1)' },
            { url: '/good.png', alt: 'a'.repeat(PAGE_METADATA_LIMITS.imageAltMaxLength + 1) },
          ],
        },
      }),
    ).toEqual({
      keywords: ['ok'],
      openGraph: { title: 'Share', images: [{ url: '/good.png' }] },
    });
  });

  it('leaves out an object or a list that has nothing left', () => {
    expect(
      storedOf({
        keywords: [''],
        openGraph: { title: ' ', images: ['http://x.example/a.png'] },
        twitter: { card: 'player' },
        alternates: { canonical: 'https://domain.example/x' },
      }),
    ).toEqual({});
  });

  it('keeps an address only as a site path or an https address on an allowed origin', () => {
    const image = (url: string) => storedOf({ openGraph: { images: [url] } }).openGraph?.images;
    expect(image(`${CDN}/a.jpg`)).toEqual([{ url: `${CDN}/a.jpg` }]);
    expect(image('/a.jpg')).toEqual([{ url: '/a.jpg' }]);
    for (const url of [
      'https://evil.example/a.jpg',
      `${CDN}.evil.example/a.jpg`,
      `https://user:pass@res.cloudinary.com/a.jpg`,
      'http://res.cloudinary.com/a.jpg',
      '//evil.example/a.jpg',
      'a.jpg',
      '/a b.jpg',
      '/a#b',
      '/a\\b',
    ]) {
      expect(image(url)).toBeUndefined();
    }
  });

  it('keeps a canonical only as a site path', () => {
    expect(storedOf({ alternates: { canonical: '/hello' } }).alternates).toEqual({
      canonical: '/hello',
    });
    for (const canonical of ['https://domain.example/x', '//x', 'hello', '/a#b']) {
      expect(storedOf({ alternates: { canonical } }).alternates).toBeUndefined();
    }
  });

  it('counts the raw entries against the cap, so a failing entry still counts', () => {
    const atCap = Array.from({ length: PAGE_METADATA_LIMITS.keywordsMaxEntries }, () => 'k');
    expect(storedOf({ keywords: atCap }).keywords).toHaveLength(atCap.length);
    expect(storedOf({ keywords: ['', ...atCap] })).toEqual({});
  });

  it('drops the whole key of a list past its cap', () => {
    const keywords = Array.from(
      { length: PAGE_METADATA_LIMITS.keywordsMaxEntries + 3 },
      (_, index) => `k${index}`,
    );
    const images = Array.from(
      { length: PAGE_METADATA_LIMITS.imagesMaxEntries + 2 },
      (_, index) => `/i${index}.png`,
    );
    const stored = storedOf({ keywords, openGraph: { images } });
    expect(stored).toEqual({});
  });

  it('ignores the keys of the shape stored before the migration and any other key', () => {
    expect(
      storedOf({
        image: { url: '/a.png' },
        canonical: '/page',
        noindex: true,
        robots: 'noindex',
        other: { a: 'b' },
        openGraph: { type: 'article', url: 'https://evil.example', title: 'Share' },
        alternates: { languages: { fr: '/fr' } },
      }),
    ).toEqual({ openGraph: { title: 'Share' } });
  });

  it('never throws on a value that is not an object', () => {
    for (const value of [null, undefined, 'text', 4, true, [], [{ title: 'x' }]]) {
      expect(storedOf(value)).toEqual({});
    }
  });

  it('holds only the key paths the published list names', () => {
    const paths = new Set<string>(PAGE_METADATA_KEY_PATHS);
    const stored = storedOf({
      title: 'a',
      description: 'b',
      keywords: 'c',
      openGraph: { title: 'd', description: 'e', images: ['/f.png'] },
      twitter: { card: 'summary', title: 'g', description: 'h', images: ['/i.png'] },
      alternates: { canonical: '/j' },
    });
    const keyPathsOf = (value: Record<string, unknown>, prefix = ''): string[] =>
      Object.entries(value).flatMap(([key, entry]) =>
        typeof entry === 'object' && entry !== null && !Array.isArray(entry)
          ? keyPathsOf(Object.fromEntries(Object.entries(entry)), `${prefix}${key}.`)
          : [`${prefix}${key}`],
      );
    expect(new Set(keyPathsOf({ ...stored }))).toEqual(paths);
  });
});

describe('isListedInSitemap', () => {
  it('leaves out only a page whose noindex is the boolean true', () => {
    expect(isListedInSitemap({ noindex: true })).toBe(false);
    expect(isListedInSitemap({ noindex: false })).toBe(true);
    expect(isListedInSitemap(null)).toBe(true);
  });
});
