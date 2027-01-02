import { describeContentQueryContract } from '@/apis/server/graphql/ContentQuery.fixture';
import { MOCK_VIEW } from '@/apis/server/graphql/mocks/MockView';
import { PAGE_ABOUT_ME_MOCK } from '@/apis/server/graphql/mocks/PageAboutMe.mock';
import { PAGE_PROJECT_MOCK } from '@/apis/server/graphql/mocks/PageProject.mock';
import type { ShownFooterLink } from '@/features/site-footer/Footer.graphql';

import {
  heroOf,
  moreProjectsOf,
  PAGE_ABOUT_ME_QUERY,
  selectedWorkOf,
  skillsOf,
  type PageAboutMeContent,
  type PageAboutMeProject,
} from './PageAboutMe.graphql';

describeContentQueryContract({
  query: PAGE_ABOUT_ME_QUERY,
  mockKey: 'page-about-me',
  mockView: MOCK_VIEW,
  emptyMockPathPrefixes: [
    'pageAboutMe.hero.portrait.',
    'pageProjectPersonal.steps.image.',
    'pageAboutMe.metadata',
    'pageAboutMe.hideSearchEngine',
  ],
  // The fields of the sections the later tasks build (ABM-6, ABM-8) and of the project page.
  ignoredMockPaths: [
    'pageAboutMe.labels.componentUid',
    'pageAboutMe.labels.role',
    'pageAboutMe.labels.technologies',
    'pageAboutMe.labels.challenge',
    'pageAboutMe.labels.approach',
    'pageAboutMe.labels.outcome',
    'pageAboutMe.labels.work',
    'pageAboutMe.labels.openLiveSite',
    'pageAboutMe.labels.allProjects',
    'pageAboutMe.labels.nextProject',
    'pageProjectList.meta.page',
    'pageProjectList.meta.pageSize',
    'pageProjectList.data.liveLink',
    'pageProjectList.data.introduction',
    'pageProjectList.data.approach',
    'pageProjectList.data.outcome',
    'pageProjectList.data.images',
    'pageProjectList.data.work',
    'pageProjects.introduction',
    'pageProjects.backLabel',
    'pageProjectPersonal.title',
    'pageProjectPersonal.introduction',
    'pageProjectPersonal.backLabel',
    'pageProjectPersonal.menuLabel',
    'pageProjectPersonal.sections',
  ],
});

const CONTENT = PAGE_ABOUT_ME_MOCK.pageAboutMe as unknown as PageAboutMeContent;
const PROJECTS = PAGE_PROJECT_MOCK.pageProjectList.data as unknown as PageAboutMeProject[];
const CONTACT = {
  label: 'Get in touch',
  links: [
    { label: 'Email', url: 'mailto:a@example.com', isMail: true, isExternal: false },
  ] satisfies ShownFooterLink[],
};

const withHero = (hero: Partial<NonNullable<PageAboutMeContent['hero']>>): PageAboutMeContent => ({
  ...CONTENT,
  hero: { ...CONTENT.hero!, ...hero },
});

describe('heroOf', () => {
  it('takes the contact links from the footer and links the button to the projects', () => {
    const hero = heroOf(CONTENT, CONTACT, true);
    expect(hero?.contactLinks).toBe(CONTACT.links);
    expect(hero?.contactLabel).toBe('Get in touch');
    expect(hero?.projectsButton).toEqual({ label: 'See my projects', href: '#projects' });
  });

  it('leaves the button out with no shown project or no label', () => {
    expect(heroOf(CONTENT, CONTACT, false)?.projectsButton).toBeNull();
    expect(heroOf(withHero({ projectsButton: ' ' }), CONTACT, true)?.projectsButton).toBeNull();
  });

  it('leaves the portrait out without an address', () => {
    const portrait = { url: null, alt: 'x', width: 1, height: 1 };
    expect(heroOf(withHero({ portrait }), CONTACT, true)?.portrait).toBeNull();
    const withUrl = { ...portrait, url: 'https://example.com/p.jpg' };
    expect(heroOf(withHero({ portrait: withUrl }), CONTACT, true)?.portrait).toBe(withUrl);
  });

  it('is null with no hero, or with no name, headline and introduction', () => {
    expect(heroOf({ ...CONTENT, hero: null }, CONTACT, true)).toBeNull();
    const blank = { name: ' ', headline: null, introduction: '' };
    expect(heroOf(withHero(blank), CONTACT, true)).toBeNull();
  });
});

