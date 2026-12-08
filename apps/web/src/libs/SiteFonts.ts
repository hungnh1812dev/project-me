import { Archivo, JetBrains_Mono, Space_Grotesk } from 'next/font/google';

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

/** Class names for `<html>`: they define the three `--font-face-*` variables for every page. */
export const SITE_FONT_VARIABLES = `${display.variable} ${body.variable} ${mono.variable}`;
