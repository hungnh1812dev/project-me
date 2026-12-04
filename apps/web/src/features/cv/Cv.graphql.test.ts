import { describeContentQueryContract } from '@/apis/server/graphql/ContentQuery.fixture';
import { MOCK_VIEW } from '@/apis/server/graphql/mocks/MockView';
import { PAGE_CV_MOCK } from '@/apis/server/graphql/mocks/PageCv.mock';

import { CV_COMMON_TEXT_QUERY, isMaskedField, sanitizedOrNull } from './Cv.graphql';

describeContentQueryContract({
  query: CV_COMMON_TEXT_QUERY,
  mockKey: 'cv-common-text',
  mockView: MOCK_VIEW,
  // `text` is one JSON field: its label keys are not selected one by one. `noCvText` is ignored
  // because the committed query does not select it yet (see the CBU-2 record).
  ignoredMockPaths: ['cvCommonText.text.', 'cvCommonText.noCvText'],
});

describe('the CV labels in the mock', () => {
  const text: Record<string, string | null | undefined> = PAGE_CV_MOCK.cvCommonText.text;

  it('is one key-to-text record that selects `text` once', () => {
    expect(CV_COMMON_TEXT_QUERY).toContain('text');
    expect(Object.values(text).every((label) => typeof label === 'string')).toBe(true);
  });

  it('holds every label the CV-A and CV-B pages read', () => {
    for (const key of ['print', 'summary', 'skills', 'spotlight', 'project', 'years']) {
      expect(text[key]).toBeTruthy();
    }
  });

  it('holds the CV-B toolbar keys and none of the old ones', () => {
    for (const key of ['showAvatar', 'headerStyle', 'printColor']) expect(text[key]).toBeTruthy();
    for (const key of ['photo', 'darkHeader', 'blackAndWhite'])
      expect(text).not.toHaveProperty(key);
  });

  it('keeps the no-CV text beside the record, not in it', () => {
    expect(PAGE_CV_MOCK.cvCommonText.noCvText).toBeTruthy();
    expect(text).not.toHaveProperty('noCvText');
  });
});

describe('isMaskedField', () => {
  it('is true only for a path the API listed', () => {
    const data = { _maskedFields: ['experiences.company'] };
    expect(isMaskedField(data, 'experiences.company')).toBe(true);
    expect(isMaskedField(data, 'summary')).toBe(false);
  });
});

describe('sanitizedOrNull', () => {
  it('sanitizes a string and turns anything else into null', () => {
    const upper = (html: string) => html.toUpperCase();
    expect(sanitizedOrNull('a', upper)).toBe('A');
    expect(sanitizedOrNull(null, upper)).toBeNull();
    expect(sanitizedOrNull(undefined, upper)).toBeNull();
  });
});
