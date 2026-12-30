import {
  isListedInSitemap,
  PAGE_METADATA_FIELDS,
  storedPageMetadataOf,
} from './PageMetadata.graphql';

const CDN = 'https://res.cloudinary.com';
const ORIGINS = [CDN, 'https://domain.example'];

describe('PAGE_METADATA_FIELDS', () => {
  it('selects every key of the stored value', () => {
    for (const key of ['title', 'description', 'image', 'openGraph', 'canonical', 'noindex']) {
      expect(PAGE_METADATA_FIELDS).toContain(key);
    }
  });
});

describe('storedPageMetadataOf', () => {
  it('keeps valid keys, trims texts and treats null as absent', () => {
    expect(
      storedPageMetadataOf(
        {
          title: ' A title ',
          description: null,
          image: { url: `${CDN}/a.jpg`, alt: 'Alt' },
          openGraph: { title: 'Share', description: null },
          canonical: '/page',
          noindex: true,
        },
        ORIGINS,
      ),
    ).toEqual({
      title: 'A title',
      image: { url: `${CDN}/a.jpg`, alt: 'Alt' },
      openGraph: { title: 'Share' },
      canonical: '/page',
      noindex: true,
    });
  });

  it('gives an empty value for null, undefined, a non-object and an empty object', () => {
    for (const value of [null, undefined, 'text', 42, [], {}]) {
      expect(storedPageMetadataOf(value, ORIGINS)).toEqual({});
    }
  });

  it('drops a text over its cap or with a control character, leaving the other keys', () => {
    expect(
      storedPageMetadataOf(
        {
          title: 'x'.repeat(71),
          description: 'two\nlines',
          openGraph: { title: 'ok', description: 'y'.repeat(161) },
          image: { alt: 'z'.repeat(161) },
        },
        ORIGINS,
      ),
    ).toEqual({ openGraph: { title: 'ok' } });
  });

  it('counts the cap in code points', () => {
    expect(storedPageMetadataOf({ title: '😀'.repeat(70) }, ORIGINS).title).toBeDefined();
    expect(storedPageMetadataOf({ title: '😀'.repeat(71) }, ORIGINS).title).toBeUndefined();
  });

  it('drops a canonical that is not a path on the site', () => {
    for (const canonical of [
      'https://domain.example/x',
      '//evil.example/x',
      'relative',
      '/a b',
      '/a#b',
      '/a\\b',
      `/${'a'.repeat(2048)}`,
    ]) {
      expect(storedPageMetadataOf({ canonical }, ORIGINS)).toEqual({});
    }
  });

  it('keeps an image path on the site and an https address on an allowed origin only', () => {
    expect(storedPageMetadataOf({ image: { url: '/a.png' } }, ORIGINS).image?.url).toBe('/a.png');
    expect(storedPageMetadataOf({ image: { url: `${CDN}/a.png` } }, ORIGINS).image?.url).toBe(
      `${CDN}/a.png`,
    );
    for (const url of [
      'https://evil.example/a.png',
      'http://res.cloudinary.com/a.png',
      'javascript:alert(1)',
      'data:image/png;base64,AAAA',
      'https://user:pass@res.cloudinary.com/a.png',
      'https:///res.cloudinary.com/a.png',
      'https:\\\\res.cloudinary.com/a.png',
      '//res.cloudinary.com/a.png',
      `${CDN}.evil.example/a.png`,
    ]) {
      expect(storedPageMetadataOf({ image: { url } }, ORIGINS)).toEqual({});
    }
  });

  it('keeps an image alt text when its address is dropped', () => {
    expect(
      storedPageMetadataOf({ image: { url: 'https://evil.example/a.png', alt: 'Alt' } }, ORIGINS),
    ).toEqual({ image: { alt: 'Alt' } });
  });

  it('drops a noindex that is not a boolean', () => {
    expect(storedPageMetadataOf({ noindex: 'true' }, ORIGINS)).toEqual({});
    expect(storedPageMetadataOf({ noindex: false }, ORIGINS)).toEqual({ noindex: false });
  });

  it('never throws and ignores keys it does not know', () => {
    const hostile = { toString: 1, __proto__: { title: 'inherited' }, extra: 'x', image: [1] };
    expect(() => storedPageMetadataOf(hostile, ORIGINS)).not.toThrow();
    expect(storedPageMetadataOf(hostile, ORIGINS)).toEqual({});
  });
});

describe('isListedInSitemap', () => {
  it('lists a page unless its stored noindex is true', () => {
    expect(isListedInSitemap(null)).toBe(true);
    expect(isListedInSitemap({})).toBe(true);
    expect(isListedInSitemap({ noindex: false })).toBe(true);
    expect(isListedInSitemap({ noindex: true })).toBe(false);
    expect(isListedInSitemap({ noindex: null })).toBe(true);
  });
});
