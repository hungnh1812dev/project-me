import { MEDIA_KINDS } from './Media.constants';
import {
  MEDIA_PLACEHOLDER_SVGS,
  mediaPlaceholderUrlOf,
  placeholderKindOfFileName,
  placeholderUrlOfMimeType,
  reviewerMediaViewOf,
  withPlaceholderImages,
  withPlaceholderUrls,
} from './MediaPlaceholders.rules';

describe('MEDIA_PLACEHOLDER_SVGS', () => {
  it.each(MEDIA_KINDS)('is a small self-contained SVG for %s', (kind) => {
    const svg = MEDIA_PLACEHOLDER_SVGS[kind];
    expect(svg.startsWith('<svg ')).toBe(true);
    expect(svg.length).toBeLessThan(1_500);
    expect(svg).not.toMatch(/<script|href=|url\(|<image|<foreignObject|\son\w+=/i);
  });

  it('differs per kind', () => {
    expect(new Set(Object.values(MEDIA_PLACEHOLDER_SVGS)).size).toBe(MEDIA_KINDS.length);
  });
});

describe('mediaPlaceholderUrlOf / placeholderKindOfFileName', () => {
  it('builds the route path and reads it back', () => {
    for (const kind of MEDIA_KINDS) {
      const url = mediaPlaceholderUrlOf(kind);
      expect(url).toBe(`/api/v1/media-placeholders/${kind}.svg`);
      expect(placeholderKindOfFileName(url.split('/').pop() as string)).toBe(kind);
    }
  });

  it.each([
    'image',
    'image.png',
    'IMAGE.svg',
    'toString.svg',
    '__proto__.svg',
    '../image.svg',
    '.svg',
  ])('refuses %s', (name) => {
    expect(placeholderKindOfFileName(name)).toBeUndefined();
  });
});

describe('placeholderUrlOfMimeType', () => {
  it('uses the kind of the type, and the image placeholder for an unknown type', () => {
    expect(placeholderUrlOfMimeType('application/pdf')).toBe(mediaPlaceholderUrlOf('pdf'));
    expect(placeholderUrlOfMimeType('video/mp4')).toBe(mediaPlaceholderUrlOf('video'));
    expect(placeholderUrlOfMimeType('audio/mpeg')).toBe(mediaPlaceholderUrlOf('audio'));
    expect(placeholderUrlOfMimeType('text/html')).toBe(mediaPlaceholderUrlOf('image'));
  });
});

describe('withPlaceholderUrls', () => {
  it('swaps url and thumbnailUrl only; a missing thumbnail stays null', () => {
    const file = {
      mimeType: 'application/pdf',
      url: 'https://cdn/x.pdf',
      thumbnailUrl: null,
      n: 1,
    };
    expect(withPlaceholderUrls(file)).toEqual({
      mimeType: 'application/pdf',
      url: mediaPlaceholderUrlOf('pdf'),
      thumbnailUrl: null,
      n: 1,
    });
    expect(
      withPlaceholderUrls({ ...file, mimeType: 'image/png', thumbnailUrl: 'https://cdn/t.png' }),
    ).toMatchObject({ thumbnailUrl: mediaPlaceholderUrlOf('image') });
  });
});

describe('withPlaceholderImages', () => {
  const placeholder = mediaPlaceholderUrlOf('image');

  it('points every img at the image placeholder and drops srcset and sizes', () => {
    const html =
      '<p>a</p><img src="https://evil.test/a.png" srcset="https://evil.test/a2.png 2x" sizes="100vw" alt="x" data-media-id="1">' +
      '<img alt="y"><IMG SRC="http://t/z.png">';
    const out = withPlaceholderImages(html);
    expect(out).not.toMatch(/evil|srcset|sizes|http:/i);
    expect(out.match(new RegExp(`src="${placeholder}"`, 'gi'))).toHaveLength(3);
    expect(out).toContain('<p>a</p>');
    expect(out).toContain('alt="x"');
  });

  it('replaces src and drops srcset whatever the quoting or tag case', () => {
    const html =
      "<img src='https://evil.test/a.png' srcset='https://evil.test/b.png 2x' alt='x'>" +
      '<img src=https://evil.test/c.png srcset=https://evil.test/d.png>' +
      '<IMG SRC = "https://evil.test/e.png" SrcSet = "https://evil.test/f.png 2x">';
    const out = withPlaceholderImages(html);
    expect(out).not.toMatch(/evil|srcset/i);
    expect(out.match(new RegExp(`src="${placeholder}"`, 'gi'))).toHaveLength(3);
  });

  it('gives an external image (no data-media-id) the placeholder src too (RV-12, RT-4)', () => {
    const out = withPlaceholderImages('<img src="https://cdn.example/a.png" alt="a" />');
    expect(out).toContain(`src="${placeholder}"`);
    expect(out).not.toContain('cdn.example');
  });

  it('leaves html without images alone', () => {
    expect(withPlaceholderImages('<p>hi</p>')).toBe('<p>hi</p>');
  });
});

describe('reviewerMediaViewOf', () => {
  it('keeps the original name, MIME, size, dimensions and alt, and drops the rest', () => {
    const view = {
      id: 'u',
      fileName: 'photo_0123abcd.png',
      mimeType: 'image/png',
      size: 10,
      width: 2,
      height: 3,
      alt: 'a',
      url: 'https://cdn/x.png',
      thumbnailUrl: null,
      provider: 'cloudinary',
      isReviewerPreset: true,
      sha256: 'abc',
      createdAt: 'c',
      updatedAt: 'u',
    };
    const out = reviewerMediaViewOf(view);
    expect(out).toMatchObject({
      fileName: 'photo.png',
      mimeType: 'image/png',
      size: 10,
      width: 2,
      height: 3,
      alt: 'a',
    });
    expect(out).not.toHaveProperty('provider');
    expect(out).not.toHaveProperty('sha256');
    expect(out).not.toHaveProperty('isReviewerPreset');
  });

  it('drops a field added to the view later, since the kept keys are listed', () => {
    const view = {
      id: 'u',
      fileName: 'a.png',
      mimeType: 'image/png',
      size: 1,
      width: null,
      height: null,
      alt: null,
      url: 'u',
      thumbnailUrl: null,
      provider: 'p',
      isReviewerPreset: false,
      sha256: 's',
      createdAt: 'c',
      updatedAt: 'u',
      uploader: 'x',
    };
    expect(reviewerMediaViewOf(view)).not.toHaveProperty('uploader');
  });
});
