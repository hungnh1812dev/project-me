import { PAGE_METADATA_LIMITS } from '../ContentEngine.constants';
import { coercePageMetadata } from './PageMetadata.rules';

describe('coercePageMetadata', () => {
  it('accepts every key and trims the texts', () => {
    expect(
      coercePageMetadata({
        title: '  About me  ',
        description: 'Short',
        image: { url: 'https://cdn.example.com/a.png', alt: ' Portrait ' },
        openGraph: { title: 'Share', description: 'Share text' },
        canonical: '/about-me',
        noindex: false,
      }),
    ).toEqual({
      title: 'About me',
      description: 'Short',
      image: { url: 'https://cdn.example.com/a.png', alt: 'Portrait' },
      openGraph: { title: 'Share', description: 'Share text' },
      canonical: '/about-me',
      noindex: false,
    });
  });

  it('stores an empty text as absent and an object with no key as null', () => {
    expect(coercePageMetadata({ title: '   ', description: 'Kept', image: { alt: '' } })).toEqual({
      description: 'Kept',
    });
    expect(coercePageMetadata({ title: ' ', openGraph: {} })).toBeNull();
    expect(coercePageMetadata({})).toBeNull();
    expect(coercePageMetadata(null)).toBeNull();
  });

  it.each([
    ['a non-object', 'text'],
    ['an array', []],
    ['an unknown key', { robots: 'x' }],
    ['an unknown nested key', { image: { url: '/a.png', width: 1 } }],
    ['a text that is not a string', { title: 5 }],
    ['a NUL character', { title: 'a\u0000b' }],
    ['a line break', { description: 'a\nb' }],
    ['a DEL character', { title: 'a\u007fb' }],
    ['noindex that is not a boolean', { noindex: 'true' }],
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
      coercePageMetadata({ image: { alt: 'a'.repeat(imageAltMaxLength + 1) } }),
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
  ])('refuses an image url with %s', (_name, url) => {
    expect(coercePageMetadata({ image: { url } })).toBeUndefined();
  });

  it('accepts an image url that is a site path', () => {
    expect(coercePageMetadata({ image: { url: '/media/a.png' } })).toEqual({
      image: { url: '/media/a.png' },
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
    expect(coercePageMetadata({ canonical })).toBeUndefined();
  });

  it('refuses a url over the address cap', () => {
    const canonical = `/${'a'.repeat(PAGE_METADATA_LIMITS.addressMaxLength)}`;
    expect(coercePageMetadata({ canonical })).toBeUndefined();
  });
});
