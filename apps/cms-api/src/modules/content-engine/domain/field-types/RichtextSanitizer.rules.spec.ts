import {
  RICHTEXT_GALLERY_MAX_IMAGES,
  RICHTEXT_IMAGE_ALT_MAX_LENGTH,
  RICHTEXT_URL_MAX_LENGTH,
} from '../ContentEngine.constants';
import { sanitizeRichtext } from './RichtextSanitizer.rules';

describe('sanitizeRichtext', () => {
  it('keeps editor markup', () => {
    const html =
      '<h2>T</h2><p>a <strong>b</strong> <em>c</em> <s>d</s> <code>e</code></p><ul><li>x</li></ul><ol><li>y</li></ol><blockquote><p>q</p></blockquote><pre><code>z</code></pre><hr><p>l<br>m</p>';
    expect(sanitizeRichtext(html)).toBe(html.replace('<hr>', '<hr />').replace('<br>', '<br />'));
  });

  it('keeps safe links and adds rel for target', () => {
    expect(sanitizeRichtext('<a href="https://x.dev" target="_blank">a</a>')).toBe(
      '<a href="https://x.dev" target="_blank" rel="noopener noreferrer">a</a>',
    );
    expect(sanitizeRichtext('<a href="mailto:a@b.c">m</a>')).toBe('<a href="mailto:a@b.c">m</a>');
  });

  describe('new-tab links (RT-2)', () => {
    it.each<[string, string, string]>([
      [
        '_blank gets rel',
        '<a href="https://x.dev" target="_blank">a</a>',
        '<a href="https://x.dev" target="_blank" rel="noopener noreferrer">a</a>',
      ],
      [
        '_blank replaces any incoming rel',
        '<a href="https://x.dev" target="_blank" rel="nofollow opener">a</a>',
        '<a href="https://x.dev" target="_blank" rel="noopener noreferrer">a</a>',
      ],
      [
        '_top is dropped with rel',
        '<a href="https://x.dev" target="_top" rel="author">a</a>',
        '<a href="https://x.dev">a</a>',
      ],
      [
        '_self is dropped',
        '<a href="https://x.dev" target="_self">a</a>',
        '<a href="https://x.dev">a</a>',
      ],
      [
        'named target is dropped',
        '<a href="https://x.dev" target="frame1">a</a>',
        '<a href="https://x.dev">a</a>',
      ],
      [
        'empty target is dropped',
        '<a href="https://x.dev" target="">a</a>',
        '<a href="https://x.dev">a</a>',
      ],
      [
        'target without href',
        '<a target="_blank">a</a>',
        '<a target="_blank" rel="noopener noreferrer">a</a>',
      ],
      [
        'no target is unchanged',
        '<a href="https://x.dev" title="t">a</a>',
        '<a href="https://x.dev" title="t">a</a>',
      ],
    ])('%s', (_name, input, expected) => {
      expect(sanitizeRichtext(input)).toBe(expected);
    });
  });

  const payloads: Array<[string, string]> = [
    ['script tag', '<p>a</p><script>alert(1)</script>'],
    ['img onerror', '<img src=x onerror=alert(1)>'],
    ['svg onload', '<svg onload=alert(1)><circle/></svg>'],
    ['javascript url', '<a href="javascript:alert(1)">x</a>'],
    ['mixed case javascript url', '<a href="JaVaScRiPt:alert(1)">x</a>'],
    ['entity encoded javascript url', '<a href="&#106;avascript:alert(1)">x</a>'],
    ['tab split javascript url', '<a href="java\tscript:alert(1)">x</a>'],
    ['data url', '<a href="data:text/html;base64,PHNjcmlwdD4=">x</a>'],
    ['vbscript url', '<a href="vbscript:msgbox(1)">x</a>'],
    ['onclick attr', '<p onclick="alert(1)">x</p>'],
    ['onmouseover on link', '<a href="https://x.dev" onmouseover="alert(1)">x</a>'],
    ['iframe', '<iframe src="https://evil.dev"></iframe>'],
    ['style tag', '<style>body{display:none}</style><p>x</p>'],
    ['style attr', '<p style="background:url(javascript:alert(1))">x</p>'],
    ['object/embed', '<object data="x"></object><embed src="x">'],
    ['form', '<form action="https://evil.dev"><input name=a></form>'],
    ['protocol relative', '<a href="//evil.dev/x">x</a>'],
    ['meta refresh', '<meta http-equiv="refresh" content="0;url=https://evil.dev">'],
    ['base tag', '<base href="https://evil.dev/">'],
  ];

  it.each(payloads)('neutralizes %s', (_name, payload) => {
    const out = sanitizeRichtext(payload).toLowerCase();
    expect(out).not.toMatch(/<script|<iframe|<style|<svg|<img|<form|<object|<embed|<meta|<base/);
    expect(out).not.toMatch(/\son\w+\s*=/);
    expect(out).not.toMatch(/javascript:|vbscript:|data:|href="\/\//);
    expect(out).not.toContain('alert(1)');
    expect(out).not.toContain('style=');
  });

  it('leaves only inert escaped text for split script tags', () => {
    const out = sanitizeRichtext('<scr<script>ipt>alert(1)</scr</script>ipt>');
    expect(out).not.toContain('<');
  });

  it('keeps text of unknown wrapper tags', () => {
    expect(sanitizeRichtext('<div><span>hi</span></div>')).toBe('hi');
  });

  describe('text colour and alignment', () => {
    it('keeps a palette colour on span, lower case out', () => {
      expect(sanitizeRichtext('<p><span style="color: #B91C1C">x</span></p>')).toBe(
        '<p><span style="color: #b91c1c">x</span></p>',
      );
      expect(sanitizeRichtext('<span style="color:#1d4ed8;">x</span>')).toBe(
        '<span style="color: #1d4ed8">x</span>',
      );
    });

    it('drops an oversized style value quickly', () => {
      const padded = `color: #b91c1c${' '.repeat(100_000)}x`;
      const started = Date.now();
      expect(sanitizeRichtext(`<p><span style="${padded}">x</span></p>`)).toBe('<p>x</p>');
      expect(sanitizeRichtext(`<p style="text-align: center${' '.repeat(100_000)}x">x</p>`)).toBe(
        '<p>x</p>',
      );
      expect(Date.now() - started).toBeLessThan(500);
    });

    it.each([
      ['named colour', '<span style="color: red">x</span>'],
      ['colour outside the palette', '<span style="color: #123456">x</span>'],
      ['extra declaration', '<span style="color: #b91c1c; background: x">x</span>'],
      ['expression', '<span style="color: expression(alert(1))">x</span>'],
      ['text-align on span', '<span style="text-align: center">x</span>'],
      ['colour on p', '<p style="color: #b91c1c">x</p>'],
    ])('drops %s but keeps the text', (_name, html) => {
      const out = sanitizeRichtext(html);
      expect(out).not.toContain('style=');
      expect(out).not.toContain('<span');
      expect(out).toContain('x');
    });

    it.each(['left', 'center', 'right', 'justify'])(
      'keeps text-align %s on p and headings',
      (v) => {
        expect(sanitizeRichtext(`<p style="text-align: ${v}">x</p>`)).toBe(
          `<p style="text-align: ${v}">x</p>`,
        );
        expect(sanitizeRichtext(`<h3 style="TEXT-ALIGN:${v.toUpperCase()}">x</h3>`)).toBe(
          `<h3 style="text-align: ${v}">x</h3>`,
        );
      },
    );

    it('drops other text-align values and extra declarations', () => {
      expect(sanitizeRichtext('<p style="text-align: start">x</p>')).toBe('<p>x</p>');
      expect(sanitizeRichtext('<p style="text-align: center; color: red">x</p>')).toBe('<p>x</p>');
    });
  });

  describe('images', () => {
    const imageOrigins = ['https://res.cloudinary.com'];
    const id = '0197f3a0-7b1c-7c3e-8a52-0123456789ab';
    const src = 'https://res.cloudinary.com/demo/image/upload/a.png';

    it('keeps src, alt and a UUID data-media-id', () => {
      expect(
        sanitizeRichtext(`<img src="${src}" alt="A" data-media-id="${id}">`, { imageOrigins }),
      ).toBe(`<img src="${src}" alt="A" data-media-id="${id}" />`);
    });

    it('drops the img when data-media-id is not a UUID (a missing one is an external image, RT-4)', () => {
      expect(sanitizeRichtext(`<img src="${src}" data-media-id="x">`, { imageOrigins })).toBe('');
    });

    it('keeps an http img from the local origin and drops a scheme or port mismatch', () => {
      const local = ['http://localhost:8080'];
      const keep = (url: string) =>
        sanitizeRichtext(`<img src="${url}" data-media-id="${id}">`, { imageOrigins: local });
      expect(keep('http://localhost:8080/api/v1/media-files/a.png')).toContain('<img');
      expect(keep('https://localhost:8080/a.png')).toBe('');
      expect(keep('http://localhost:9090/a.png')).toBe('');
    });

    it('allows nothing for an origin with another scheme', () => {
      expect(
        sanitizeRichtext(`<img src="ftp://x/a.png" data-media-id="${id}">`, {
          imageOrigins: ['ftp://x'],
        }),
      ).toBe('');
    });

    it('drops other img attributes', () => {
      const out = sanitizeRichtext(
        `<img src="${src}" data-media-id="${id}" onerror="alert(1)" width="9" style="x:y">`,
        {
          imageOrigins,
        },
      );
      expect(out).toBe(`<img src="${src}" data-media-id="${id}" />`);
    });

    it.each([
      ['another origin', 'https://evil.dev/a.png'],
      ['http', 'http://res.cloudinary.com/a.png'],
      ['javascript', 'javascript:alert(1)'],
      ['data', 'data:image/png;base64,AAAA'],
      ['protocol relative', '//res.cloudinary.com/a.png'],
      ['malformed', 'https://'],
      ['userinfo', 'https://x@res.cloudinary.com/a.png'],
      ['look-alike host', 'https://res.cloudinary.com.evil.dev/a.png'],
      ['scheme without slashes', 'https:res.cloudinary.com/a.png'],
      ['scheme with one slash', 'https:/res.cloudinary.com/a.png'],
    ])('drops the img for %s', (_name, badSrc) => {
      expect(
        sanitizeRichtext(`<p>a<img src="${badSrc}" alt="x" data-media-id="${id}"></p>`, {
          imageOrigins,
        }),
      ).toBe('<p>a</p>');
    });

    it('keeps a library image at the URL cap and drops one over it', () => {
      const atCap = `${src}?${'a'.repeat(RICHTEXT_URL_MAX_LENGTH - src.length - 1)}`;
      const keep = (url: string) =>
        sanitizeRichtext(`<img src="${url}" data-media-id="${id}">`, { imageOrigins });
      expect(atCap).toHaveLength(RICHTEXT_URL_MAX_LENGTH);
      expect(keep(atCap)).toBe(`<img src="${atCap}" data-media-id="${id}" />`);
      expect(keep(`${atCap}a`)).toBe('');
    });

    it('keeps no img without imageOrigins', () => {
      const html = `<img src="${src}" data-media-id="${id}">`;
      expect(sanitizeRichtext(html)).toBe('');
      expect(sanitizeRichtext(html, { imageOrigins: [] })).toBe('');
    });
  });

  describe('external images (RT-4)', () => {
    const id = '0197f3a0-7b1c-7c3e-8a52-0123456789ab';
    const imageOrigins = ['https://res.cloudinary.com'];

    it('keeps an https image with its alt and no other attribute', () => {
      expect(
        sanitizeRichtext('<img src="https://cdn.example/a.png" alt="A" onerror="x" width="9">'),
      ).toBe('<img src="https://cdn.example/a.png" alt="A" />');
    });

    it('cuts the alt at the media alt cap', () => {
      const out = sanitizeRichtext(
        `<img src="https://cdn.example/a.png" alt="${'a'.repeat(RICHTEXT_IMAGE_ALT_MAX_LENGTH + 5)}">`,
      );
      expect(out).toBe(
        `<img src="https://cdn.example/a.png" alt="${'a'.repeat(RICHTEXT_IMAGE_ALT_MAX_LENGTH)}" />`,
      );
    });

    it.each([
      ['http', 'http://cdn.example/a.png'],
      ['data', 'data:image/png;base64,AAAA'],
      ['javascript', 'javascript:alert(1)'],
      ['protocol relative', '//host/a.png'],
      ['credentials', 'https://user:pw@host/a.png'],
      ['scheme without slashes', 'https:host/a.png'],
      ['malformed', 'https://'],
      ['over the cap', `https://cdn.example/${'a'.repeat(RICHTEXT_URL_MAX_LENGTH - 19)}`],
    ])('drops an image with %s src', (_name, src) => {
      expect(sanitizeRichtext(`<p>a<img src="${src}"></p>`)).toBe('<p>a</p>');
    });

    it.each([
      ['lower-case scheme and host', 'https://cdn.example/a.png'],
      ['default port removed', 'https://cdn.example/a.png'],
      ['upper-case host lowered', 'https://cdn.example/a.png'],
      ['empty path as a slash', 'https://cdn.example/'],
      ['empty path with a query', 'https://cdn.example/?x=1'],
      ['punycode host', 'https://xn--bcher-kva.example/a.png'],
    ])('keeps the stored form byte for byte: %s', (_name, src) => {
      expect(sanitizeRichtext(`<img src="${src}">`)).toBe(`<img src="${src}" />`);
    });

    it.each([
      ['upper-case scheme', 'HTTPS://cdn.example/a.png'],
      ['upper-case host', 'https://CDN.EXAMPLE/a.png'],
      ['default port', 'https://cdn.example:443/a.png'],
      ['empty path', 'https://cdn.example'],
      ['empty path with a query', 'https://cdn.example?x=1'],
      ['unicode host', 'https://bücher.example/a.png'],
    ])('drops the typed form the editor normalises: %s', (_name, src) => {
      expect(sanitizeRichtext(`<p>a<img src="${src}"></p>`)).toBe('<p>a</p>');
    });

    it('keeps an image exactly at the cap', () => {
      const src = `https://cdn.example/${'a'.repeat(RICHTEXT_URL_MAX_LENGTH - 20)}`;
      expect(src).toHaveLength(RICHTEXT_URL_MAX_LENGTH);
      expect(sanitizeRichtext(`<img src="${src}">`)).toBe(`<img src="${src}" />`);
    });

    it('applies the library rule to an image with a data-media-id, so a forged external one is dropped', () => {
      expect(
        sanitizeRichtext(`<img src="https://cdn.example/a.png" data-media-id="${id}">`, {
          imageOrigins,
        }),
      ).toBe('');
    });

    it('drops a link href over the cap and keeps one within it', () => {
      const long = `https://x.dev/${'a'.repeat(RICHTEXT_URL_MAX_LENGTH)}`;
      expect(sanitizeRichtext(`<a href="${long}">a</a>`)).toBe('<a>a</a>');
      expect(sanitizeRichtext('<a href="https://x.dev/p">a</a>')).toBe(
        '<a href="https://x.dev/p">a</a>',
      );
    });
  });

  describe('galleries (RT-6)', () => {
    const imageOrigins = ['https://res.cloudinary.com'];
    const idOf = (n: number) => `0197f3a0-7b1c-7c3e-8a52-${String(n).padStart(12, '0')}`;
    const imageOf = (n: number) =>
      `<img src="https://res.cloudinary.com/i${n}.png" alt="a${n}" data-media-id="${idOf(n)}" />`;
    const galleryOf = (...inner: string[]) => `<div data-gallery="">${inner.join('')}</div>`;
    const clean = (html: string) => sanitizeRichtext(html, { imageOrigins });

    it('keeps the library images, with the attribute value emptied, and drops the rest', () => {
      const html = `<div data-gallery="x">${imageOf(1)}${imageOf(2)}text<img src="https://cdn.example/e.png" alt="e">${imageOf(3)}<script>alert(1)</script></div>`;
      expect(clean(html)).toBe(galleryOf(imageOf(1), imageOf(2), imageOf(3)));
    });

    it('keeps the first images up to the cap', () => {
      const images = Array.from({ length: RICHTEXT_GALLERY_MAX_IMAGES + 3 }, (_, n) =>
        imageOf(n + 1),
      );
      const out = clean(galleryOf(...images));
      expect(out).toBe(galleryOf(...images.slice(0, RICHTEXT_GALLERY_MAX_IMAGES)));
    });

    it.each([
      ['empty', '<div data-gallery=""></div>'],
      ['text only', '<div data-gallery="">just text</div>'],
      ['external image only', '<div data-gallery=""><img src="https://cdn.example/e.png"></div>'],
      [
        'image from a foreign origin',
        `<div data-gallery=""><img src="https://evil.test/a.png" data-media-id="${idOf(1)}"></div>`,
      ],
    ])('drops a gallery with no valid image: %s', (_name, html) => {
      expect(clean(`<p>a</p>${html}<p>b</p>`)).toBe('<p>a</p><p>b</p>');
    });

    it('unwraps a div without data-gallery and keeps its text and images', () => {
      expect(clean(`<div class="x">text ${imageOf(1)}</div>`)).toBe(`text ${imageOf(1)}`);
    });

    it('closes the tags after a plain div correctly (no fake closing tag)', () => {
      expect(clean('<div class="x">a</div><p>old</p>')).toBe('a<p>old</p>');
      expect(clean('<div>a</div><p style="text-align:center">old</p>')).toBe(
        'a<p style="text-align: center">old</p>',
      );
    });

    it('unwraps nested plain divs and keeps a gallery inside one', () => {
      expect(clean(`<div><div>x</div><p>y</p></div>`)).toBe('x<p>y</p>');
      expect(clean(`<div>t${galleryOf(imageOf(1))}</div><p>z</p>`)).toBe(
        `t${galleryOf(imageOf(1))}<p>z</p>`,
      );
    });

    it('counts a library image inside a plain div of a gallery as a direct child', () => {
      expect(
        clean(`<div data-gallery=""><div>${imageOf(1)}</div>${imageOf(2)}</div><p>z</p>`),
      ).toBe(`${galleryOf(imageOf(1), imageOf(2))}<p>z</p>`);
    });

    it('keeps no image wrapped in another tag, and removes a nested gallery with its images', () => {
      const html = galleryOf(`<p>${imageOf(1)}</p>`, imageOf(2), galleryOf(imageOf(3)), imageOf(4));
      expect(clean(html)).toBe(galleryOf(imageOf(2), imageOf(4)));
    });

    it('keeps a gallery inside a list item and keeps every gallery of the text', () => {
      expect(
        clean(`<ul><li>${galleryOf(imageOf(1))}</li></ul><p>x</p>${galleryOf(imageOf(2))}`),
      ).toBe(`<ul><li>${galleryOf(imageOf(1))}</li></ul><p>x</p>${galleryOf(imageOf(2))}`);
    });

    it('drops other attributes of the gallery div', () => {
      expect(
        clean(`<div data-gallery="" class="c" style="x:y" onclick="z">${imageOf(1)}</div>`),
      ).toBe(galleryOf(imageOf(1)));
    });
  });

  it('returns empty string for empty input', () => {
    expect(sanitizeRichtext('')).toBe('');
  });
});
