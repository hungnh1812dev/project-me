// @vitest-environment node
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { allowedImageOrigins } from '@/config/env/Server.env';
import { SHARE_LINE_MAX_LENGTH } from '@/features/page-metadata/PageMetadata.server';

import { shareImageOf } from './ShareImage.server';

const ogMock = vi.hoisted(() => ({
  calls: [] as { element: unknown; options: Record<string, unknown> }[],
}));
vi.mock('next/og', () => ({
  ImageResponse: vi.fn<(element: unknown, options: Record<string, unknown>) => void>(
    function (element, options) {
      ogMock.calls.push({ element, options });
    },
  ),
}));
vi.mock('@/config/env/Server.env', () => ({
  allowedImageOrigins: vi.fn<typeof allowedImageOrigins>(() => ['https://res.cloudinary.com']),
}));

const PNG_BYTES = new Uint8Array([137, 80, 78, 71]);
const fetchMock = vi.fn<typeof fetch>();

/** Fonts answer as WOFF; any other address (the portrait) answers with `type`. */
function addressOf(input: Parameters<typeof fetch>[0]): string {
  if (typeof input === 'string') return input;
  return input instanceof URL ? input.href : input.url;
}

function answerWith(type: string, bytes: BodyInit = PNG_BYTES) {
  fetchMock.mockImplementation((input) => {
    const isFont = addressOf(input).endsWith('.woff');
    return Promise.resolve(
      new Response(bytes, {
        status: 200,
        headers: { 'content-type': isFont ? 'font/woff' : type },
      }),
    );
  });
}

function drawn() {
  return JSON.stringify(ogMock.calls.at(-1)?.element);
}

beforeEach(() => {
  ogMock.calls.length = 0;
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  answerWith('image/png');
});

describe('shareImageOf', () => {
  it('draws 1200 by 630 with the site faces, the title, subtitle and muted line', async () => {
    await shareImageOf({ title: 'Tran Minh Anh', subtitle: 'Senior', footnote: 'React, Next.js' });
    const { options } = ogMock.calls[0]!;
    expect(options).toMatchObject({ width: 1200, height: 630 });
    const names = (options.fonts as { name: string }[]).map((font) => font.name);
    expect(new Set(names)).toEqual(new Set(['Archivo', 'Space Grotesk']));
    expect(drawn()).toContain('Tran Minh Anh');
    expect(drawn()).toContain('Senior');
    expect(drawn()).toContain('React, Next.js');
  });

  it('names a cache header so a repeated request does not redraw the picture', async () => {
    await shareImageOf({ title: 'T' });
    expect(ogMock.calls[0]!.options.headers).toEqual({
      'Cache-Control': 'public, max-age=300, s-maxage=300',
    });
  });

  it('cuts an over-long title, subtitle and muted line before drawing', async () => {
    const long = 'x'.repeat(3000);
    await shareImageOf({ title: long, subtitle: long, footnote: long });
    expect(drawn()).not.toContain('x'.repeat(SHARE_LINE_MAX_LENGTH + 1));
    expect(drawn()).toContain('…');
  });

  it('draws the portrait from an allowed image origin as a data address', async () => {
    await shareImageOf({ title: 'T', portraitUrl: 'https://res.cloudinary.com/x/me.png' });
    expect(drawn()).toContain('data:image/png;base64,');
  });

  it('refuses to follow a redirect when it fetches the portrait', async () => {
    await shareImageOf({ title: 'T', portraitUrl: 'https://res.cloudinary.com/x/me.png' });
    const portraitCall = fetchMock.mock.calls.find(([input]) =>
      addressOf(input).includes('me.png'),
    );
    expect(portraitCall?.[1]?.redirect).toBe('error');
  });

  it.each([
    ['an origin that is not allowed', 'https://evil.example/me.png', 'image/png'],
    ['a type satori cannot draw', 'https://res.cloudinary.com/x/me.webp', 'image/webp'],
  ])('draws without the portrait for %s', async (_reason, url, type) => {
    answerWith(type);
    await shareImageOf({ title: 'T', portraitUrl: url });
    expect(drawn()).not.toContain('data:image');
  });

  it('draws without the portrait when it cannot be read', async () => {
    fetchMock.mockImplementation((input) =>
      addressOf(input).includes('me.png')
        ? Promise.reject(new Error('timeout'))
        : Promise.resolve(new Response(PNG_BYTES)),
    );
    await shareImageOf({ title: 'T', portraitUrl: 'https://res.cloudinary.com/x/me.png' });
    expect(drawn()).not.toContain('data:image');
  });
});
