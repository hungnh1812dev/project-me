import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmdirSync,
  rmSync,
  writeFileSync,
} from 'node:fs';

const CONTENT_DIR = new URL('../../cms-api/content/', import.meta.url);
/** What a schema save or delete may write: the type folders, the migrations and the SDL. */
const GENERATED_ROOTS = ['schemas/', 'migrations/'];
const GENERATED_FILES = ['schema.graphql'];

function filesOf(root: string): string[] {
  return readdirSync(new URL(root, CONTENT_DIR), { withFileTypes: true }).flatMap((entry) =>
    entry.isDirectory() ? filesOf(`${root}${entry.name}/`) : [`${root}${entry.name}`],
  );
}

const contentFiles = (): string[] => [...GENERATED_ROOTS.flatMap(filesOf), ...GENERATED_FILES];

const isUnchanged = (file: string, bytes: Buffer): boolean =>
  existsSync(new URL(file, CONTENT_DIR)) && readFileSync(new URL(file, CONTENT_DIR)).equals(bytes);

/**
 * Remembers the schema folder and returns the undo: every file gets its bytes back and files made
 * since are removed. It never asks git, so types the owner saved but did not commit are kept.
 */
export function rememberContentFolder(): () => void {
  const before = new Map(
    contentFiles().map((file) => [file, readFileSync(new URL(file, CONTENT_DIR))]),
  );
  return () => {
    for (const file of contentFiles()) {
      if (!before.has(file)) rmSync(new URL(file, CONTENT_DIR));
    }
    for (const [file, bytes] of before) {
      mkdirSync(new URL('./', new URL(file, CONTENT_DIR)), { recursive: true });
      if (!isUnchanged(file, bytes)) writeFileSync(new URL(file, CONTENT_DIR), bytes);
    }
    for (const entry of readdirSync(new URL('schemas/', CONTENT_DIR), { withFileTypes: true })) {
      const folder = `schemas/${entry.name}/`;
      if (entry.isDirectory() && filesOf(folder).length === 0) {
        rmdirSync(new URL(folder, CONTENT_DIR));
      }
    }
  };
}
