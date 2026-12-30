import 'server-only';

import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

import { ImageResponse } from 'next/og';

import { allowedImageOrigins } from '@/config/env/Server.env';
import {
  cappedTextOf,
  SHARE_IMAGE_SIZE,
  SHARE_LINE_MAX_LENGTH,
} from '@/features/page-metadata/PageMetadata.server';
import { hasText } from '@/lib/text/TextTemplate.rules';

/** The picture is drawn outside the page, so the site's CSS variables do not reach it; these mirror its light theme. */
const SHARE_COLORS = {
  background: 'rgb(250, 251, 252)',
  foreground: 'rgb(11, 21, 39)',
  muted: 'rgb(74, 85, 104)',
  portraitPanel: 'rgb(233, 237, 245)',
} as const;

const SHARE_IMAGE_CACHE_SECONDS = 300;
/** Browsers, crawlers and a CDN reuse the drawn picture for a few minutes instead of redrawing it on each request. */
const SHARE_IMAGE_CACHE_CONTROL = `public, max-age=${SHARE_IMAGE_CACHE_SECONDS}, s-maxage=${SHARE_IMAGE_CACHE_SECONDS}`;

const PORTRAIT_SIZE = { width: 344, height: 430 } as const;
const PORTRAIT_FETCH_TIMEOUT_MS = 3000;
const PORTRAIT_BYTES_MAX = 2_000_000;
const PORTRAIT_TYPES: readonly string[] = ['image/png', 'image/jpeg'];

/** The site's faces (display and body), one file per script: the picture draws what the page does, Vietnamese included. */
// Literal `new URL(..., import.meta.url)` so the bundler traces each file into the standalone build.
const FONT_FILES = [
  {
    name: 'Archivo',
    weight: 800,
    url: new URL('../../assets/fonts/share-image/archivo-latin-800-normal.woff', import.meta.url),
  },
  {
    name: 'Archivo',
    weight: 800,
    url: new URL(
      '../../assets/fonts/share-image/archivo-latin-ext-800-normal.woff',
      import.meta.url,
    ),
  },
  {
    name: 'Archivo',
    weight: 800,
    url: new URL(
      '../../assets/fonts/share-image/archivo-vietnamese-800-normal.woff',
      import.meta.url,
    ),
  },
  {
    name: 'Space Grotesk',
    weight: 500,
    url: new URL(
      '../../assets/fonts/share-image/space-grotesk-latin-500-normal.woff',
      import.meta.url,
    ),
  },
  {
    name: 'Space Grotesk',
    weight: 500,
    url: new URL(
      '../../assets/fonts/share-image/space-grotesk-latin-ext-500-normal.woff',
      import.meta.url,
    ),
  },
  {
    name: 'Space Grotesk',
    weight: 500,
    url: new URL(
      '../../assets/fonts/share-image/space-grotesk-vietnamese-500-normal.woff',
      import.meta.url,
    ),
  },
] as const;

let fontsPromise:
  Promise<{ name: string; weight: 800 | 500; style: 'normal'; data: Buffer }[]> | undefined;

function loadFonts() {
  fontsPromise ??= Promise.all(
    FONT_FILES.map(async ({ name, weight, url }) => ({
      name,
      weight,
      style: 'normal' as const,
      data: await readFile(fileURLToPath(url)),
    })),
  );
  return fontsPromise;
}

/**
 * The portrait as a data address, or `null` when it is not on an allowed image origin, is not a
 * PNG or JPEG, is too large or cannot be read in time: the picture is then drawn without it.
 */
async function portraitDataUrlOf(address: string | null | undefined): Promise<string | null> {
  if (!hasText(address)) return null;
  try {
    const { origin } = new URL(address);
    if (!allowedImageOrigins().includes(origin)) return null;
    const response = await fetch(address, {
      redirect: 'error',
      signal: AbortSignal.timeout(PORTRAIT_FETCH_TIMEOUT_MS),
    });
    const type = response.headers.get('content-type')?.split(';')[0]?.trim() ?? '';
    if (!response.ok || !PORTRAIT_TYPES.includes(type)) return null;
    const bytes = await response.arrayBuffer();
    if (bytes.byteLength > PORTRAIT_BYTES_MAX) return null;
    return `data:${type};base64,${Buffer.from(bytes).toString('base64')}`;
  } catch {
    return null;
  }
}

export interface ShareImageInput {
  title: string | null;
  subtitle?: string | null;
  footnote?: string | null;
  portraitUrl?: string | null;
}

/** The 1200 by 630 share picture (AM-19): the title large, a subtitle, a muted line and, when there is one, the portrait. */
export async function shareImageOf(input: ShareImageInput): Promise<ImageResponse> {
  const [fonts, portrait] = await Promise.all([loadFonts(), portraitDataUrlOf(input.portraitUrl)]);
  return new ImageResponse(
    <div
      style={{
        display: 'flex',
        width: '100%',
        height: '100%',
        padding: '72px',
        gap: '56px',
        alignItems: 'stretch',
        background: SHARE_COLORS.background,
        color: SHARE_COLORS.foreground,
        fontFamily: 'Space Grotesk',
      }}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          flex: 1,
          justifyContent: 'space-between',
        }}
      >
        <div style={{ display: 'flex', flexDirection: 'column', gap: '28px' }}>
          {hasText(input.title) ? (
            <div
              style={{
                display: 'flex',
                fontFamily: 'Archivo',
                fontWeight: 800,
                fontSize: 92,
                lineHeight: 0.98,
                letterSpacing: '-0.03em',
              }}
            >
              {cappedTextOf(input.title, SHARE_LINE_MAX_LENGTH)}
            </div>
          ) : null}
          {hasText(input.subtitle) ? (
            <div
              style={{
                display: 'flex',
                fontFamily: 'Archivo',
                fontWeight: 800,
                fontSize: 36,
                lineHeight: 1.2,
              }}
            >
              {cappedTextOf(input.subtitle, SHARE_LINE_MAX_LENGTH)}
            </div>
          ) : null}
        </div>
        {hasText(input.footnote) ? (
          <div style={{ display: 'flex', fontSize: 32, color: SHARE_COLORS.muted }}>
            {cappedTextOf(input.footnote, SHARE_LINE_MAX_LENGTH)}
          </div>
        ) : null}
      </div>
      {portrait !== null ? (
        <div
          style={{
            display: 'flex',
            width: PORTRAIT_SIZE.width,
            height: PORTRAIT_SIZE.height,
            borderRadius: 24,
            backgroundColor: SHARE_COLORS.portraitPanel,
            backgroundImage: `url(${portrait})`,
            backgroundSize: 'cover',
            backgroundPosition: 'center',
          }}
        />
      ) : null}
    </div>,
    { ...SHARE_IMAGE_SIZE, fonts, headers: { 'Cache-Control': SHARE_IMAGE_CACHE_CONTROL } },
  );
}
