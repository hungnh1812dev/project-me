import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { EN_TEXT } from '@configs/locales/en';

import {
  allowedKindsOf,
  MEDIA_ALLOWED_MIME_TYPES,
  MEDIA_KINDS,
  MEDIA_MAX_BYTES_BY_KIND,
  MEDIA_MIME_FILTER_VALUES,
  mimeFilterValuesOf,
} from './Media.constants';

interface PublishedMediaUpload {
  allowedMimeTypes: string[];
  maxBytesByKind: Record<string, number>;
}

const published = (
  JSON.parse(
    readFileSync(resolve(process.cwd(), '../cms-api/content/public-constants.json'), 'utf8'),
  ) as { mediaUpload: PublishedMediaUpload }
).mediaUpload;

describe('media constants against the cms-api public constants', () => {
  it('mirrors the published upload allowlist and limits', () => {
    expect([...MEDIA_ALLOWED_MIME_TYPES]).toEqual(published.allowedMimeTypes);
    expect(MEDIA_MAX_BYTES_BY_KIND).toEqual(published.maxBytesByKind);
  });
});

describe('media type filter values', () => {
  it('offers M4A once, as audio/x-m4a, and never audio/mp4', () => {
    expect(MEDIA_MIME_FILTER_VALUES.filter((value) => value === 'audio/x-m4a')).toHaveLength(1);
    expect(MEDIA_MIME_FILTER_VALUES).not.toContain('audio/mp4');
  });

  it('has a distinct label in the media copy for every value', () => {
    const labels: Readonly<Record<string, string>> = EN_TEXT.media.filters.mimeOptions;
    const shown = MEDIA_MIME_FILTER_VALUES.map((value) => labels[value]);
    expect(shown.every((label) => typeof label === 'string' && label !== '')).toBe(true);
    expect(new Set(shown).size).toBe(shown.length);
  });
});

describe('allowed kinds', () => {
  it('drops unknown values and keeps the display order', () => {
    expect(allowedKindsOf(['pdf', 'zip', 'image'])).toEqual(['image', 'pdf']);
  });

  it('means every kind when none is known', () => {
    expect(allowedKindsOf([])).toEqual(MEDIA_KINDS);
    expect(allowedKindsOf(['zip'])).toEqual(MEDIA_KINDS);
  });

  it('offers the type filter values of the allowed kinds only', () => {
    expect(mimeFilterValuesOf(['image', 'pdf'])).toEqual([
      '',
      'image/*',
      'application/pdf',
      'image/jpeg',
      'image/png',
      'image/webp',
      'image/gif',
      'image/avif',
    ]);
    expect(mimeFilterValuesOf(MEDIA_KINDS)).toEqual(MEDIA_MIME_FILTER_VALUES);
  });
});
