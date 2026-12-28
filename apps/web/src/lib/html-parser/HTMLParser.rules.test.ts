import {
  CLOUDINARY_IMAGE_ORIGIN,
  RICHTEXT_IMAGE_ALT_MAX_LENGTH,
  RICHTEXT_URL_MAX_LENGTH,
} from '@/config/security/Security.constants';

import { sanitizeHtml } from './HTMLParser.rules';

const sanitize = (html: string) => sanitizeHtml(html, [CLOUDINARY_IMAGE_ORIGIN]);

describe('HTML sanitizer', () => {
  it('drops script together with its text', () => {
    expect(sanitize('<p>hi</p><script>alert(1)</script>')).toBe('<p>hi</p>');
  });

  it('drops event handler attributes', () => {
    expect(sanitize('<p onclick="x()">a</p><img src=x onerror="y()">')).toBe('<p>a</p>');
  });

  it('drops javascript: and data: links but keeps the link text', () => {
    expect(sanitize('<a href="javascript:alert(1)">go</a>')).toBe('<a>go</a>');
    expect(sanitize('<a href="data:text/html,x">go</a>')).toBe('<a>go</a>');
  });

  it('drops protocol-relative links', () => {
    expect(sanitize('<a href="//evil.example">go</a>')).toBe('<a>go</a>');
  });

  it.each(['/\\evil.example', '\\\\evil.example', '\\/evil.example', '/\t/evil.example'])(
    'drops the host-changing link %j',
    (href) => {
      expect(sanitize(`<a href="${href}">go</a>`)).toBe('<a>go</a>');
    },
  );

  it('drops the text of textarea and option', () => {
    expect(sanitize('<textarea>t</textarea><option>o</option><p>ok</p>')).toBe('<p>ok</p>');
  });

  it('keeps the allowed tags and safe links', () => {
    const html =
      '<h2>T</h2><p><strong>a</strong> <em>b</em> <a href="https://example.com" title="t">c</a></p><ul><li>x</li></ul><a href="mailto:a@example.com">m</a>';
    expect(sanitize(html)).toBe(html);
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
      expect(sanitize(input)).toBe(expected);
    });
  });

  it('drops tags outside the list but keeps their text', () => {
    expect(sanitize('<div><span>a</span><iframe src="x"></iframe></div>')).toBe('a');
  });

  describe('text colour and alignment', () => {
    it('keeps a palette colour on span, lower case out', () => {
      expect(sanitize('<p><span style="color: #B91C1C">x</span></p>')).toBe(
        '<p><span style="color: #b91c1c">x</span></p>',
      );
      expect(sanitize('<span style="color:#1d4ed8;">x</span>')).toBe(
        '<span style="color: #1d4ed8">x</span>',
      );
    });

    it.each([
      'color: red',
      'color: #123456',
      'color: #b91c1c; background: url(x)',
      'background: red',
      'color: #b91c1c; position: fixed',
      '',
    ])('unwraps a span with style %j and keeps its text', (style) => {
      expect(sanitize(`<p><span style="${style}">x</span></p>`)).toBe('<p>x</p>');
    });

    it('drops an oversized style value', () => {
      const style = `color: #b91c1c;${' '.repeat(5000)}`;
      expect(sanitize(`<span style="${style}">x</span>`)).toBe('x');
    });

    it.each(['left', 'center', 'right', 'justify'])('keeps text-align %s on p and h1-h6', (a) => {
      expect(sanitize(`<p style="text-align: ${a}">x</p>`)).toBe(
        `<p style="text-align: ${a}">x</p>`,
      );
      expect(sanitize(`<h3 style="text-align:${a};">x</h3>`)).toBe(
        `<h3 style="text-align: ${a}">x</h3>`,
      );
    });

    it('drops other text-align values, extra declarations and style on other tags', () => {
      expect(sanitize('<p style="text-align: start">x</p>')).toBe('<p>x</p>');
      expect(sanitize('<p style="text-align: center; color: red">x</p>')).toBe('<p>x</p>');
      expect(sanitize('<p style="color: #b91c1c">x</p>')).toBe('<p>x</p>');
      expect(sanitize('<strong style="text-align: left">x</strong>')).toBe('<strong>x</strong>');
      expect(sanitize('<a href="https://example.com" style="color: #b91c1c">x</a>')).toBe(
        '<a href="https://example.com">x</a>',
      );
    });
  });

  describe('external images (RT-4)', () => {
    const id = '0197f3a0-7b1c-7c3e-8a52-0123456789ab';

    it('keeps an https image with its alt and no other attribute', () => {
      expect(sanitize('<img src="https://cdn.example/a.png" alt="A" onerror="x" width="9">')).toBe(
        '<img src="https://cdn.example/a.png" alt="A">',
      );
    });

    it('cuts the alt at the media alt cap', () => {
      const out = sanitize(
        `<img src="https://cdn.example/a.png" alt="${'a'.repeat(RICHTEXT_IMAGE_ALT_MAX_LENGTH + 5)}">`,
      );
      expect(out).toBe(
        `<img src="https://cdn.example/a.png" alt="${'a'.repeat(RICHTEXT_IMAGE_ALT_MAX_LENGTH)}">`,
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
      expect(sanitize(`<p>a<img src="${src}"></p>`)).toBe('<p>a</p>');
    });

    it.each([
      ['lower-case scheme and host', 'https://cdn.example/a.png'],
      ['default port removed', 'https://cdn.example/a.png'],
      ['upper-case host lowered', 'https://cdn.example/a.png'],
      ['empty path as a slash', 'https://cdn.example/'],
      ['empty path with a query', 'https://cdn.example/?x=1'],
      ['punycode host', 'https://xn--bcher-kva.example/a.png'],
    ])('keeps the stored form byte for byte: %s', (_name, src) => {
      expect(sanitize(`<img src="${src}">`)).toBe(`<img src="${src}">`);
    });

    it.each([
      ['upper-case scheme', 'HTTPS://cdn.example/a.png'],
      ['upper-case host', 'https://CDN.EXAMPLE/a.png'],
      ['default port', 'https://cdn.example:443/a.png'],
      ['empty path', 'https://cdn.example'],
      ['empty path with a query', 'https://cdn.example?x=1'],
      ['unicode host', 'https://bücher.example/a.png'],
    ])('drops the typed form the editor normalises: %s', (_name, src) => {
      expect(sanitize(`<p>a<img src="${src}"></p>`)).toBe('<p>a</p>');
    });

    it('keeps an image exactly at the cap', () => {
      const src = `https://cdn.example/${'a'.repeat(RICHTEXT_URL_MAX_LENGTH - 20)}`;
      expect(src).toHaveLength(RICHTEXT_URL_MAX_LENGTH);
      expect(sanitize(`<img src="${src}">`)).toBe(`<img src="${src}">`);
    });

    it('applies the library rule to an image with a data-media-id, so a forged external one is dropped', () => {
      expect(sanitize(`<img src="https://cdn.example/a.png" data-media-id="${id}">`)).toBe('');
    });

    it('drops a link href over the cap and keeps one within it', () => {
      const long = `https://x.dev/${'a'.repeat(RICHTEXT_URL_MAX_LENGTH)}`;
      expect(sanitize(`<a href="${long}">a</a>`)).toBe('<a>a</a>');
      expect(sanitize('<a href="https://x.dev/p">a</a>')).toBe('<a href="https://x.dev/p">a</a>');
    });
  });

  describe('images', () => {
    const id = '0197f3a0-7b1c-7c3e-8a52-0123456789ab';
    const src = 'https://res.cloudinary.com/demo/image/upload/a.png';

    it('keeps src, alt and a UUID data-media-id', () => {
      const html = `<img src="${src}" alt="A" data-media-id="${id}">`;
      expect(sanitize(html)).toBe(html);
    });

    it('keeps an img without alt and lower-cases the id', () => {
      expect(sanitize(`<img src="${src}" data-media-id="${id.toUpperCase()}">`)).toBe(
        `<img src="${src}" data-media-id="${id}">`,
      );
    });

    it('drops the img when data-media-id is not a UUID (a missing one is an external image, RT-4)', () => {
      expect(sanitize(`<p>a<img src="${src}" data-media-id="x"></p>`)).toBe('<p>a</p>');
    });

    it('drops other img attributes', () => {
      expect(
        sanitize(
          `<img src="${src}" data-media-id="${id}" onerror="alert(1)" width="9" style="x:y" srcset="x">`,
        ),
      ).toBe(`<img src="${src}" data-media-id="${id}">`);
    });

    it.each([
      ['another origin', 'https://evil.dev/a.png'],
      ['http', 'http://res.cloudinary.com/a.png'],
      ['another port', 'https://res.cloudinary.com:8443/a.png'],
      ['javascript', 'javascript:alert(1)'],
      ['data', 'data:image/png;base64,AAAA'],
      ['protocol relative', '//res.cloudinary.com/a.png'],
      ['malformed', 'https://'],
      ['scheme without slashes', 'https:res.cloudinary.com/a.png'],
      ['scheme with one slash', 'https:/res.cloudinary.com/a.png'],
      ['userinfo', 'https://x@res.cloudinary.com/a.png'],
      ['look-alike host', 'https://res.cloudinary.com.evil.dev/a.png'],
    ])('drops the img for %s', (_case, badSrc) => {
      expect(sanitize(`<p>a<img src="${badSrc}" alt="x" data-media-id="${id}"></p>`)).toBe(
        '<p>a</p>',
      );
    });

    it('does not let a dropped span or img change later elements', () => {
      expect(sanitize('<div>a</div><span style="color:red">b</span><section>c</section>')).toBe(
        'abc',
      );
    });
  });
});

