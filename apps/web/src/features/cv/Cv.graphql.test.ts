import { describeContentQueryContract } from '@/apis/server/graphql/ContentQuery.fixture';
import { MOCK_VIEW } from '@/apis/server/graphql/mocks/MockView';
import { PAGE_CV_MOCK } from '@/apis/server/graphql/mocks/PageCv.mock';

import { CV_COMMON_TEXT_QUERY, isMaskedField, sanitizedOrNull } from './Cv.graphql';

describeContentQueryContract({
  query: CV_COMMON_TEXT_QUERY,
  mockKey: 'cv-common-text',
  mockView: MOCK_VIEW,
});

describe('the shared CV operations', () => {
  it('asks the print label and the mock holds one', () => {
    expect(CV_COMMON_TEXT_QUERY).toContain('print');
    expect(PAGE_CV_MOCK.cvCommonText.print).toBeTruthy();
  });
});

describe('the CV-B labels', () => {
  it('are asked and the mock holds each', () => {
    for (const label of ['photo', 'darkHeader', 'blackAndWhite', 'spotlight', 'project'] as const) {
      expect(CV_COMMON_TEXT_QUERY).toContain(label);
      expect(PAGE_CV_MOCK.cvCommonText[label]).toBeTruthy();
    }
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
