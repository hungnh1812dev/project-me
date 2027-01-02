import { expect, test, type Page, type Request } from '@playwright/test';

import { API_PATHS } from '../src/Api.endpoints';
import { ADMIN_COPY, contentNewPath } from '../src/Apps.contract';
import { skipWithoutContentTypes } from '../src/ContentTypes.fixture';
import { HTTP, PAGE_CV_B_SLUG } from '../src/E2e.constants';
import { contentSaveButton, fieldByLabel } from '../src/Locators.fixture';
import { signInAsOwner } from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });
skipWithoutContentTypes(PAGE_CV_B_SLUG);

const copy = ADMIN_COPY.content;
const valueCaps = copy.valueCaps;

const TEXT_CAP = 1_000;
const JSON_CAP_BYTES = 64 * 1024;
const RICHTEXT_CAP = 200_000;
/** The stored value of plain text in the editor includes its paragraph tags. */
const PARAGRAPH_TAGS = '<p></p>';
const PHONE_WIDTH = 375;
const PHONE_HEIGHT = 800;
const EMOJI = '\u{1F600}';
const DOCUMENTS_PATH = API_PATHS.collectionDocuments(PAGE_CV_B_SLUG);

const tooLong = (limit: number, actual: number) =>
  valueCaps.tooLong(limit.toLocaleString('en-US'), actual.toLocaleString('en-US'));

/** Requests that would write a document while a test runs. */
function watchWrites(page: Page): Request[] {
  const writes: Request[] = [];
  page.on('request', (request) => {
    const isWrite = ['POST', 'PUT'].includes(request.method());
    if (isWrite && request.url().includes(DOCUMENTS_PATH)) writes.push(request);
  });
  return writes;
}

test.describe.serial(
  'owner: the document form shows the value caps',
  { tag: ['@cms-admin', '@cms-api', '@content-editing'] },
  () => {
    let page: Page;
    let writes: Request[];

    test.beforeAll(async ({ browser }) => {
      page = await (await browser.newContext()).newPage();
      writes = watchWrites(page);
      await signInAsOwner(page);
      await page.goto(contentNewPath(PAGE_CV_B_SLUG));
      await expect(contentSaveButton(page)).toBeVisible();
    });

    test.afterAll(async () => {
      await page.context().close();
    });

    test('an emoji counts as one character: the cap holds at 1,000 and fails at 1,001', async () => {
      const name = fieldByLabel(page, 'Name').first();
      await name.fill(EMOJI.repeat(TEXT_CAP + 1));
      await name.blur();
      await expect(page.getByText(tooLong(TEXT_CAP, TEXT_CAP + 1))).toBeVisible();
      await expect(name).toHaveAttribute('aria-invalid', 'true');

      await name.fill(EMOJI.repeat(TEXT_CAP));
      await name.blur();
      await expect(page.getByText(valueCaps.tooLong('1,000', '1,001'))).toBeHidden();
      await expect(name).not.toHaveAttribute('aria-invalid', 'true');
    });

    test('Save sends nothing while a value is over its cap and keeps the typed text', async () => {
      const name = fieldByLabel(page, 'Name').first();
      await name.fill(EMOJI.repeat(TEXT_CAP + 1));
      await contentSaveButton(page).click();
      await expect(page.getByText(tooLong(TEXT_CAP, TEXT_CAP + 1))).toBeVisible();
      await expect(name).toBeFocused();
      expect(await name.inputValue()).toBe(EMOJI.repeat(TEXT_CAP + 1));
      expect(writes).toHaveLength(0);
      await name.fill('Value caps');
    });

    test('an over-cap value inside a closed component item opens the item on Save', async () => {
      await page.getByRole('button', { name: copy.list.addSlot('Skills'), exact: true }).click();
      // The header shows the typed name, so the item is found by position in its region.
      const skill = page
        .getByRole('region', { name: 'Skills', exact: true })
        .locator('ol > li')
        .first();
      await skill
        .getByLabel('Name', { exact: true })
        .first()
        .fill('Z'.repeat(TEXT_CAP + 1));
      const toggle = skill.locator('button[aria-expanded]').first();
      await toggle.click();
      await expect(toggle).toHaveAttribute('aria-expanded', 'false');

      await contentSaveButton(page).click();
      await expect(toggle).toHaveAttribute('aria-expanded', 'true');
      await expect(page.getByText(tooLong(TEXT_CAP, TEXT_CAP + 1))).toBeVisible();
      expect(writes).toHaveLength(0);
      await skill.getByLabel('Name', { exact: true }).first().fill('Fine');
    });

    test('a JSON value over 64 KiB or nested too deep shows its own message, valid JSON does not', async () => {
      await page
        .getByRole('button', { name: copy.list.addSlot('Featured Project'), exact: true })
        .click();
      const tech = fieldByLabel(page, 'Tech Stack').first();
      await tech.fill(JSON.stringify('J'.repeat(JSON_CAP_BYTES - 1)));
      await tech.blur();
      await expect(page.getByText(valueCaps.tooLarge(64))).toBeVisible();

      await tech.fill(JSON.stringify('J'.repeat(JSON_CAP_BYTES - 2)));
      await tech.blur();
      await expect(page.getByText(valueCaps.tooLarge(64))).toBeHidden();

      await tech.fill(`${'['.repeat(21)}1${']'.repeat(21)}`);
      await tech.blur();
      await expect(page.getByText(valueCaps.tooDeep(20))).toBeVisible();

      await tech.fill('{not json');
      await tech.blur();
      await expect(page.getByText(copy.invalidJson)).toBeVisible();
      await tech.fill('');
    });

    test('a richtext over its cap names its error to the editor; a refused body size is named', async () => {
      const summary = page.getByRole('textbox', { name: 'Summary', exact: true }).first();
      await summary.fill('r'.repeat(RICHTEXT_CAP + 1));
      await summary.blur();
      await expect(summary).toHaveAttribute('aria-invalid', 'true');
      await expect(summary).toHaveAccessibleDescription(/Use at most 200,000 characters/);

      await summary.fill('r'.repeat(RICHTEXT_CAP - PARAGRAPH_TAGS.length));
      await summary.blur();
      await expect(summary).not.toHaveAttribute('aria-invalid', 'true');
      // The whole document rarely passes 1 MB, so the answer is given here; cms-api's own limit has its integration test.
      const isDocumentWrite = (url: URL) => url.pathname.endsWith(DOCUMENTS_PATH);
      await page.route(isDocumentWrite, (route) =>
        route.fulfill({
          status: HTTP.PAYLOAD_TOO_LARGE,
          json: { statusCode: HTTP.PAYLOAD_TOO_LARGE, errorCode: 'PAYLOAD_TOO_LARGE' },
        }),
      );
      await contentSaveButton(page).click();
      await expect(page.getByText(copy.errors.tooLarge)).toBeVisible();
      await page.unroute(isDocumentWrite);
      expect(writes).toHaveLength(1);
      writes.length = 0;
      await summary.fill('Short');
    });

    test('at 375 px the message shows and the page does not scroll sideways', async () => {
      await page.setViewportSize({ width: PHONE_WIDTH, height: PHONE_HEIGHT });
      const name = fieldByLabel(page, 'Name').first();
      await name.fill(EMOJI.repeat(TEXT_CAP + 1));
      await name.blur();
      await expect(page.getByText(tooLong(TEXT_CAP, TEXT_CAP + 1))).toBeVisible();
      const overflows = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(overflows).toBe(false);
      expect(writes).toHaveLength(0);
    });
  },
);
