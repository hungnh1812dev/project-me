import { expect, test, type Page } from '@playwright/test';

import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import { ADMIN_COPY, contentNewPath } from '../src/Apps.contract';
import { skipWithoutContentTypes } from '../src/ContentTypes.fixture';
import { HTTP, PAGE_CV_B_SLUG, RUN_ID } from '../src/E2e.constants';
import { contentSaveButton, fieldByLabel, listItem } from '../src/Locators.fixture';
import { bearer, ownerApiToken, signInAsOwner } from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });
skipWithoutContentTypes(PAGE_CV_B_SLUG);

const copy = ADMIN_COPY.content;
const list = copy.list;
const EDIT_URL = /\/content\/page-cv-b\/([0-9a-f-]{36})$/;
const DOCUMENTS_PATH = API_PATHS.collectionDocuments(PAGE_CV_B_SLUG);
const POSITION = `E2E components ${RUN_ID}`;
const NAMES = [`Alpha ${RUN_ID}`, `Beta ${RUN_ID}`, `Gamma ${RUN_ID}`] as const;
const ROLE_NAME = `Role ${RUN_ID}`;

interface StoredItem {
  componentUid?: string;
  values: { name?: string };
  components: { roles?: unknown[] };
}
interface StoredDocument {
  components: { skills?: StoredItem[]; experiences?: StoredItem[] };
}

const addSlot = (scope: Page | ReturnType<typeof listItem>, label: string) =>
  scope.getByRole('button', { name: list.addSlot(label), exact: true });

// A skill's header shows its name once filled, so the row is found by position, not by header.
const skillRow = (page: Page, index: number) =>
  page.getByRole('region', { name: 'Skills', exact: true }).locator('ol > li').nth(index);

const skillName = (page: Page, index: number) => fieldByLabel(skillRow(page, index), 'Name');

const names = async (page: Page, count: number) => {
  const found: string[] = [];
  for (let index = 0; index < count; index += 1) {
    found.push(await skillName(page, index).inputValue());
  }
  return found;
};

