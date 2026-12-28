import {
  expect,
  type APIRequestContext,
  type APIResponse,
  type Locator,
  type Page,
} from '@playwright/test';

import { API_PATHS, apiUrl } from './Api.endpoints';
import { ADMIN_COPY } from './Apps.contract';
import { HTTP, PAGE_CV_A_SLUG } from './E2e.constants';
import { bearer } from './Session.fixture';

const insertMedia = ADMIN_COPY.content.richtext.insertMedia;

/** The labels of the "Insert media" menu items, by the key of the item. */
export const INSERT_MEDIA_ITEMS = {
  upload: insertMedia.upload,
  library: insertMedia.library,
  external: insertMedia.external,
} as const;

export type InsertMediaItem = keyof typeof INSERT_MEDIA_ITEMS;

export const insertMediaButton = (toolbar: Locator): Locator =>
  toolbar.getByRole('button', { name: insertMedia.label, exact: true });

/** Opens the "Insert media" menu of the toolbar and runs one of its items. */
export async function chooseInsertMedia(
  page: Page,
  toolbar: Locator,
  item: InsertMediaItem,
): Promise<void> {
  await insertMediaButton(toolbar).click();
  await page.getByRole('menuitem', { name: INSERT_MEDIA_ITEMS[item], exact: true }).click();
}

export interface DraftRef {
  documentId: string;
  version: number;
}

export interface UploadedImage {
  id: string;
  fileName: string;
  url: string;
}

/** Keeps the access token the admin sends, so a spec needs no second login (5 per 15 minutes). */
export function watchAccessToken(page: Page): () => string {
  let token = '';
  page.on('request', (request) => {
    const header = request.headers()['authorization'];
    if (header?.startsWith('Bearer ')) token = header.slice('Bearer '.length);
  });
  return () => token;
}

export async function createCvPage(
  request: APIRequestContext,
  token: string,
  position: string,
): Promise<DraftRef> {
  const response = await request.post(apiUrl(API_PATHS.collectionDocuments(PAGE_CV_A_SLUG)), {
    headers: bearer(token),
    data: { values: { position } },
  });
  expect(response.status()).toBe(HTTP.CREATED);
  return (await response.json()) as DraftRef;
}

export function putSummary(
  request: APIRequestContext,
  token: string,
  { documentId, version }: DraftRef,
  summary: string,
): Promise<APIResponse> {
  return request.put(apiUrl(API_PATHS.collectionDocument(PAGE_CV_A_SLUG, documentId)), {
    headers: bearer(token),
    data: { version, values: { summary } },
  });
}

/** The stored draft: its version and the value of the summary field. */
export async function readDraft(
  request: APIRequestContext,
  token: string,
  documentId: string,
): Promise<{ version: number; summary: string }> {
  const response = await request.get(
    apiUrl(API_PATHS.collectionDocument(PAGE_CV_A_SLUG, documentId)),
    {
      headers: bearer(token),
      params: { status: 'draft' },
    },
  );
  expect(response.status()).toBe(HTTP.OK);
  const body = (await response.json()) as {
    version: number;
    values: { summary: string | null };
  };
  return { version: body.version, summary: body.values.summary ?? '' };
}

export async function removeCvPage(
  request: APIRequestContext,
  token: string,
  documentId: string,
): Promise<void> {
  const response = await request.delete(
    apiUrl(API_PATHS.collectionDocument(PAGE_CV_A_SLUG, documentId)),
    {
      headers: bearer(token),
    },
  );
  expect(response.status()).toBe(HTTP.NO_CONTENT);
}

export async function uploadImage(
  request: APIRequestContext,
  token: string,
  fileName: string,
  buffer: Buffer,
): Promise<UploadedImage> {
  const response = await request.post(apiUrl(API_PATHS.MEDIA), {
    headers: bearer(token),
    multipart: { file: { name: fileName, mimeType: 'image/png', buffer } },
  });
  expect(response.status()).toBe(HTTP.CREATED);
  return (await response.json()) as UploadedImage;
}

export async function removeImage(
  request: APIRequestContext,
  token: string,
  imageId: string,
): Promise<void> {
  const response = await request.delete(apiUrl(API_PATHS.media(imageId)), {
    headers: bearer(token),
  });
  expect(response.ok()).toBe(true);
}

/** The stored form of a gallery (RT-6): library images in order inside `div[data-gallery]`. */
export function galleryHtml(images: readonly UploadedImage[]): string {
  const items = images.map(
    (image, index) =>
      `<img src="${image.url}" data-media-id="${image.id}" alt="Gallery picture ${index + 1}">`,
  );
  return `<div data-gallery="">${items.join('')}</div>`;
}
