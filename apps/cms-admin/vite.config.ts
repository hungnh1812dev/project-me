import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { visualizer } from 'rollup-plugin-visualizer';
import { loadEnv } from 'vite';
import { defineConfig } from 'vitest/config';

/** Used when DEV_SERVER_PORT is not set; differs from web so both can run. */
const DEFAULT_DEV_SERVER_PORT = 5173;

/** Path keys the dev server forwards to `DEV_API_PROXY_TARGET`: the API and the root health routes (whole segment). */
const DEV_API_PROXY_PATHS = ['^/api(/|$)', '^/health(/|$)'];

/** Form-heavy page tests exceed the 5 s default when the whole monorepo's tests run in parallel. */
const TEST_TIMEOUT_MS = 20_000;

/**
 * Tiptap and the packages only it pulls in. Kept in one lazy chunk so none of
 * them lands in the eager `vendor` chunk.
 */
// CodeMirror and its helpers: kept out of the eager vendor chunk so the editor loads on demand.
const CODE_EDITOR_PACKAGES = ['@codemirror/', '@lezer/', 'style-mod/', 'crelt/'];
// gsap serves only the lazy image gallery; its own chunk keeps it out of the eager vendor chunk.
const GALLERY_PACKAGES = ['gsap/'];
const EDITOR_PACKAGES = [
  '@tiptap/',
  'prosemirror-',
  'orderedmap/',
  'rope-sequence/',
  'w3c-keyname/',
  'linkifyjs/',
  'fast-equals/',
];

export default defineConfig(({ mode }) => {
  // Dev-only keys (no VITE_ prefix, never reach the bundle). See .env.example.
  const env = loadEnv(mode, import.meta.dirname, '');

  const proxyTarget = env.DEV_API_PROXY_TARGET;

  return {
    plugins: [
      react(),
      tailwindcss(),
      visualizer({
        open: false,
        gzipSize: true,
        brotliSize: true,
      }),
    ],
    // Path aliases come from tsconfig.json `paths`.
    resolve: { tsconfigPaths: true },
    server: {
      port: Number(env.DEV_SERVER_PORT ?? DEFAULT_DEV_SERVER_PORT),
      strictPort: true,
      // Dev only: a build never carries the proxy.
      ...(proxyTarget
        ? {
            proxy: Object.fromEntries(
              DEV_API_PROXY_PATHS.map((path) => [path, { target: proxyTarget }]),
            ),
          }
        : {}),
    },
    test: {
      environment: 'jsdom',
      globals: true,
      // Replaces .env files in tests.
      env: {
        VITE_API_BASE_URL: 'http://domain.localhost/api/v1',
        // Cloudflare's published always-pass test key.
        VITE_TURNSTILE_SITE_KEY: '1x00000000000000000000AA',
      },
      setupFiles: ['./test/Vitest.setup.ts'],
      include: ['src/**/*.test.{ts,tsx}', 'test/**/*.test.{ts,tsx}'],
      testTimeout: TEST_TIMEOUT_MS,
    },
    build: {
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (id.includes('node_modules/react/') || id.includes('node_modules/react-dom/')) {
              return 'vendor-react';
            }
            if (
              id.includes('node_modules/react-router-dom/') ||
              id.includes('node_modules/@remix-run/')
            ) {
              return 'vendor-router';
            }
            if (EDITOR_PACKAGES.some((pkg) => id.includes(`node_modules/${pkg}`))) {
              return 'vendor-ui-editor';
            }
            if (GALLERY_PACKAGES.some((pkg) => id.includes(`node_modules/${pkg}`))) {
              return 'vendor-gallery';
            }
            if (CODE_EDITOR_PACKAGES.some((pkg) => id.includes(`node_modules/${pkg}`))) {
              return 'vendor-code-editor';
            }
            if (id.includes('node_modules')) {
              return 'vendor';
            }
            return null;
          },
        },
      },
    },
  };
});
