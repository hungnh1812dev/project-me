import { describeContentQueryContract } from '@/apis/server/graphql/ContentQuery.fixture';
import { MOCK_VIEW } from '@/apis/server/graphql/mocks/MockView';
import { PAGE_CV_MOCK } from '@/apis/server/graphql/mocks/PageCv.mock';
import { parseCvDocumentId } from '@/features/cv/Cv.server';

import { PAGE_CV_VISITOR_QUERY } from './PageCv.graphql';

describeContentQueryContract({ query: PAGE_CV_VISITOR_QUERY, mockView: MOCK_VIEW });

describe('the PageCv operations', () => {
  it('asks one CV by the documentId variable, with no main filter or list', () => {
    expect(PAGE_CV_VISITOR_QUERY).not.toMatch(/is[M]ain|pageCvA[L]ist/);
  });

  it('gives the visitor the CV and the profile selections, without the text', () => {
    expect(PAGE_CV_VISITOR_QUERY).toContain('query PageCvVisitor($documentId: ID!)');
    expect(PAGE_CV_VISITOR_QUERY).toContain('pageCvA(documentId: $documentId)');
    expect(PAGE_CV_VISITOR_QUERY).toContain('cvProfile {');
    expect(PAGE_CV_VISITOR_QUERY).not.toContain('cvCommonText');
  });

  it('gives the mock a fixed made-up UUID', () => {
    expect(parseCvDocumentId(PAGE_CV_MOCK.pageCvA.documentId)).not.toBeNull();
  });

  it('masks the company in the mock so the masked rendering shows', () => {
    expect(PAGE_CV_MOCK.pageCvA['_maskedFields']).toContain('experiences.company');
  });
});
