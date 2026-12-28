import { CLOUDINARY_IMAGE_ORIGIN } from '@/config/security/Security.constants';

import { hasHtmlText } from './HTMLParser.server';

vi.mock('@/config/env/Server.env', () => ({
  allowedImageOrigins: () => [CLOUDINARY_IMAGE_ORIGIN],
}));

describe('hasHtmlText', () => {
  it.each(['<p>Hi</p>', 'plain', '<a href="https://example.com">x</a>'])('is true for %j', (c) => {
    expect(hasHtmlText(c)).toBe(true);
  });

  it('counts an external image as content', () => {
    expect(hasHtmlText('<img src="https://cdn.example/a.png" alt="a">')).toBe(true);
  });

  it.each([undefined, null, '', '   ', '<script>alert(1)</script>'])('is false for %j', (c) => {
    expect(hasHtmlText(c)).toBe(false);
  });
});
