import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';

import { defineConfig } from 'tsup';

/** Joined in this order into `dist/styles.css` (AS-37); a file that does not exist yet is skipped. */
const STYLE_FILES = [
  'src/engine/Slider.css',
  'src/controls/Controls.css',
  'src/gallery/ImageGallery.css',
] as const;

const REACT_ENTRY_FILE = 'dist/react.js';
const CLIENT_DIRECTIVE = "'use client';";

export default defineConfig({
  entry: {
    index: 'src/index.ts',
    react: 'src/React.entry.ts',
  },
  format: ['esm'],
  dts: true,
  sourcemap: true,
  clean: true,
  treeshake: true,
  splitting: true,
  target: 'es2022',
  outDir: 'dist',
  external: ['gsap', 'react', 'react-dom'],
  onSuccess: () => {
    mkdirSync('dist', { recursive: true });
    // The React entry is a client module (AS-3); tsup has no per-entry banner, so it is added here.
    const reactEntry = readFileSync(REACT_ENTRY_FILE, 'utf8');
    writeFileSync(REACT_ENTRY_FILE, `${CLIENT_DIRECTIVE}\n${reactEntry}`);
    const css = STYLE_FILES.filter((file) => existsSync(file))
      .map((file) => readFileSync(file, 'utf8'))
      .join('\n');
    writeFileSync('dist/styles.css', css);
    return Promise.resolve();
  },
});
