import { expect, test, type APIRequestContext, type Page } from '@playwright/test';

import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import { ADMIN_COPY } from '../src/Apps.contract';
import { skipWithoutContentTypes } from '../src/ContentTypes.fixture';
import { HTTP, PAGE_CV_B_SLUG } from '../src/E2e.constants';
import {
  bearer,
  enterAsReviewer,
  ownerApiToken,
  setReviewerAccess,
  setReviewerRoleRows,
  signInAsOwner,
} from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';
import { resetRateLimits } from '../src/SpecState.client';

declareSpecSetup({ limited: true });
skipWithoutContentTypes(PAGE_CV_B_SLUG);

const copy = ADMIN_COPY.status.documents;

const OTHER_ROWS = [{ subject: 'accounts', action: 'read' }];
/** The order of the list beside the ring. */
const STATE_ORDER = ['published', 'modified', 'draft'] as const;

interface StatsBody {
  readonly counts: { draft: number; modified: number; published: number };
  readonly countedAt: string;
}

const documentSection = (page: Page) => page.getByRole('region', { name: copy.title, exact: true });

/** Collects the bearer token of every statistics call the page makes. */
function trackStats(page: Page): string[] {
  const tokens: string[] = [];
  page.on('request', (sent) => {
    if (new URL(sent.url()).pathname.endsWith(API_PATHS.DOCUMENT_STATS)) {
      tokens.push((sent.headers()['authorization'] ?? '').replace('Bearer ', ''));
    }
  });
  return tokens;
}

async function readStats(api: APIRequestContext, token: string): Promise<StatsBody> {
  const response = await api.get(apiUrl(API_PATHS.DOCUMENT_STATS), { headers: bearer(token) });
  expect(response.status()).toBe(HTTP.OK);
  expect(response.headers()['cache-control']).toBe('no-store');
  return (await response.json()) as StatsBody;
}

test.describe('document status', { tag: ['@cms-admin', '@cms-api', '@reviewer'] }, () => {
  test.afterAll(async ({ playwright }) => {
    const api = await playwright.request.newContext();
    await setReviewerAccess(api, false);
    await setReviewerRoleRows(api, []);
    await api.dispose();
  });

  test('counts a new draft at the next count and shows each share to the owner', async ({
    page,
    request,
  }) => {
    const token = await ownerApiToken(request);
    const before = await readStats(request, token);
    const created = await request.post(apiUrl(API_PATHS.collectionDocuments(PAGE_CV_B_SLUG)), {
      headers: bearer(token),
      data: { values: {} },
    });
    expect(created.status()).toBe(HTTP.CREATED);
    expect(await readStats(request, token)).toEqual(before);

    // The reset also drops the kept answer, in place of the 30 minutes.
    await resetRateLimits();
    const after = await readStats(request, token);
    expect(after.counts).toEqual({ ...before.counts, draft: before.counts.draft + 1 });

    await signInAsOwner(page);
    await page.goto('/');
    const rows = documentSection(page).getByRole('listitem');
    await expect(rows).toHaveText(
      STATE_ORDER.map(
        (state) => new RegExp(`^${copy.states[state]}.*% \\(${after.counts[state]}\\)$`),
      ),
    );
  });

  test('a reviewer with the grant sees totals only, and loses them with the grant', async ({
    page,
    request,
  }) => {
    await setReviewerAccess(request, false);
    await setReviewerRoleRows(request, [{ subject: 'activity_stats', action: 'read' }]);
    const tokens = trackStats(page);
    await enterAsReviewer(page, request);
    await page.goto('/');
    await expect(documentSection(page).getByRole('listitem')).toHaveCount(STATE_ORDER.length);
    const token = tokens.at(-1) ?? '';
    const body = await readStats(request, token);
    expect(Object.keys(body).sort()).toEqual(['countedAt', 'counts']);
    expect(Object.keys(body.counts).sort()).toEqual(['draft', 'modified', 'published']);

    await setReviewerRoleRows(request, OTHER_ROWS);
    const refused = await request.get(apiUrl(API_PATHS.DOCUMENT_STATS), { headers: bearer(token) });
    expect([HTTP.UNAUTHORIZED, HTTP.FORBIDDEN]).toContain(refused.status());
  });

  test('a reviewer without the grant sees no section and the page sends no request', async ({
    page,
    request,
  }) => {
    await setReviewerAccess(request, false);
    await setReviewerRoleRows(request, OTHER_ROWS);
    const tokens = trackStats(page);
    await enterAsReviewer(page, request);
    await page.goto('/');
    await expect(page.getByRole('heading', { name: ADMIN_COPY.status.cardTitle })).toBeVisible();
    await expect(documentSection(page)).toHaveCount(0);
    expect(tokens).toHaveLength(0);
  });
});