describe('HTML images on the media origin', () => {
  const id = '0197f3a0-7b1c-7c3e-8a52-0123456789ab';
  const mediaOrigin = 'https://media.example.com';
  const imageOn = (origin: string) => `<img src="${origin}/a.png" data-media-id="${id}">`;
  const sanitizeWith = (imageOrigins: readonly string[], html: string) =>
    sanitizeHtml(html, imageOrigins);
  const both = [CLOUDINARY_IMAGE_ORIGIN, mediaOrigin];

  it('keeps an image on the media origin and on Cloudinary when both are allowed', () => {
    expect(sanitizeWith(both, imageOn(mediaOrigin))).toBe(imageOn(mediaOrigin));
    expect(sanitizeWith(both, imageOn(CLOUDINARY_IMAGE_ORIGIN))).toBe(
      imageOn(CLOUDINARY_IMAGE_ORIGIN),
    );
  });

  it('drops the media image when the origin is not allowed (key unset)', () => {
    expect(sanitizeWith([], imageOn(mediaOrigin))).toBe('');
    expect(sanitizeWith([CLOUDINARY_IMAGE_ORIGIN], imageOn(mediaOrigin))).toBe('');
  });

  it('does not keep one call origins for the next call', () => {
    expect(sanitizeWith(both, imageOn(mediaOrigin))).toBe(imageOn(mediaOrigin));
    expect(sanitizeWith([CLOUDINARY_IMAGE_ORIGIN], imageOn(mediaOrigin))).toBe('');
  });

  it.each([
    ['another origin', 'https://evil.dev/a.png'],
    ['http', 'http://media.example.com/a.png'],
    ['another port', 'https://media.example.com:8443/a.png'],
    ['protocol relative', '//media.example.com/a.png'],
    ['scheme without slashes', 'https:media.example.com/a.png'],
    ['scheme with one slash', 'https:/media.example.com/a.png'],
    ['userinfo', 'https://x@media.example.com/a.png'],
    ['look-alike host', 'https://media.example.com.evil.dev/a.png'],
  ])('still drops an image for %s', (_case, badSrc) => {
    expect(sanitizeWith(both, `<img src="${badSrc}" data-media-id="${id}">`)).toBe('');
  });
});
