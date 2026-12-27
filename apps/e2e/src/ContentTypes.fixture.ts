import { existsSync, readdirSync, readFileSync } from 'node:fs';

import { expect, test, type Page } from '@playwright/test';

import { API_ENDPOINTS } from './Apps.contract';

const SCHEMAS_DIR = new URL('../../cms-api/content/schemas/', import.meta.url);
const schemaFile = (slug: string) => new URL(`${slug}/schema.json`, SCHEMAS_DIR);

/** Slugs of the repository's content types; the owner adds and deletes them, so no spec lists them. */
export const contentTypeSlugs = (): string[] =>
  readdirSync(SCHEMAS_DIR, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort();

/** Display name the screens show for `slug`; the slug itself when the type is gone. */
export function contentTypeName(slug: string): string {
  if (!existsSync(schemaFile(slug))) return slug;
  const { displayName } = JSON.parse(readFileSync(schemaFile(slug), 'utf8')) as {
    displayName?: string;
  };
  return displayName ?? slug;
}

/**
 * For a spec that uses these types only as samples: skips it when the owner deleted one. Call it at
 * the top of the file, or inside the one test that needs the type. Specs of apps/web pages do not
 * call it: without its type the page is broken.
 */
export function skipWithoutContentTypes(...slugs: string[]): void {
  const missing = slugs.filter((slug) => !existsSync(schemaFile(slug)));
  test.skip(missing.length > 0, `content type not in the repository: ${missing.join(', ')}`);
}

export interface ListedContentType {
  slug: string;
  displayName: string;
  kind: 'single' | 'collection';
}

/** The types the running stack lists, in its order, read while `open` loads the admin. */
export async function listedContentTypes(
  page: Page,
  open: () => Promise<unknown>,
): Promise<ListedContentType[]> {
  const answer = page.waitForResponse(
    (response) =>
      response.request().method() === 'GET' &&
      new URL(response.url()).pathname.endsWith(API_ENDPOINTS.CONTENT_TYPES.LIST) &&
      response.ok(),
  );
  await open();
  const { data: types } = (await (await answer).json()) as { data: ListedContentType[] };
  expect(types.length).toBeGreaterThan(0);
  return types;
}
