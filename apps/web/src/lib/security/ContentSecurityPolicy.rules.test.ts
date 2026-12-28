import { describe, expect, it } from 'vitest';

import { buildContentSecurityPolicy, generateNonce } from './ContentSecurityPolicy.rules';

const NONCE = 'abc123';
const build = (isDev = false) => buildContentSecurityPolicy({ nonce: NONCE, isDev });

function directive(csp: string, name: string): string {
  const found = csp.split('; ').find((d) => d.startsWith(`${name} `));
  if (found === undefined) throw new Error(`no ${name}`);
  return found;
}

describe('buildContentSecurityPolicy', () => {
  it('allows scripts by nonce and the Turnstile origin, never inline', () => {
    const script = directive(build(), 'script-src');
    expect(script).toBe(
      "script-src 'self' 'nonce-abc123' 'strict-dynamic' https://challenges.cloudflare.com",
    );
    expect(script).not.toContain('unsafe-inline');
    expect(script).not.toContain('unsafe-eval');
  });

  it('uses nonce styles with inline style attributes only', () => {
    const csp = build();
    expect(directive(csp, 'style-src')).toBe("style-src 'self' 'nonce-abc123'");
    expect(directive(csp, 'style-src-attr')).toBe("style-src-attr 'unsafe-inline'");
  });

  it('keeps connect-src to self, so the browser reaches only the BFF', () => {
    expect(directive(build(), 'connect-src')).toBe("connect-src 'self'");
  });

  it('allows Cloudinary images, the Turnstile frame and forbids framing', () => {
    const csp = build();
    expect(directive(csp, 'img-src')).toContain('https://res.cloudinary.com');
    expect(directive(csp, 'frame-src')).toBe('frame-src https://challenges.cloudflare.com');
    expect(directive(csp, 'frame-ancestors')).toBe("frame-ancestors 'none'");
    expect(directive(csp, 'object-src')).toBe("object-src 'none'");
  });

  it('adds the given image origins to img-src', () => {
    const csp = buildContentSecurityPolicy({
      nonce: 'abc123',
      isDev: false,
      imageOrigins: ['https://res.cloudinary.com', 'https://media.example.com'],
    });
    expect(directive(csp, 'img-src')).toBe(
      "img-src 'self' data: blob: https: https://res.cloudinary.com https://media.example.com",
    );
  });

  it('keeps Cloudinary only without image origins', () => {
    expect(directive(build(), 'img-src')).toBe(
      "img-src 'self' data: blob: https: https://res.cloudinary.com",
    );
  });

  it('allows https images for external richtext images and changes no other directive to do so', () => {
    const csp = build();
    expect(directive(csp, 'img-src').split(' ')).toContain('https:');
    expect(csp).not.toMatch(/(^|[ ;])http:/);
    expect(directive(csp, 'script-src').split(' ')).not.toContain('https:');
    expect(directive(csp, 'connect-src').split(' ')).not.toContain('https:');
    expect(directive(csp, 'frame-src')).toBe('frame-src https://challenges.cloudflare.com');
    expect(directive(csp, 'form-action')).toBe("form-action 'self'");
  });

  it('allows eval and websockets in development only', () => {
    const dev = build(true);
    expect(directive(dev, 'script-src')).toContain("'unsafe-eval'");
    expect(directive(dev, 'connect-src')).toContain('ws:');
    expect(build()).not.toContain('unsafe-eval');
  });
});

describe('generateNonce', () => {
  it('returns a different base64 value each call', () => {
    const a = generateNonce();
    expect(a).toMatch(/^[A-Za-z0-9+/]+=*$/);
    expect(generateNonce()).not.toBe(a);
  });

  describe('extraSources', () => {
    const extraSources = {
      'script-src': ['https://a.test', 'https://challenges.cloudflare.com'],
      'x-none': ['https://b.test'],
    };

    it('appends after the directive own sources without repeats', () => {
      const csp = buildContentSecurityPolicy({ nonce: NONCE, isDev: false, extraSources });
      expect(directive(csp, 'script-src')).toBe(
        "script-src 'self' 'nonce-abc123' 'strict-dynamic' https://challenges.cloudflare.com https://a.test",
      );
    });

    it('does not add a directive the policy lacks', () => {
      expect(
        buildContentSecurityPolicy({ nonce: NONCE, isDev: false, extraSources }),
      ).not.toContain('x-none');
    });

    it('is byte for byte the same without the option', () => {
      expect(buildContentSecurityPolicy({ nonce: NONCE, isDev: false, extraSources: {} })).toBe(
        build(),
      );
    });
  });
});
