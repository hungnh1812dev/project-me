import { expect, test } from '@playwright/test';

import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import { contentEditPath } from '../src/Apps.contract';
import { HTTP, PAGE_CV_A_SLUG, RUN_ID } from '../src/E2e.constants';
import { pngOf } from '../src/Png.fixture';
import {
  createCvPage,
  galleryHtml,
  putSummary,
  readDraft,
  removeCvPage,
  removeImage,
  uploadImage,
  type UploadedImage,
} from '../src/RichtextDocument.fixture';
import {
  bearer,
  endReview,
  ownerApiToken,
  setReviewerAccess,
  setReviewerRoleRows,
  startReviewerSession,
} from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });

const PNG_SEED_RANGE = 200;
const SEED = (Number.parseInt(RUN_ID, 36) % PNG_SEED_RANGE) + 1;
const PLACEHOLDER_PATH = '/media-placeholders/image.svg';
const EXTERNAL_SRC = 'https://example.com/e2e-reviewer-external.png';
const GALLERY_SIZE = 2;

test.describe('reviewer reads richtext (RT-4, RT-6)', { tag: ['@cms-admin', '@cms-api'] }, () => {
  test('a reviewer sees the placeholder for external, library and gallery images, and cannot edit', async ({
    page,
    request,
  }) => {
    const token = await ownerApiToken(request);
    const images: UploadedImage[] = [];
    for (let index = 0; index < GALLERY_SIZE + 1; index += 1) {
      images.push(
        await uploadImage(request, token, `e2e-rt-rev-${RUN_ID}-${index}.png`, pngOf(SEED + index)),
      );
    }
    const [single, ...pair] = images;
    const draft = await createCvPage(request, token, `Reviewer richtext ${RUN_ID}`);
    const html =
      `<p>Reviewer text</p><img src="${EXTERNAL_SRC}" alt="External">` +
      `<img src="${single!.url}" data-media-id="${single!.id}" alt="Library">` +
      galleryHtml(pair);
    const saved = await putSummary(request, token, draft, html);
    expect(saved.ok()).toBe(true);
    const published = await request.post(
      apiUrl(API_PATHS.collectionDocumentPublish(PAGE_CV_A_SLUG, draft.documentId)),
      {
        headers: bearer(token),
        data: { expectedVersion: (await readDraft(request, token, draft.documentId)).version },
      },
    );
    expect(published.status()).toBe(HTTP.OK);
    await setReviewerRoleRows(request, [{ subject: PAGE_CV_A_SLUG, action: 'read' }]);
    await setReviewerAccess(request, true);

    try {
      await startReviewerSession(page, `Richtext reviewer ${RUN_ID}`);
      await page.goto(contentEditPath(PAGE_CV_A_SLUG, draft.documentId));
      const editor = page.locator('.ProseMirror').first();
      await expect(editor).toContainText('Reviewer text');
      await expect(editor.getByRole('img', { name: /^Gallery picture/ })).toHaveCount(GALLERY_SIZE);
      const sources = await editor
        .locator('img:not(.ProseMirror-separator)')
        .evaluateAll((nodes) =>
          nodes.map((node) => (node as HTMLImageElement).getAttribute('src') ?? ''),
        );
      expect(sources).toHaveLength(GALLERY_SIZE + 2);
      for (const source of sources) expect(source).toContain(PLACEHOLDER_PATH);
      await expect(editor).toHaveAttribute('contenteditable', 'false');
      await endReview(page);
    } finally {
      await setReviewerAccess(request, false);
      await setReviewerRoleRows(request, []);
      await removeCvPage(request, token, draft.documentId);
      for (const image of images) await removeImage(request, token, image.id);
    }
  });
});
