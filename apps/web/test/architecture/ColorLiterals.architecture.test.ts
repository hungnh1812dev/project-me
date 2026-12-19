import { readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';

const SRC_ROOT = path.resolve(import.meta.dirname, '../../src');
const CV_VIEW_FOLDERS = ['views/cv', 'views/cv-type-b'];
const PALETTE =
  'white|black|slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose';
const COLOUR_LITERAL = new RegExp(
  `#[0-9a-fA-F]{3,8}\\b|\\bdark:|\\b(?:bg|text|border|ring|fill|stroke|from|to|via|outline|divide|shadow|decoration|accent|caret)-(?:${PALETTE})\\b`,
);

function listTsxFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const full = path.join(directory, entry.name);
    if (entry.isDirectory()) return listTsxFiles(full);
    return entry.name.endsWith('.tsx') ? [full] : [];
  });
}

const isCvFile = (file: string) =>
  CV_VIEW_FOLDERS.some((folder) =>
    path.relative(SRC_ROOT, file).split(path.sep).join('/').startsWith(`${folder}/`),
  );

describe('colour literals', () => {
  it('matches a planted hex colour, palette class and dark variant', () => {
    expect(COLOUR_LITERAL.test('<p style={{ color: "#1e293b" }} />')).toBe(true);
    expect(COLOUR_LITERAL.test('<p className="bg-slate-100" />')).toBe(true);
    expect(COLOUR_LITERAL.test('<p className="text-white" />')).toBe(true);
    expect(COLOUR_LITERAL.test('<p className="dark:bg-background" />')).toBe(true);
    expect(COLOUR_LITERAL.test('<p className="bg-background text-foreground" />')).toBe(false);
  });

  it('keeps colour literals out of the page code (the CV sheets are exempt)', () => {
    const offenders = listTsxFiles(SRC_ROOT)
      .filter((file) => !isCvFile(file) && COLOUR_LITERAL.test(readFileSync(file, 'utf8')))
      .map((file) => path.relative(SRC_ROOT, file));
    expect(offenders).toEqual([]);
  });
});
