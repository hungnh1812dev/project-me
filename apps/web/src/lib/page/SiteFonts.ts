import { Archivo, JetBrains_Mono, Space_Grotesk } from 'next/font/google';
import localFont from 'next/font/local';

// next/font needs literal options at module scope, so the face settings are written out per call.
const display = Archivo({
  subsets: ['latin', 'latin-ext', 'vietnamese'],
  display: 'swap',
  variable: '--font-face-display',
});
const body = Space_Grotesk({
  subsets: ['latin', 'latin-ext', 'vietnamese'],
  display: 'swap',
  variable: '--font-face-body',
});
// Small meta text only, so its file is not preloaded.
const mono = JetBrains_Mono({
  subsets: ['latin', 'latin-ext', 'vietnamese'],
  display: 'swap',
  preload: false,
  variable: '--font-face-mono',
});
// Only the printed CV-B uses it (an ATS misreads the screen faces, "a11y" as "ally"), so its files are not preloaded.
// Static files, one per weight: Google serves Inter as a variable font, which Chrome embeds in a PDF as Type 3, and some readers then lose the spaces between bold words.
const print = localFont({
  src: [
    { path: '../../assets/fonts/inter/Inter-400.woff2', weight: '400', style: 'normal' },
    { path: '../../assets/fonts/inter/Inter-500.woff2', weight: '500', style: 'normal' },
    { path: '../../assets/fonts/inter/Inter-600.woff2', weight: '600', style: 'normal' },
    { path: '../../assets/fonts/inter/Inter-700.woff2', weight: '700', style: 'normal' },
  ],
  display: 'swap',
  preload: false,
  variable: '--font-face-print',
});

/** Class names for `<html>`: they define the four `--font-face-*` variables for every page. */
export const SITE_FONT_VARIABLES = `${display.variable} ${body.variable} ${mono.variable} ${print.variable}`;
