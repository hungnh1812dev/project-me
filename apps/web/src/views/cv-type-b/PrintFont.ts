import { Inter } from 'next/font/google';

// The printed CV-B is set in Inter, as an ATS misreads the screen faces ("a11y" as "ally").
const print = Inter({
  subsets: ['latin', 'latin-ext', 'vietnamese'],
  display: 'swap',
  variable: '--font-face-print',
});

/** Class name that defines `--font-face-print` for the elements under it. */
export const PRINT_FONT_VARIABLE = print.variable;
