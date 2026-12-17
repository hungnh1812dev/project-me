import { randomBytes } from 'node:crypto';

import { expect, test, type APIRequestContext } from '@playwright/test';

import { API_PATHS, apiUrl } from '../src/Api.endpoints';
import { HTTP, RUN_ID } from '../src/E2e.constants';
import { pngOf } from '../src/Png.fixture';
import { bearer, ownerApiToken } from '../src/Session.fixture';
import { declareSpecSetup } from '../src/SpecSetup.fixture';

declareSpecSetup({ limited: false });

const STEM = `e2e-kinds-${RUN_ID}`;
const PDF_MIME = 'application/pdf';
const MP3_MIME = 'audio/mpeg';
const PNG_SEED = Number.parseInt(RUN_ID, 36) % 1000;
const MP3_FRAME_HEADER = Buffer.from([0xff, 0xfb, 0x90, 0x64]);
const MP3_BODY_BYTES = 400;
const PDF_BYTES = Buffer.from(
  '%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n',
);

interface MediaItem {
  id: string;
  mimeType: string;
}

const VALID_DEFINITION = {
  slug: `e2e-kinds-${RUN_ID}`,
  displayName: 'E2E kinds',
  kind: 'collection',
  draftAndPublish: false,
};

const validate = async (request: APIRequestContext, token: string, field: object) => {
  const response = await request.post(apiUrl(API_PATHS.CONTENT_TYPES_VALIDATE), {
    headers: bearer(token),
    data: { mode: 'create', definition: { ...VALID_DEFINITION, fields: [field] } },
  });
  expect(response.status()).toBe(HTTP.OK);
  return (await response.json()) as {
    valid: boolean;
    errors: { rule: string; path: (string | number)[] }[];
  };
};

test.describe.serial(
  'media field kinds: definition check and media list kind filter',
  { tag: ['@cms-api', '@media', '@schema-builder'] },
  () => {
    let request: APIRequestContext;
    let token = '';
    const uploaded: MediaItem[] = [];

    test.beforeAll(async ({ playwright }) => {
      request = await playwright.request.newContext();
      token = await ownerApiToken(request);
    });

    test.afterAll(async () => {
      for (const item of uploaded) {
        await request.delete(apiUrl(API_PATHS.media(item.id)), { headers: bearer(token) });
      }
      await request.dispose();
    });

    const upload = async (name: string, mimeType: string, buffer: Buffer) => {
      const response = await request.post(apiUrl(API_PATHS.MEDIA), {
        headers: bearer(token),
        multipart: { file: { name, mimeType, buffer } },
      });
      expect(response.status()).toBe(HTTP.CREATED);
      const item = (await response.json()) as MediaItem;
      uploaded.push(item);
      return item;
    };

    const list = async (query: string): Promise<MediaItem[]> => {
      const response = await request.get(
        `${apiUrl(API_PATHS.MEDIA)}?search=${STEM}&pageSize=100&${query}`,
        { headers: bearer(token) },
      );
      expect(response.status()).toBe(HTTP.OK);
      return ((await response.json()) as { data: MediaItem[] }).data;
    };

    test('the validate route accepts allowedKinds on a media field only, and rejects bad values', async () => {
      const accepted = await validate(request, token, {
        name: 'file',
        type: 'media',
        allowedKinds: ['image', 'pdf'],
      });
      expect(accepted).toEqual({ valid: true, errors: [] });

      for (const allowedKinds of [[], ['image', 'image'], ['sound']]) {
        const refused = await validate(request, token, {
          name: 'file',
          type: 'media',
          allowedKinds,
        });
        expect(refused.valid).toBe(false);
        expect(refused.errors[0]?.rule).toBe('schema.invalid');
        expect(refused.errors[0]?.path.slice(0, 3)).toEqual(['fields', 0, 'allowedKinds']);
      }

      const onText = await validate(request, token, {
        name: 'file',
        type: 'text',
        allowedKinds: ['image'],
      });
      expect(onText.valid).toBe(false);
      expect(onText.errors[0]?.path).toEqual(['fields', 0, 'allowedKinds']);
    });

    test('the media list filters by repeated kind, intersects with mimeType, and refuses unknown kinds', async () => {
      const image = await upload(`${STEM}.png`, 'image/png', pngOf(PNG_SEED));
      const pdf = await upload(
        `${STEM}.pdf`,
        PDF_MIME,
        Buffer.concat([PDF_BYTES, Buffer.from(`%${RUN_ID}\n`)]),
      );
      const audio = await upload(
        `${STEM}.mp3`,
        MP3_MIME,
        Buffer.concat([MP3_FRAME_HEADER, randomBytes(MP3_BODY_BYTES)]),
      );
      const ids = (items: MediaItem[]) => items.map((item) => item.id).sort();

      expect(ids(await list('kind=image&kind=audio'))).toEqual(ids([image, audio]));
      expect(ids(await list('kind=pdf'))).toEqual([pdf.id]);
      expect(ids(await list(''))).toEqual(ids([image, pdf, audio]));
      expect(await list(`kind=image&mimeType=${PDF_MIME}`)).toEqual([]);

      for (const bad of ['kind=sound', 'kind=', 'kind[]=pdf']) {
        const response = await request.get(`${apiUrl(API_PATHS.MEDIA)}?${bad}`, {
          headers: bearer(token),
        });
        expect(response.status(), bad).toBe(HTTP.BAD_REQUEST);
      }
    });
  },
);
