import { readFileSync } from 'node:fs';
import path from 'node:path';

import { renderToStaticMarkup } from 'react-dom/server';
import { render, screen } from '@testing-library/react';

import { SITE_HEADER_MOCK } from '../apis/server/graphql/mocks/SiteHeader.mock';
import { LAST_RESORT_TEXT } from '../config/fallback/LastResort.constants';
import { loadModuleConsent } from '../features/consent/ModuleConsent.server';
import { loadFooter } from '../features/site-footer/Footer.server';
import { loadSiteHeader } from '../features/site-header/SiteHeader.server';
import { THEME_BOOT_SCRIPT } from '../features/site-theme/SiteTheme.rules';
import RootLayout, { generateMetadata } from './layout';

const requestHeaders = vi.hoisted(() => ({ current: new Headers() }));
vi.mock('next/headers', () => ({ headers: () => Promise.resolve(requestHeaders.current) }));
// The faces load once when the layout module is imported, so the options are kept in a plain record the mock reset leaves alone.
const fontOptions = vi.hoisted((): Record<string, unknown> => ({}));
vi.mock('next/font/google', () => {
  const face = (name: string) => (options: unknown) => {
    fontOptions[name] = options;
    return { variable: `face-${name}` };
  };
  return {
    Archivo: face('display'),
    Space_Grotesk: face('body'),
    JetBrains_Mono: face('mono'),
  };
});
vi.mock('next/font/local', () => ({
  default: (options: unknown) => {
    fontOptions.print = options;
    return { variable: 'face-print' };
  },
}));
vi.mock('next/server', () => ({ connection: () => Promise.resolve() }));
vi.mock('next/navigation', () => ({ usePathname: () => '/' }));
vi.mock('../features/site-header/SiteHeader.server', () => ({
  loadSiteHeader: vi.fn<typeof loadSiteHeader>(),
}));
vi.mock('../components/layouts/header/SiteHeader', () => ({
  SiteHeader: () => <header>header</header>,
}));
vi.mock('../components/layouts/footer/FloatingButtons', () => ({
  FloatingButtons: ({ links }: { links: { label: string }[] }) => (
    <aside data-testid="floating">{links.map((link) => link.label).join(',')}</aside>
  ),
}));
vi.mock('../features/site-footer/Footer.server', () => ({
  loadFooter: vi.fn<typeof loadFooter>(),
}));
const footerProps = vi.hoisted(() => ({ current: null as { isCvPage?: boolean } | null }));
vi.mock('../components/layouts/footer/SiteFooter', () => ({
  SiteFooter: (props: { isCvPage?: boolean }) => {
    footerProps.current = props;
    return <footer>footer</footer>;
  },
}));
const serverEnv = vi.hoisted(() => ({ id: undefined as string | undefined }));
const providersRendered = vi.fn<() => void>();
vi.mock('../components/layouts/shell/AppProviders', () => ({
  Providers: ({ children }: { children: React.ReactNode }) => {
    providersRendered();
    return <>{children}</>;
  },
}));
vi.mock('../features/consent/ModuleConsent.server', () => ({
  loadModuleConsent: vi.fn<typeof loadModuleConsent>(),
}));
vi.mock('../features/consent/ConsentGate', () => ({
  ConsentGate: (props: { tagManagerId: string; nonce: string | null }) => (
    <aside data-testid="consent-gate" data-id={props.tagManagerId} data-nonce={props.nonce} />
  ),
  ConsentSettingsButton: (props: { label: string }) => (
    <button type="button" data-testid="consent-settings">
      {props.label}
    </button>
  ),
}));
vi.mock('../config/env/Server.env', () => ({
  getServerEnv: () => ({ tagManagerId: serverEnv.id, webOrigin: 'https://domain.example' }),
  allowedImageOrigins: () => [],
}));
vi.mock('../components/layouts/shell/CspNonce', () => ({ CspNonce: () => null }));

