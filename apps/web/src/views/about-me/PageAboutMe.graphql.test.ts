import { describeContentQueryContract } from '@/apis/server/graphql/ContentQuery.fixture';
import { MOCK_VIEW } from '@/apis/server/graphql/mocks/MockView';
import { PAGE_ABOUT_ME_MOCK } from '@/apis/server/graphql/mocks/PageAboutMe.mock';
import { PAGE_PROJECT_MOCK } from '@/apis/server/graphql/mocks/PageProject.mock';
import type { ShownFooterLink } from '@/features/site-footer/Footer.graphql';

import {
  heroOf,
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
  emptyMockPathPrefixes: ['pageAboutMe.hero.portrait.'],
  // The fields of the sections the later tasks build (ABM-6, ABM-8) and of the project page.
  ignoredMockPaths: [
    'pageAboutMe.moreProjectsTitle',
    'pageAboutMe.allProjectsButton',
    'pageAboutMe.labels',
    'pageProjectList.meta',
    'pageProjectList.data.liveLink',
    'pageProjectList.data.introduction',
    'pageProjectList.data.approach',
    'pageProjectList.data.outcome',
    'pageProjectList.data.images',
    'pageProjectList.data.work',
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