describe('selectedWorkOf', () => {
  it('holds the first two projects', () => {
    expect(selectedWorkOf(CONTENT, PROJECTS)?.projects).toEqual(PROJECTS.slice(0, 2));
  });

  it('is null with no project', () => {
    expect(selectedWorkOf(CONTENT, [])).toBeNull();
  });

  it('drops a blank heading or link text to null', () => {
    const view = selectedWorkOf({ ...CONTENT, projectsTitle: ' ', readMore: null }, PROJECTS);
    expect(view?.title).toBeNull();
    expect(view?.readMore).toBeNull();
  });
});

describe('moreProjectsOf', () => {
  it('holds the projects after the first two, ten at most with the mock', () => {
    const view = moreProjectsOf(CONTENT, PROJECTS.slice(0, 12), 13, true);
    expect(view?.projects).toEqual(PROJECTS.slice(2, 12));
    expect(view?.allProjects).toEqual({ label: 'All projects', total: 13 });
    expect(view?.previousLabel).toBe('Previous projects');
  });

  it('holds only the list link with two projects or fewer, and is null without it', () => {
    const view = moreProjectsOf(CONTENT, PROJECTS.slice(0, 2), 2, true);
    expect(view?.projects).toEqual([]);
    expect(view?.allProjects).toEqual({ label: 'All projects', total: 2 });
    expect(moreProjectsOf(CONTENT, PROJECTS.slice(0, 2), 2, false)).toBeNull();
    expect(moreProjectsOf(CONTENT, [], 0, true)).toBeNull();
  });

  it('leaves out the link without its text and counts the shown projects without a total', () => {
    expect(
      moreProjectsOf({ ...CONTENT, allProjectsButton: ' ' }, PROJECTS, 13, true)?.allProjects,
    ).toBeNull();
    expect(moreProjectsOf(CONTENT, PROJECTS.slice(0, 5), undefined, true)?.allProjects?.total).toBe(
      5,
    );
  });

  it('leaves out the list link while page-projects is not published (AM-9)', () => {
    expect(moreProjectsOf(CONTENT, PROJECTS, 13, false)?.allProjects).toBeNull();
  });

  it('drops blank titles and button names to null', () => {
    const view = moreProjectsOf(
      { ...CONTENT, moreProjectsTitle: '', labels: { previousCard: ' ', nextCard: null } },
      PROJECTS,
      13,
      true,
    );
    expect(view?.title).toBeNull();
    expect(view?.previousLabel).toBeNull();
    expect(view?.nextLabel).toBeNull();
  });
});

describe('skillsOf', () => {
  it('keeps the groups with a skill in their stored order', () => {
    expect(skillsOf(CONTENT)?.groups.map((group) => group.name)).toEqual([
      'Proficient',
      'Intermediate',
      'Infrastructure',
      'Others',
    ]);
  });

  it('leaves out a group without skills and every blank skill', () => {
    const groups = [
      { componentUid: '1', name: 'Empty', description: null, skills: [] },
      { componentUid: '2', name: 'Some', description: null, skills: ['A', ' ', 3] },
    ];
    expect(skillsOf({ ...CONTENT, skillGroups: groups })?.groups).toEqual([
      { name: 'Some', description: null, skills: ['A'] },
    ]);
  });

  it('is null when no group has a skill, even with a heading', () => {
    expect(skillsOf({ ...CONTENT, skillGroups: [] })).toBeNull();
    expect(skillsOf({ ...CONTENT, skillGroups: null })).toBeNull();
  });
});
