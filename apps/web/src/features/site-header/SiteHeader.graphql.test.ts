import { describeContentQueryContract } from '@/apis/server/graphql/ContentQuery.fixture';
import { MOCK_VIEW } from '@/apis/server/graphql/mocks/MockView';
import { PAGE_METADATA_SELECTION } from '@/features/page-metadata/PageMetadata.graphql';

import { SITE_HEADER_QUERY } from './SiteHeader.graphql';

describeContentQueryContract({
  query: SITE_HEADER_QUERY,
  mockKey: 'site-header',
  mockView: MOCK_VIEW,
  emptyMockPathPrefixes: [
    'header.navs.subNavs.',
    'header.appIcon.',
    'header.metadata',
    'header.hideSearchEngine',
  ],
});

describe('SiteHeader selection', () => {
  it('selects the nav and sub nav fields the header reads', () => {
    for (const field of ['title', 'link', 'subNavs']) {
      expect(SITE_HEADER_QUERY).toContain(field);
    }
    expect(SITE_HEADER_QUERY).not.toMatch(/requires/i);
  });

  it('selects the app icon urls and nothing else of it', () => {
    expect(SITE_HEADER_QUERY).toMatch(/appIcon\s*\{\s*url\s*thumbnailUrl\s*\}/);
  });

  it('selects the page metadata of the site', () => {
    expect(SITE_HEADER_QUERY).toContain(PAGE_METADATA_SELECTION);
  });
});
