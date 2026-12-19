import { createRequire } from 'node:module';

import { NextRequest } from 'next/server';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { config, proxy } from './proxy';

const env = vi.hoisted(() => ({ tagManagerId: undefined as string | undefined }));

vi.mock('./config/env/Server.env', () => ({
  allowedImageOrigins: () => ['https://res.cloudinary.com'],
  getServerEnv: () => ({ tagManagerId: env.tagManagerId }),
}));

const TAG_ID = 'GTM-WQG2FLQK';
const GTM = 'https://www.googletagmanager.com';

function cspFor(path: string): string {
  const response = proxy(new NextRequest(`http://localhost${path}`));
  return response.headers.get('content-security-policy') ?? '';
}

describe('proxy', () => {
  beforeEach(() => {
    env.tagManagerId = undefined;
  });

  it('sets a CSP carrying a fresh nonce on the response and the forwarded request', () => {
    const first = proxy(new NextRequest('http://localhost/'));
    const second = proxy(new NextRequest('http://localhost/'));
    const csp = first.headers.get('content-security-policy') ?? '';
    const nonce = /'nonce-([^']+)'/.exec(csp)?.[1];
    expect(nonce).toBeTruthy();
    expect(first.headers.get('x-middleware-request-x-nonce')).toBe(nonce);
    expect(first.headers.get('x-middleware-request-content-security-policy')).toBe(csp);
    expect(second.headers.get('content-security-policy')).not.toBe(csp);
  });

  it('runs on prefetches too, so a visitor never supplies the nonce or tag manager ID headers', () => {
    expect(config.matcher[0]).not.toHaveProperty('missing');
  });

  it('skips the crawler files, the app icons and the health routes and keeps pages and unknown paths', () => {
    const source = config.matcher[0]?.source ?? '';
    const matches = new RegExp(`^${source}$`);
    for (const skipped of [
      '/robots.txt',
      '/sitemap.xml',
      '/favicon.ico',
      '/icon.png',
      '/apple-touch-icon.png',
      '/health',
      '/health/live',
      '/health/ready',
    ]) {
      expect(matches.test(skipped)).toBe(false);
    }
    for (const kept of [
      '/',
      '/status',
      '/cv',
      '/no-such-page',
      '/robots.txt/x',
      '/health/x',
      '/health/other',
      '/health/live/x',
      '/healthz',
      '/icons',
      '/icon.png.html',
      '/x/icon.png',
    ]) {
      expect(matches.test(kept)).toBe(true);
    }
  });

  it('passes Next.js matcher validation (no capturing groups)', () => {
    const { getMiddlewareMatchers } = createRequire(import.meta.url)(
      'next/dist/build/analysis/get-page-static-info',
    ) as {
      getMiddlewareMatchers: (matcher: unknown, nextConfig: object) => { regexp: string }[];
    };
    expect(() => getMiddlewareMatchers(config.matcher, {})).not.toThrow();
  });

  describe('CV page marker (Q-WDS9)', () => {
    const marker = (path: string, headers: Record<string, string> = {}) =>
      proxy(new NextRequest(`http://localhost${path}`, { headers })).headers.get(
        'x-middleware-request-x-cv-page',
      );

    it.each(['/cv', '/cv/b/x'])('sets the marker on %s', (path) => {
      expect(marker(path)).toBe('1');
    });

    it('leaves it off other paths and removes a visitor-sent one', () => {
      expect(marker('/status', { 'x-cv-page': '1' })).toBeNull();
      expect(marker('/cvx')).toBeNull();
    });
  });

  describe('tag manager (PS-14)', () => {
    it('leaves the CSP free of Google sources while the key is unset', () => {
      for (const path of ['/', '/cv/b/x']) expect(cspFor(path)).not.toContain('google');
    });

    it.each(['/', '/status', '/no-such-page', '/cvx'])('adds the sources on %s', (path) => {
      env.tagManagerId = TAG_ID;
      const csp = cspFor(path);
      expect(csp).toContain(`script-src 'self'`);
      expect(csp).toContain(`${GTM}`);
      expect(csp).toContain('https://*.analytics.google.com');
      expect(csp).toContain('https://challenges.cloudflare.com');
      expect(csp).not.toContain('unsafe-eval');
      expect(csp).not.toMatch(/frame-src[^;]*google/);
    });

    it.each(['/cv', '/cv/x', '/cv/b/x'])('adds nothing on %s', (path) => {
      env.tagManagerId = TAG_ID;
      expect(cspFor(path)).not.toContain('google');
    });

    it('forwards the env id and replaces a visitor-sent one', () => {
      env.tagManagerId = TAG_ID;
      const response = proxy(
        new NextRequest('http://localhost/', { headers: { 'x-tag-manager-id': 'GTM-EVIL1234' } }),
      );
      expect(response.headers.get('x-middleware-request-x-tag-manager-id')).toBe(TAG_ID);
    });

    it('removes a visitor-sent id when the tag is off', () => {
      const headers = { 'x-tag-manager-id': 'GTM-EVIL1234' };
      const off = proxy(new NextRequest('http://localhost/', { headers }));
      expect(off.headers.get('x-middleware-request-x-tag-manager-id')).toBeNull();
      env.tagManagerId = TAG_ID;
      const onCv = proxy(new NextRequest('http://localhost/cv/b/x', { headers }));
      expect(onCv.headers.get('x-middleware-request-x-tag-manager-id')).toBeNull();
    });
  });
});
