import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import {
  PAGE_METADATA_KEY_PATHS,
  PAGE_METADATA_LIMITS,
  PAGE_METADATA_TWITTER_CARDS,
} from '../Content.constants';
import { pageMetadataProblemOf } from './PageMetadata.rules';

interface MetadataCase {
  name: string;
  value: unknown;
}

/** The cases cms-api's own check reads too (CM-18), so the two checks cannot drift apart. */
const sharedCases = JSON.parse(
  readFileSync(resolve(process.cwd(), '../cms-api/test/fixtures/PageMetadataCases.json'), 'utf8'),
) as { accepted: MetadataCase[]; refused: MetadataCase[] };

const check = (value: unknown) => pageMetadataProblemOf(JSON.stringify(value));
const repeat = (length: number) => 'a'.repeat(length);

describe('pageMetadataProblemOf accepts', () => {
  it.each([
    ['blank text', ''],
    ['text that is not JSON (the JSON input reports it)', '{bad'],
    ['null', 'null'],
    ['an empty object', '{}'],
  ])('%s', (_name, text) => {
    expect(pageMetadataProblemOf(text)).toBeNull();
  });

  it('every allowed key in each allowed form', () => {
    expect(
      check({
        title: 'T',
        description: 'D',
        keywords: ['a', 'b'],
        openGraph: {
          title: 'T',
          description: 'D',
          images: [{ url: '/a.png', alt: 'A' }, 'https://cdn.example.com/b.png'],
        },
        twitter: { card: 'summary_large_image', title: 'T', description: 'D', images: '/c.png' },
        alternates: { canonical: '/about-me' },
      }),
    ).toBeNull();
    expect(check({ keywords: 'one', openGraph: { images: { url: '/a.png' } } })).toBeNull();
    expect(check({ openGraph: { images: ['/a.png'] } })).toBeNull();
  });

  it('every published key path and card', () => {
    expect(PAGE_METADATA_KEY_PATHS).toContain('alternates.canonical');
    for (const card of PAGE_METADATA_TWITTER_CARDS) expect(check({ twitter: { card } })).toBeNull();
  });

  it('texts and lists exactly at their caps, and a padded or empty text', () => {
    expect(check({ title: repeat(PAGE_METADATA_LIMITS.titleMaxLength) })).toBeNull();
    expect(check({ title: `  ${repeat(PAGE_METADATA_LIMITS.titleMaxLength)}  ` })).toBeNull();
    expect(check({ description: repeat(PAGE_METADATA_LIMITS.descriptionMaxLength) })).toBeNull();
    expect(
      check({ keywords: Array(PAGE_METADATA_LIMITS.keywordsMaxEntries).fill('k') }),
    ).toBeNull();
    expect(check({ keywords: [repeat(PAGE_METADATA_LIMITS.keywordMaxLength)] })).toBeNull();
    expect(
      check({ openGraph: { images: Array(PAGE_METADATA_LIMITS.imagesMaxEntries).fill('/a') } }),
    ).toBeNull();
    expect(check({ title: '', alternates: { canonical: '' } })).toBeNull();
  });
});

describe('pageMetadataProblemOf refuses, naming the path', () => {
  it.each([
    ['a list', '[]', '', 'notObject'],
    ['a text', '"x"', '', 'notObject'],
    ['robots', '{"robots":"noindex"}', 'robots', 'unknownKey'],
    ['metadataBase', '{"metadataBase":"/"}', 'metadataBase', 'unknownKey'],
    ['verification', '{"verification":{}}', 'verification', 'unknownKey'],
    ['other', '{"other":{}}', 'other', 'unknownKey'],
    ['icons', '{"icons":{}}', 'icons', 'unknownKey'],
    ['openGraph.url', '{"openGraph":{"url":"/"}}', 'openGraph.url', 'unknownKey'],
    ['openGraph.type', '{"openGraph":{"type":"x"}}', 'openGraph.type', 'unknownKey'],
    [
      'alternates.languages',
      '{"alternates":{"languages":{}}}',
      'alternates.languages',
      'unknownKey',
    ],
    ['twitter.site', '{"twitter":{"site":"@a"}}', 'twitter.site', 'unknownKey'],
    [
      'an image width',
      '{"openGraph":{"images":[{"url":"/a","width":1}]}}',
      'openGraph.images[0].width',
      'unknownKey',
    ],
    ['the old image', '{"image":{"url":"/a"}}', 'image', 'unknownKey'],
    ['the old canonical', '{"canonical":"/a"}', 'canonical', 'unknownKey'],
    ['the old noindex', '{"noindex":true}', 'noindex', 'unknownKey'],
    ['the title object form', '{"title":{"default":"x"}}', 'title', 'notValid'],
  ])('%s', (_name, text, path, kind) => {
    expect(pageMetadataProblemOf(text)).toMatchObject({ path, kind });
  });

  it('a text over its cap, with the cap', () => {
    expect(check({ title: repeat(71) })).toEqual({ path: 'title', kind: 'tooLong', limit: 70 });
    expect(check({ openGraph: { description: repeat(161) } })).toMatchObject({
      path: 'openGraph.description',
      kind: 'tooLong',
      limit: 160,
    });
    expect(check({ keywords: [repeat(101)] })).toMatchObject({
      path: 'keywords[0]',
      kind: 'tooLong',
    });
    expect(check({ openGraph: { images: [{ url: '/a', alt: repeat(161) }] } })).toMatchObject({
      path: 'openGraph.images[0].alt',
      kind: 'tooLong',
    });
  });

  it('too many keywords or images, with the cap', () => {
    expect(check({ keywords: Array(21).fill('k') })).toEqual({
      path: 'keywords',
      kind: 'tooMany',
      limit: 20,
    });
    expect(check({ twitter: { images: Array(5).fill('/a') } })).toMatchObject({
      path: 'twitter.images',
      kind: 'tooMany',
      limit: 4,
    });
  });

  it('a card off the list and a control character', () => {
    expect(check({ twitter: { card: 'player' } })).toEqual({
      path: 'twitter.card',
      kind: 'notAllowed',
    });
    expect(check({ description: 'one\ntwo' })).toMatchObject({
      path: 'description',
      kind: 'lineBreak',
    });
  });

  it.each([
    'http://cdn.example.com/a.png',
    'javascript:alert(1)',
    '//host/a.png',
    'https://u:p@host/a',
  ])('the image address %s', (address) => {
    expect(check({ openGraph: { images: address } })).toMatchObject({
      path: 'openGraph.images',
      kind: 'notImageAddress',
    });
    expect(check({ twitter: { images: [{ url: address }] } })).toMatchObject({
      path: 'twitter.images[0].url',
      kind: 'notImageAddress',
    });
  });

  it.each(['https://example.com/about-me', '//host/x', '/a b', 'about-me'])(
    'the canonical %s',
    (canonical) => {
      expect(check({ alternates: { canonical } })).toMatchObject({
        path: 'alternates.canonical',
        kind: 'notSitePath',
      });
    },
  );
});

describe('the cases shared with cms-api', () => {
  it.each(sharedCases.accepted)('accepts $name', ({ value }) => {
    expect(check(value)).toBeNull();
  });

  it.each(sharedCases.refused)('refuses $name', ({ value }) => {
    expect(check(value)).not.toBeNull();
  });
});
