import { describeContentQueryContract } from '@/apis/server/graphql/ContentQuery.fixture';
import { MOCK_VIEW } from '@/apis/server/graphql/mocks/MockView';
import { PAGE_PROJECT_MOCK } from '@/apis/server/graphql/mocks/PageProject.mock';
import { PAGE_PROJECTS_MOCK } from '@/apis/server/graphql/mocks/PageProjects.mock';

import { PAGE_PROJECTS_QUERY, projectsViewOf, type PageProjectsRow } from './PageProjects.graphql';

describeContentQueryContract({
  query: PAGE_PROJECTS_QUERY,
  mockKey: 'page-projects',
  mockView: MOCK_VIEW,
  emptyMockPathPrefixes: ['pageProjects.metadata', 'pageProjects.hideSearchEngine'],
  ignoredMockPaths: [
    'pageProjectList.meta',
    'pageProjectList.data.liveLink',
    'pageProjectList.data.introduction',
    'pageProjectList.data.challenge',
    'pageProjectList.data.approach',
    'pageProjectList.data.outcome',
    'pageProjectList.data.images',
    'pageProjectList.data.work',
  ],
});

const PROJECTS = PAGE_PROJECT_MOCK.pageProjectList.data as unknown as PageProjectsRow[];

describe('projectsViewOf', () => {
  it('lists every shown project by sortOrder with the page texts', () => {
    const reversed = [...PROJECTS].reverse();
    const view = projectsViewOf({ ...PAGE_PROJECTS_MOCK, pageProjectList: { data: reversed } });
    expect(view?.projects.map((project) => project.documentId)).toEqual(
      PROJECTS.map((project) => project.documentId),
    );
    expect(view?.title).toBe('All projects');
    expect(view?.backLabel).toBe('Back to About me');
  });

  it('is null while the type is not published or no project shows (AM-9)', () => {
    expect(projectsViewOf({ pageProjects: null, pageProjectList: { data: PROJECTS } })).toBeNull();
    expect(projectsViewOf({ ...PAGE_PROJECTS_MOCK, pageProjectList: { data: [] } })).toBeNull();
    expect(projectsViewOf({ ...PAGE_PROJECTS_MOCK, pageProjectList: null })).toBeNull();
  });

  it('leaves out a project with no name and drops blank texts to null', () => {
    const nameless = { ...PROJECTS[0]!, name: ' ' };
    const view = projectsViewOf({
      pageProjects: { title: ' ', introduction: null, backLabel: '' },
      pageProjectList: { data: [nameless, PROJECTS[1]!] },
    });
    expect(view?.projects).toHaveLength(1);
    expect(view?.title).toBeNull();
    expect(view?.introduction).toBeNull();
    expect(view?.backLabel).toBeNull();
  });
});