test.describe.serial(
  'owner: component fields (dashed slots, remove, move)',
  { tag: ['@cms-admin', '@cms-api', '@content-editing'] },
  () => {
    let page: Page;
    let documentId = '';
    let uidsBeforeEdit: Record<string, string | undefined> = {};

    test.beforeAll(async ({ browser }) => {
      page = await (await browser.newContext()).newPage();
      await signInAsOwner(page);
      await page.goto(contentNewPath(PAGE_CV_B_SLUG));
      await expect(fieldByLabel(page, 'Position')).toBeVisible();
    });

    test.afterAll(async () => {
      await page.context().close();
    });

    const readStored = async (): Promise<StoredDocument> => {
      const token = await ownerApiToken(page.request);
      const read = await page.request.get(
        apiUrl(`${API_PATHS.collectionDocument(PAGE_CV_B_SLUG, documentId)}?status=draft`),
        { headers: bearer(token) },
      );
      expect(read.status()).toBe(HTTP.OK);
      return (await read.json()) as StoredDocument;
    };

    const save = async () => {
      const [response] = await Promise.all([
        page.waitForResponse(
          (r) => r.url().includes(DOCUMENTS_PATH) && ['POST', 'PUT'].includes(r.request().method()),
        ),
        contentSaveButton(page).click(),
      ]);
      expect(response.ok()).toBe(true);
    };

    test('the empty slot adds an item on click, Enter and Space', async () => {
      const slot = addSlot(page, 'Skills');
      await expect(slot).toBeVisible();
      await expect(skillRow(page, 0)).toHaveCount(0);

      await slot.click();
      await expect(skillRow(page, 0)).toBeVisible();
      await slot.focus();
      await page.keyboard.press('Enter');
      await expect(skillRow(page, 1)).toBeVisible();
      await slot.focus();
      await page.keyboard.press('Space');
      await expect(skillRow(page, 2)).toBeVisible();

      for (const [index, name] of NAMES.entries()) {
        await skillName(page, index).fill(name);
      }
      await fieldByLabel(page, 'Position').fill(POSITION);
    });

    test('ends are disabled and the focus follows the moved item', async () => {
      await expect(page.getByRole('button', { name: list.moveUp('Skills', 0) })).toBeDisabled();
      await expect(page.getByRole('button', { name: list.moveDown('Skills', 2) })).toBeDisabled();

      await page.getByRole('button', { name: list.moveDown('Skills', 0) }).focus();
      await page.keyboard.press('Enter');
      expect(await names(page, 3)).toEqual([NAMES[1], NAMES[0], NAMES[2]]);
      await expect(page.getByRole('button', { name: list.moveDown('Skills', 1) })).toBeFocused();

      // The item reached the bottom: focus moves to the enabled opposite control.
      await page.keyboard.press('Enter');
      expect(await names(page, 3)).toEqual([NAMES[1], NAMES[2], NAMES[0]]);
      await expect(page.getByRole('button', { name: list.moveUp('Skills', 2) })).toBeFocused();
    });

    test('tab order per item is remove, toggle, up, down, then the next item and the slot', async () => {
      await page.getByRole('button', { name: list.remove('Skills', 1) }).focus();
      await page.keyboard.press('Tab');
      await expect(
        page.getByRole('button', { name: list.itemHeader(2, NAMES[2]), exact: true }),
      ).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(page.getByRole('button', { name: list.moveUp('Skills', 1) })).toBeFocused();
      await page.keyboard.press('Tab');
      await expect(page.getByRole('button', { name: list.moveDown('Skills', 1) })).toBeFocused();
    });

    test('a nested component keeps the same slot behavior at depth 2', async () => {
      await addSlot(page, 'Experiences').click();
      const experience = listItem(page, 'Experiences', 0);
      await addSlot(experience, 'Roles').click();
      await expect(listItem(experience, 'Roles', 0)).toBeVisible();
      await expect(experience.getByRole('button', { name: list.remove('Roles', 0) })).toBeVisible();
      await fieldByLabel(listItem(experience, 'Roles', 0), 'Job Title').fill(ROLE_NAME);
    });

    test('two 1/2 fields share one row at desktop width', async () => {
      const experience = listItem(page, 'Experiences', 0);
      const jobTitle = fieldByLabel(experience, 'Job Title');
      const period = fieldByLabel(experience, 'Period');
      const [jobTitleBox, periodBox] = await Promise.all([
        jobTitle.boundingBox(),
        period.boundingBox(),
      ]);
      expect(jobTitleBox).not.toBeNull();
      expect(periodBox).not.toBeNull();
      const jobTitleMiddle = (jobTitleBox?.y ?? 0) + (jobTitleBox?.height ?? 0) / 2;
      const periodMiddle = (periodBox?.y ?? 0) + (periodBox?.height ?? 0) / 2;
      expect(Math.abs(jobTitleMiddle - periodMiddle)).toBeLessThan(jobTitleBox?.height ?? 0);
      expect(periodBox?.x ?? 0).toBeGreaterThan(
        (jobTitleBox?.x ?? 0) + (jobTitleBox?.width ?? 0) - 1,
      );
    });

    test('save, then the API order matches the screen and new items carry no uid', async () => {
      await save();
      await expect(page).toHaveURL(EDIT_URL);
      documentId = EDIT_URL.exec(page.url())?.[1] ?? '';
      const stored = await readStored();
      const skills = stored.components.skills ?? [];
      expect(skills.map((item) => item.values.name)).toEqual([NAMES[1], NAMES[2], NAMES[0]]);
      uidsBeforeEdit = Object.fromEntries(
        skills.map((item) => [item.values.name ?? '', item.componentUid]),
      );
      expect(Object.values(uidsBeforeEdit).every(Boolean)).toBe(true);
      expect(stored.components.experiences?.[0]?.components.roles).toHaveLength(1);
    });

    test('remove, move and add, save: order kept, uids of existing items kept, none for removed', async () => {
      // Screen now: Beta, Gamma, Alpha. Remove Gamma, move Alpha up, add Delta.
      await page.getByRole('button', { name: list.remove('Skills', 1) }).click();
      await page.getByRole('button', { name: list.moveUp('Skills', 1) }).click();
      await addSlot(page, 'Skills').click();
      const added = `Delta ${RUN_ID}`;
      await skillName(page, 2).fill(added);
      expect(await names(page, 3)).toEqual([NAMES[0], NAMES[1], added]);
      await save();

      const skills = (await readStored()).components.skills ?? [];
      expect(skills.map((item) => item.values.name)).toEqual([NAMES[0], NAMES[1], added]);
      expect(skills[0]?.componentUid).toBe(uidsBeforeEdit[NAMES[0]]);
      expect(skills[1]?.componentUid).toBe(uidsBeforeEdit[NAMES[1]]);
      expect(skills.map((item) => item.componentUid)).not.toContain(uidsBeforeEdit[NAMES[2]]);

      await page.reload();
      await expect(skillName(page, 2)).toHaveValue(added);
      expect(await names(page, 3)).toEqual([NAMES[0], NAMES[1], added]);
    });
  },
);
