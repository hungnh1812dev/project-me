import { describeContentQueryContract } from '@/apis/server/graphql/ContentQuery.fixture';
import { MOCK_VIEW } from '@/apis/server/graphql/mocks/MockView';
import { PAGE_ABOUT_ME_MOCK } from '@/apis/server/graphql/mocks/PageAboutMe.mock';
import { PAGE_PROJECT_MOCK } from '@/apis/server/graphql/mocks/PageProject.mock';
import { PAGE_PROJECTS_MOCK } from '@/apis/server/graphql/mocks/PageProjects.mock';

import {
  nextProjectOf,
  PAGE_PROJECT_QUERY,
  projectViewOf,
  type PageProjectData,
} from './PageProject.graphql';

describeContentQueryContract({
  query: PAGE_PROJECT_QUERY,
  mockKey: 'page-project',
  mockView: MOCK_VIEW,
  emptyMockPathPrefixes: [
    'pageProject.images.',
    'pageProject.metadata',
    'pageProject.hideSearchEngine',
  ],
  ignoredMockPaths: [
    'pageAboutMe.labels.componentUid',
    'pageAboutMe.labels.previousCard',
    'pageAboutMe.labels.nextCard',
    'pageProjects.introduction',
    'pageProjects.backLabel',
    'pageProject.work.componentUid',
    'pageProjectList.meta',
    'pageProjectList.data.summary',
    'pageProjectList.data.introduction',
    'pageProjectList.data.role',
    'pageProjectList.data.liveLink',
    'pageProjectList.data.cover',
    'pageProjectList.data.techStack',
    'pageProjectList.data.challenge',
    'pageProjectList.data.approach',
    'pageProjectList.data.outcome',
    'pageProjectList.data.images',
    'pageProjectList.data.work',
  ],
});

const LIST = PAGE_PROJECT_MOCK.pageProjectList;
const FIRST = LIST.data[0]!;
const BARE = LIST.data[LIST.data.length - 1]!;
const MOCK = MOCK_VIEW['page-project'] as unknown as PageProjectData;

describe('projectViewOf', () => {
  it('maps every part of a full project, with the labels', () => {
    const view = projectViewOf(MOCK);
    expect(view).toMatchObject({
      documentId: FIRST.documentId,
      name: FIRST.name,
      role: 'Developer',
      technologies: ['TypeScript', 'React', 'PostgreSQL'],
      liveLink: 'https://example.com',
      hasListLink: true,
    });
    expect(view?.labels.challenge).toBe(PAGE_ABOUT_ME_MOCK.pageAboutMe.labels.challenge);
    expect(view?.work).toHaveLength(1);
  });

  it('leaves out empty parts and an unsafe live link', () => {
    const view = projectViewOf({
      ...MOCK,
      pageProject: {
        ...BARE,
        challenge: ' ',
        approach: null,
        liveLink: 'javascript:alert(1)',
        techStack: [],
        work: [{ title: ' ', description: '' }],
        images: [{ image: { url: null, alt: null, width: null, height: null }, caption: 'x' }],
      },
    });
    expect(view).toMatchObject({
      challenge: null,
      approach: null,
      role: null,
      liveLink: null,
      technologies: [],
      work: [],
      images: [],
    });
  });

  it('is null for no project or a project with no name (AM-9)', () => {
    expect(projectViewOf({ ...MOCK, pageProject: null })).toBeNull();
    expect(projectViewOf({ ...MOCK, pageProject: { ...FIRST, name: ' ' } })).toBeNull();
  });

  it('has no list link while page-projects is not published, and drops blank labels', () => {
    const view = projectViewOf({
      ...MOCK,
      pageProjects: null,
      pageAboutMe: { labels: { ...PAGE_ABOUT_ME_MOCK.pageAboutMe.labels, work: ' ' } },
    });
    expect(view?.hasListLink).toBe(false);
    expect(view?.labels.work).toBeNull();
    expect(PAGE_PROJECTS_MOCK.pageProjects.title).not.toBe('');
  });
});

describe('nextProjectOf', () => {
  const list = {
    data: LIST.data.map(({ documentId, name, sortOrder }) => ({ documentId, name, sortOrder })),
  };

  it('follows the order of sortOrder', () => {
    expect(nextProjectOf(LIST.data[0]!.documentId, list)?.documentId).toBe(
      LIST.data[1]!.documentId,
    );
  });

  it('wraps from the last project to the first', () => {
    expect(nextProjectOf(BARE.documentId, list)?.documentId).toBe(FIRST.documentId);
  });

  it('is null with one project, or when the project is not among the shown ones', () => {
    expect(nextProjectOf(FIRST.documentId, { data: [list.data[0]!] })).toBeNull();
    expect(nextProjectOf('missing', list)).toBeNull();
    expect(nextProjectOf(FIRST.documentId, null)).toBeNull();
  });
});