describe('RootLayout', () => {
  beforeEach(() => {
    requestHeaders.current = new Headers();
    serverEnv.id = undefined;
    vi.mocked(loadModuleConsent).mockReset();
  });

  describe('CV page marker (Q-WDS9)', () => {
    it.each([
      ['set', true],
      ['absent', false],
    ])('passes isCvPage to the footer when the header is %s', async (_n, isSet) => {
      footerProps.current = null;
      requestHeaders.current = isSet ? new Headers({ 'x-cv-page': '1' }) : new Headers();
      render(await RootLayout({ children: <p>page</p> }), { container: document.documentElement });
      expect(footerProps.current).toEqual({ isCvPage: isSet });
    });
  });

  describe('consent gate', () => {
    const TEXT = { message: 'm', accept: 'a', reject: 'r', settings: 's' } as Awaited<
      ReturnType<typeof loadModuleConsent>
    >;
    const withTag = (header: string | null, nonce: string | null) => {
      const headers = new Headers();
      if (header !== null) headers.set('x-tag-manager-id', header);
      if (nonce !== null) headers.set('x-nonce', nonce);
      requestHeaders.current = headers;
    };
    const renderLayout = async () =>
      render(await RootLayout({ children: <p>page</p> }), { container: document.documentElement });

    it('renders the gate inside body with the env ID and the nonce', async () => {
      serverEnv.id = 'GTM-TEST1234';
      withTag('GTM-TEST1234', 'n0nce');
      vi.mocked(loadModuleConsent).mockResolvedValue(TEXT);
      await renderLayout();
      const gate = screen.getByTestId('consent-gate');
      expect(gate.parentElement).toBe(document.body);
      expect(gate).toHaveAttribute('data-id', 'GTM-TEST1234');
      expect(gate).toHaveAttribute('data-nonce', 'n0nce');
    });

    it('gives the footer the settings button where the gate renders, and nothing as a direct body child but the allowed ones', async () => {
      serverEnv.id = 'GTM-TEST1234';
      withTag('GTM-TEST1234', 'n0nce');
      vi.mocked(loadModuleConsent).mockResolvedValue(TEXT);
      footerProps.current = null;
      await renderLayout();
      expect(footerProps.current).toHaveProperty('bottomLineEnd');
      const wrapper = screen.getByRole('main').parentElement;
      for (const child of Array.from(document.body.children)) {
        const isAllowed =
          child === wrapper ||
          child === screen.getByTestId('consent-gate') ||
          child.tagName === 'SCRIPT' ||
          child.getAttribute('data-testid') === 'floating';
        expect(isAllowed).toBe(true);
      }
    });

    it('gives the footer no settings button where the gate does not render', async () => {
      withTag(null, 'n0nce');
      footerProps.current = null;
      await renderLayout();
      expect(footerProps.current).not.toHaveProperty('bottomLineEnd');
    });

    it('renders no gate when the consent text did not load', async () => {
      serverEnv.id = 'GTM-TEST1234';
      withTag('GTM-TEST1234', 'n0nce');
      vi.mocked(loadModuleConsent).mockResolvedValue(null);
      await renderLayout();
      expect(screen.queryByTestId('consent-gate')).toBeNull();
    });

    it.each([
      ['the header is absent', 'GTM-TEST1234', null, 'n0nce'],
      ['the header names another ID', 'GTM-TEST1234', 'GTM-OTHER999', 'n0nce'],
      ['the key is unset', undefined, 'GTM-TEST1234', 'n0nce'],
    ])('renders no gate and runs no consent query when %s', async (_name, envId, header, nonce) => {
      serverEnv.id = envId;
      withTag(header, nonce);
      await renderLayout();
      expect(screen.queryByTestId('consent-gate')).toBeNull();
      expect(loadModuleConsent).not.toHaveBeenCalled();
    });

    it.each([
      ['next-router-prefetch', '1'],
      ['purpose', 'prefetch'],
    ])(
      'renders no gate on a request flagged by %s, even with matching headers',
      async (key, value) => {
        serverEnv.id = 'GTM-TEST1234';
        withTag('GTM-TEST1234', 'n0nce');
        requestHeaders.current.set(key, value);
        vi.mocked(loadModuleConsent).mockResolvedValue(TEXT);
        await renderLayout();
        expect(screen.queryByTestId('consent-gate')).toBeNull();
        expect(loadModuleConsent).not.toHaveBeenCalled();
      },
    );

    it('renders no gate when the nonce is absent', async () => {
      serverEnv.id = 'GTM-TEST1234';
      withTag('GTM-TEST1234', null);
      await renderLayout();
      expect(screen.queryByTestId('consent-gate')).toBeNull();
    });
  });

  it('holds no container ID literal in its source', () => {
    expect(readFileSync(path.join(import.meta.dirname, 'layout.tsx'), 'utf8')).not.toMatch(
      /GTM-|googletagmanager|third-parties/i,
    );
  });

  it('renders the header and the page inside the providers', async () => {
    render(await RootLayout({ children: <p>page</p> }), { container: document.documentElement });
    expect(screen.getByText('header')).toBeVisible();
    expect(screen.getByRole('main')).toHaveTextContent('page');
    expect(providersRendered).toHaveBeenCalled();
  });

  it('puts the footer after main inside the column wrapper that fills the viewport', async () => {
    render(await RootLayout({ children: <p>page</p> }), { container: document.documentElement });
    const main = screen.getByRole('main');
    expect(main.nextElementSibling).toBe(screen.getByText('footer'));
    expect(main.parentElement).toHaveClass('flex', 'min-h-dvh', 'flex-col');
    expect(main).toHaveClass('w-full', 'flex-1');
  });

  it('gives the floating buttons the shown footer links, after the wrapper inside the providers', async () => {
    vi.mocked(loadFooter).mockResolvedValue({
      description: null,
      linksTitle: null,
      copyright: null,
      links: [
        { label: 'Email', url: 'mailto:a@b.co' },
        { label: 'Bad', url: 'javascript:alert(1)' },
      ],
    });
    render(await RootLayout({ children: <p>page</p> }), { container: document.documentElement });
    const floating = screen.getByTestId('floating');
    expect(floating).toHaveTextContent('Email');
    expect(floating).not.toHaveTextContent('Bad');
    expect(floating.previousElementSibling).toBe(screen.getByRole('main').parentElement);
  });

  it('puts the four font variable classes on the html element', async () => {
    render(await RootLayout({ children: <p>page</p> }), { container: document.documentElement });
    expect(document.documentElement).toHaveClass(
      'face-display',
      'face-body',
      'face-mono',
      'face-print',
    );
  });

  it.each([
    ['display', '--font-face-display', {}],
    ['body', '--font-face-body', {}],
    ['mono', '--font-face-mono', { preload: false }],
  ] as const)('loads the %s face with its subsets, swap and variable', (name, variable, extra) => {
    expect(fontOptions[name]).toEqual({
      subsets: ['latin', 'latin-ext', 'vietnamese'],
      display: 'swap',
      variable,
      ...extra,
    });
  });

  it('loads the print face from static Inter files, one per weight, never a variable font', () => {
    expect(fontOptions.print).toEqual({
      src: ['400', '500', '600', '700'].map((weight) => ({
        path: `../../assets/fonts/inter/Inter-${weight}.woff2`,
        weight,
        style: 'normal',
      })),
      display: 'swap',
      preload: false,
      variable: '--font-face-print',
    });
  });

  describe('theme', () => {
    const renderLayout = async () =>
      render(await RootLayout({ children: <p>page</p> }), { container: document.documentElement });

    it('starts the html element on the light theme', async () => {
      await renderLayout();
      expect(document.documentElement).toHaveAttribute('data-theme', 'site-light');
      expect(document.documentElement).toHaveClass('face-display');
    });

    it('puts the nonced boot script first in head', async () => {
      requestHeaders.current = new Headers({ 'x-nonce': 'n0nce' });
      await renderLayout();
      const script = document.head.firstElementChild;
      expect(script?.tagName).toBe('SCRIPT');
      expect(script).toHaveAttribute('nonce', 'n0nce');
      expect(script?.innerHTML).toBe(THEME_BOOT_SCRIPT);
    });

    it('writes the boot script into the server markup unescaped', () => {
      const markup = renderToStaticMarkup(<script nonce="n0nce">{THEME_BOOT_SCRIPT}</script>);
      expect(markup).toBe(`<script nonce="n0nce">${THEME_BOOT_SCRIPT}</script>`);
    });

    it('renders the boot script as a child, not as raw html', () => {
      expect(readFileSync(path.join(__dirname, 'layout.tsx'), 'utf8')).not.toMatch(
        /dangerously\w+/,
      );
    });

    it('renders no script without a nonce', async () => {
      await renderLayout();
      expect(document.head.querySelector('script')).toBeNull();
    });
  });

  it('widens main only for a page marked wide, and never in print', async () => {
    render(await RootLayout({ children: <p>page</p> }), { container: document.documentElement });
    const main = screen.getByRole('main');
    expect(main).toHaveClass('max-w-3xl', 'not-print:has-data-wide-page:max-w-5xl');
    expect(main).toHaveClass('print:max-w-none');
  });

  it('titles the page with the brand', async () => {
    vi.mocked(loadSiteHeader).mockResolvedValue({
      header: { ...SITE_HEADER_MOCK.header, navs: [] },
    });
    expect(await generateMetadata()).toMatchObject({ title: SITE_HEADER_MOCK.header.appName });
  });

  it('sets the site title and description from header.metadata and no page tag', async () => {
    vi.mocked(loadSiteHeader).mockResolvedValue({
      header: {
        ...SITE_HEADER_MOCK.header,
        navs: [],
        metadata: { title: 'Site title', description: 'Site description', canonical: '/x' },
      },
    });
    const metadata = await generateMetadata();
    expect(metadata).toMatchObject({ title: 'Site title', description: 'Site description' });
    expect(metadata).not.toHaveProperty('alternates');
    expect(metadata).not.toHaveProperty('openGraph');
    expect(metadata).not.toHaveProperty('twitter');
    expect(metadata).not.toHaveProperty('robots');
  });

  it('titles the page with the last-resort brand when the header did not load', async () => {
    vi.mocked(loadSiteHeader).mockResolvedValue(null);
    expect(await generateMetadata()).toMatchObject({ title: LAST_RESORT_TEXT.appName });
  });

  describe('icon links', () => {
    const expectedIcons = {
      icon: [
        { url: '/favicon.ico', sizes: '16x16 32x32 48x48' },
        { url: '/icon.png', type: 'image/png', sizes: '128x128' },
      ],
      apple: [{ url: '/apple-touch-icon.png', sizes: '180x180' }],
    };

    it('links the three icons with their sizes', async () => {
      vi.mocked(loadSiteHeader).mockResolvedValue({
        header: { ...SITE_HEADER_MOCK.header, navs: [] },
      });
      expect((await generateMetadata()).icons).toEqual(expectedIcons);
    });

    it('links the three icons when the header read fails', async () => {
      vi.mocked(loadSiteHeader).mockResolvedValue(null);
      expect((await generateMetadata()).icons).toEqual(expectedIcons);
    });
  });
});
