import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { z } from 'zod';

import { PAGE_METADATA_KEY_PATHS, PAGE_METADATA_LIMITS } from '../ContentEngine.constants';
import { coercePageMetadata, pageMetadataSchema } from './PageMetadata.rules';

interface MetadataCase {
  name: string;
  value: unknown;
}

/** The cases cms-admin's own check reads too (CM-18), so the two checks cannot drift apart. */
const sharedCases = JSON.parse(
  readFileSync(join(process.cwd(), 'test/fixtures/PageMetadataCases.json'), 'utf8'),
) as { accepted: MetadataCase[]; refused: MetadataCase[] };

function keyPathsOf(schema: z.ZodType, prefix = ''): string[] {
  const inner = schema instanceof z.ZodOptional ? schema.unwrap() : schema;
  if (!(inner instanceof z.ZodObject)) return [prefix];
  return Object.entries(inner.shape).flatMap(([key, child]) =>
    keyPathsOf(child as z.ZodType, prefix === '' ? key : `${prefix}.${key}`),
  );
}

describe('coercePageMetadata', () => {
  it('keeps the allowed key paths equal to the schema', () => {
    expect([...keyPathsOf(pageMetadataSchema)].sort()).toEqual([...PAGE_METADATA_KEY_PATHS].sort());
  });

  it('accepts every key in each allowed form and trims the texts', () => {
    expect(
      coercePageMetadata({
        title: '  About me  ',
        description: 'Short',
        keywords: [' a ', 'b'],
        openGraph: {
          title: 'Share',
          description: 'Share text',
          images: { url: 'https://cdn.example.com/a.png', alt: ' Portrait ' },
        },
        twitter: {
          card: 'summary_large_image',
          title: 'Tw',
          description: 'Tw text',
          images: ['/media/a.png', { url: '/media/b.png' }],
        },
        alternates: { canonical: '/about-me' },
      }),
    ).toEqual({
      title: 'About me',
      description: 'Short',
      keywords: ['a', 'b'],
      openGraph: {
        title: 'Share',
        description: 'Share text',
        images: { url: 'https://cdn.example.com/a.png', alt: 'Portrait' },
      },
      twitter: {
        card: 'summary_large_image',
        title: 'Tw',
        description: 'Tw text',
        images: ['/media/a.png', { url: '/media/b.png' }],
      },
      alternates: { canonical: '/about-me' },
    });
  });

  it('accepts keywords as one text and an image as a text address', () => {
    expect(coercePageMetadata({ keywords: ' x ', openGraph: { images: '/a.png' } })).toEqual({
      keywords: 'x',
      openGraph: { images: '/a.png' },
    });
  });

  it('stores an empty text, list or object as absent and an object with no key as null', () => {
    expect(
      coercePageMetadata({
        title: '   ',
        description: 'Kept',
        keywords: [' '],
        openGraph: { images: [' ', { url: ' ', alt: 'x' }] },
        twitter: { images: [] },
      }),
    ).toEqual({ description: 'Kept' });
    expect(
      coercePageMetadata({ title: ' ', openGraph: {}, alternates: { canonical: '' } }),
    ).toBeNull();
    expect(coercePageMetadata({})).toBeNull();
    expect(coercePageMetadata(null)).toBeNull();
  });

  it('drops an empty image alt', () => {
    expect(coercePageMetadata({ openGraph: { images: { url: '/a.png', alt: ' ' } } })).toEqual({
      openGraph: { images: { url: '/a.png' } },
    });
  });

  it.each([
    ['a non-object', 'text'],
    ['an array', []],
    ['robots', { robots: 'x' }],
    ['metadataBase', { metadataBase: 'https://a.example' }],
    ['verification', { verification: { google: 'x' } }],
    ['other', { other: { a: 'b' } }],
    ['icons', { icons: '/a.ico' }],
    ['openGraph.url', { openGraph: { url: '/a' } }],
    ['openGraph.type', { openGraph: { type: 'website' } }],
    ['alternates.languages', { alternates: { languages: {} } }],
    ['twitter.site', { twitter: { site: '@a' } }],
    ['an image width', { openGraph: { images: { url: '/a.png', width: 1 } } }],
    ['the old image', { image: { url: '/a.png' } }],
    ['the old canonical', { canonical: '/a' }],
    ['the old noindex', { noindex: true }],
    ['the title object form', { title: { default: 'a' } }],
    ['a twitter card off the list', { twitter: { card: 'player' } }],
    ['a text that is not a string', { title: 5 }],
    ['a NUL character', { title: 'a\u0000b' }],
    ['a line break', { description: 'a\nb' }],
    ['a DEL character', { title: 'a\u007fb' }],
    ['a line break in a keyword', { keywords: ['a\nb'] }],
  ])('refuses %s', (_name, value) => {
    expect(coercePageMetadata(value)).toBeUndefined();
  });

  it('refuses a text over its cap and accepts it at the cap, counted in code points', () => {
    const { titleMaxLength, descriptionMaxLength, imageAltMaxLength } = PAGE_METADATA_LIMITS;
    expect(coercePageMetadata({ title: '😀'.repeat(titleMaxLength) })).not.toBeUndefined();
    expect(coercePageMetadata({ title: 'a'.repeat(titleMaxLength + 1) })).toBeUndefined();
    expect(
      coercePageMetadata({ description: 'a'.repeat(descriptionMaxLength + 1) }),
    ).toBeUndefined();
    expect(
      coercePageMetadata({ openGraph: { title: 'a'.repeat(titleMaxLength + 1) } }),
    ).toBeUndefined();
    expect(
      coercePageMetadata({ twitter: { description: 'a'.repeat(descriptionMaxLength + 1) } }),
    ).toBeUndefined();
    expect(
      coercePageMetadata({
        openGraph: { images: { url: '/a', alt: 'a'.repeat(imageAltMaxLength + 1) } },
      }),
    ).toBeUndefined();
  });

  it('caps the keyword list, a keyword and an image list at their limits', () => {
    const { keywordsMaxEntries, keywordMaxLength, imagesMaxEntries } = PAGE_METADATA_LIMITS;
    const keywords = (count: number) => Array.from({ length: count }, (_, index) => `k${index}`);
    const images = (count: number) => Array.from({ length: count }, (_, index) => `/a${index}.png`);
    expect(coercePageMetadata({ keywords: keywords(keywordsMaxEntries) })).not.toBeUndefined();
    expect(coercePageMetadata({ keywords: keywords(keywordsMaxEntries + 1) })).toBeUndefined();
    expect(coercePageMetadata({ keywords: ['a'.repeat(keywordMaxLength)] })).not.toBeUndefined();
    expect(coercePageMetadata({ keywords: ['a'.repeat(keywordMaxLength + 1)] })).toBeUndefined();
    expect(
      coercePageMetadata({ openGraph: { images: images(imagesMaxEntries) } }),
    ).not.toBeUndefined();
    expect(
      coercePageMetadata({ twitter: { images: images(imagesMaxEntries + 1) } }),
    ).toBeUndefined();
  });

  it.each([
    ['http', 'http://cdn.example.com/a.png'],
    ['javascript', 'javascript:alert(1)'],
    ['data', 'data:image/png;base64,AAAA'],
    ['user info', 'https://user:pw@cdn.example.com/a.png'],
    ['no host', 'https:///a.png'],
    ['a relative path', 'a.png'],
    ['a protocol-relative address', '//cdn.example.com/a.png'],
  ])('refuses an image address with %s, as text and as url', (_name, url) => {
    expect(coercePageMetadata({ openGraph: { images: url } })).toBeUndefined();
    expect(coercePageMetadata({ twitter: { images: [{ url }] } })).toBeUndefined();
  });

  it('accepts an image address that is a site path or an https address', () => {
    expect(coercePageMetadata({ openGraph: { images: '/media/a.png' } })).toEqual({
      openGraph: { images: '/media/a.png' },
    });
  });

  it.each([
    'about-me',
    '//evil.example',
    '/a\\b',
    '/a b',
    '/a#frag',
    'https://a.example/x',
    '/\tx',
  ])('refuses the canonical %j', (canonical) => {
    expect(coercePageMetadata({ alternates: { canonical } })).toBeUndefined();
  });

  it('refuses a url over the address cap', () => {
    const canonical = `/${'a'.repeat(PAGE_METADATA_LIMITS.addressMaxLength)}`;
    expect(coercePageMetadata({ alternates: { canonical } })).toBeUndefined();
  });
});

describe('the cases shared with cms-admin', () => {
  it.each(sharedCases.accepted)('accepts $name', ({ value }) => {
    expect(coercePageMetadata(value)).not.toBeUndefined();
  });

  it.each(sharedCases.refused)('refuses $name', ({ value }) => {
    expect(coercePageMetadata(value)).toBeUndefined();
  });
});
