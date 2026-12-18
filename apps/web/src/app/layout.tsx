import '@/styles/global.css';

import type { ReactNode } from 'react';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { connection } from 'next/server';

import { Providers } from '@/components/layouts/AppProviders';
import { CspNonce } from '@/components/layouts/CspNonce';
import { FloatingButtons } from '@/components/layouts/FloatingButtons';
import { SiteFooter } from '@/components/layouts/SiteFooter';
import { SiteHeader } from '@/components/layouts/SiteHeader';
import { APP_ICON_PATHS } from '@/configs/Api.endpoints';
import { LAST_RESORT_TEXT } from '@/configs/LastResort.constants';
import {
  CV_PAGE_HEADER,
  NONCE_HEADER,
  PREFETCH_HEADERS,
  PREFETCH_PURPOSE_VALUE,
  TAG_MANAGER_ID_HEADER,
} from '@/configs/Security.constants';
import { allowedImageOrigins, getServerEnv } from '@/configs/Server.env';
import { ConsentGate, ConsentSettingsButton } from '@/features/consent/ConsentGate';
import { loadModuleConsent } from '@/features/consent/ModuleConsent.server';
import { shownFooterLinks } from '@/features/site-footer/Footer.graphql';
import { loadFooter } from '@/features/site-footer/Footer.server';
import { loadSiteHeader } from '@/features/site-header/SiteHeader.server';
import { DEFAULT_THEME_ATTRIBUTE, THEME_BOOT_SCRIPT } from '@/features/site-theme/SiteTheme.rules';
import { HTMLParserProvider } from '@/libs/html-parser/HTMLParser';
import { SITE_FONT_VARIABLES } from '@/libs/SiteFonts';

export async function generateMetadata(): Promise<Metadata> {
  const siteHeader = await loadSiteHeader();
  return {
    title: siteHeader?.header.appName ?? LAST_RESORT_TEXT.appName,
    icons: {
      icon: [
        { url: APP_ICON_PATHS.FAVICON, sizes: '16x16 32x32 48x48' },
        { url: APP_ICON_PATHS.ICON, type: 'image/png', sizes: '128x128' },
      ],
      apple: [{ url: APP_ICON_PATHS.APPLE_TOUCH_ICON, sizes: '180x180' }],
    },
  };
}

export default async function RootLayout({ children }: { children: ReactNode }) {
  // The CSP nonce is made per request, so every page renders per request.
  await connection();
  const requestHeaders = await headers();
  const nonce = requestHeaders.get(NONCE_HEADER);
  const { tagManagerId } = getServerEnv();
  // Defense in depth: a prefetch needs no consent gate (the proxy already overwrites the headers on it).
  const isPrefetch =
    requestHeaders.has(PREFETCH_HEADERS.ROUTER) ||
    requestHeaders.get(PREFETCH_HEADERS.PURPOSE) === PREFETCH_PURPOSE_VALUE;
  const isTagPossible =
    !isPrefetch &&
    nonce !== null &&
    tagManagerId !== undefined &&
    requestHeaders.get(TAG_MANAGER_ID_HEADER) === tagManagerId;
  const consentText = isTagPossible ? await loadModuleConsent() : null;
  return (
    <html
      lang="en"
      data-theme={DEFAULT_THEME_ATTRIBUTE}
      className={SITE_FONT_VARIABLES}
      suppressHydrationWarning
    >
      <head>
        {nonce !== null ? (
          <script nonce={nonce} dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
        ) : null}
      </head>
      <body>
        <CspNonce nonce={nonce} />
        <HTMLParserProvider imageOrigins={allowedImageOrigins()}>
          {isTagPossible && consentText !== null ? (
            <ConsentGate tagManagerId={tagManagerId} nonce={nonce} text={consentText} />
          ) : null}
          <Providers>
            <div className="flex min-h-dvh flex-col">
              <SiteHeader />
              <main className="mx-auto w-full max-w-3xl flex-1 px-4 py-8 not-print:has-data-wide-page:max-w-5xl sm:px-6 sm:py-12 print:max-w-none print:p-0">
                {children}
              </main>
              <SiteFooter
                isCvPage={requestHeaders.has(CV_PAGE_HEADER)}
                {...(isTagPossible && consentText !== null
                  ? { bottomLineEnd: <ConsentSettingsButton label={consentText.settings} /> }
                  : {})}
              />
            </div>
            <FloatingButtons links={shownFooterLinks(await loadFooter())} />
          </Providers>
        </HTMLParserProvider>
      </body>
    </html>
  );
}
