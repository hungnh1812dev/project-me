import { notFound } from 'next/navigation';
import { render, screen } from '@testing-library/react';

import { executeGraphql } from '@/apis/server/graphql/Graphql.server';
import { FOOTER_MOCK } from '@/apis/server/graphql/mocks/Footer.mock';
import { PAGE_ABOUT_ME_MOCK } from '@/apis/server/graphql/mocks/PageAboutMe.mock';
import { PAGE_PROJECT_MOCK } from '@/apis/server/graphql/mocks/PageProject.mock';
import { PAGE_PROJECT_PERSONAL_MOCK } from '@/apis/server/graphql/mocks/PageProjectPersonal.mock';
import { PAGE_PROJECTS_MOCK } from '@/apis/server/graphql/mocks/PageProjects.mock';
import { API_ERROR_CODES, API_ERROR_SOURCES, WebApiError } from '@/apis/WebApi.errors';
import { shareImageOf } from '@/features/about-me/ShareImage.server';
import { breadcrumbOf } from '@/features/about-me/StructuredData';
import { pageMetadataOf, pageUrlOf } from '@/features/page-metadata/PageMetadata.server';
import type { Footer } from '@/features/site-footer/Footer.graphql';
import { loadFooter } from '@/features/site-footer/Footer.server';

import PageAboutMe, { generateMetadata, shareImageOfPageAboutMe } from './PageAboutMe';
import { livePathsOfAboutMe } from './PageAboutMe.data';
import { PAGE_ABOUT_ME_QUERY } from './PageAboutMe.graphql';

vi.mock('@/apis/server/graphql/Graphql.server', () => ({
  executeGraphql: vi.fn<typeof executeGraphql>(),
}));
vi.mock('@/features/site-footer/Footer.server', () => ({
  loadFooter: vi.fn<typeof loadFooter>(),
}));
vi.mock('@/features/page-metadata/PageMetadata.server', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  pageMetadataOf: vi.fn<typeof pageMetadataOf>(() => Promise.resolve({})),
  pageUrlOf: vi.fn<typeof pageUrlOf>((path) => `https://domain.example${path}`),
}));
vi.mock('@/features/about-me/StructuredData', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  breadcrumbOf: vi.fn<typeof breadcrumbOf>(() =>
    Promise.resolve({ '@type': 'BreadcrumbList', trail: 'mocked' }),
  ),
}));
vi.mock('@/features/about-me/ShareImage.server', () => ({
  shareImageOf: vi.fn<typeof shareImageOf>(() => Promise.resolve(new Response('image'))),
}));
vi.mock('next/navigation', () => ({
  notFound: vi.fn<() => never>(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
}));

const ABOUT = PAGE_ABOUT_ME_MOCK.pageAboutMe;
const PROJECTS = PAGE_PROJECT_MOCK.pageProjectList.data;

interface Answer {
  pageAboutMe?: unknown;
  projects?: readonly unknown[];
  pageProjectPersonal?: unknown;
}

function answer({
  pageAboutMe = ABOUT,
  projects = PROJECTS,
  pageProjectPersonal = PAGE_PROJECT_PERSONAL_MOCK.pageProjectPersonal,
}: Answer = {}) {
  vi.mocked(executeGraphql).mockResolvedValue({
    pageAboutMe,
    pageProjectPersonal,
    pageProjectList: { data: projects },
  });
}

async function renderPage() {
  return render(await PageAboutMe());
}

beforeEach(() => {
  // `loadPageAboutMe` is cached per render in the app; each test gets a fresh module state through clear mocks.
  vi.clearAllMocks();
  vi.mocked(loadFooter).mockResolvedValue(FOOTER_MOCK.footerText as unknown as Footer);
  answer();
});

describe('PageAboutMe', () => {
  it('asks one query with its mock key', async () => {
    await renderPage();
    expect(executeGraphql).toHaveBeenCalledTimes(1);
    expect(executeGraphql).toHaveBeenCalledWith(
      PAGE_ABOUT_ME_QUERY,
      expect.objectContaining({ mock: 'page-about-me' }),
    );
  });

  it('shows the hero, selected work and skills in order', async () => {
    await renderPage();
    const headings = screen.getAllByRole('heading').map((heading) => heading.textContent);
    expect(headings.slice(0, 2)).toEqual([ABOUT.hero.name, ABOUT.projectsTitle]);
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe(ABOUT.hero.name);
    expect(screen.getByRole('heading', { name: ABOUT.skillsTitle })).toBeInTheDocument();
  });

  it('takes the contact links from the footer', async () => {
    await renderPage();
    const list = screen.getByRole('list', { name: FOOTER_MOCK.footerText.linksTitle });
    expect(list.querySelectorAll('a')).toHaveLength(FOOTER_MOCK.footerText.links.length);
    expect(screen.getByRole('link', { name: 'LinkedIn' })).toHaveAttribute(
      'rel',
      'noopener noreferrer',
    );
  });

  it('shows the first two projects, each one link to its page, with a name panel without a cover', async () => {
    await renderPage();
    const first = PROJECTS[0]!;
    expect(screen.getByRole('link', { name: first.name })).toHaveAttribute(
      'href',
      `/about-me/projects/${first.documentId}`,
    );
    expect(screen.getAllByRole('article')).toHaveLength(2);
    // The mock covers have no address, so each article shows the name on a panel.
    expect(screen.getAllByText(first.name)).toHaveLength(2);
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  describe('More projects (AM-4)', () => {
    const MORE_TITLE = ABOUT.moreProjectsTitle;

    it('holds projects 3 to 12 as links in the server HTML, with the list link counting all published ones', async () => {
      answer({ projects: PROJECTS.slice(0, 12) });
      vi.mocked(executeGraphql).mockResolvedValue({
        pageAboutMe: ABOUT,
        pageProjects: PAGE_PROJECTS_MOCK.pageProjects,
        pageProjectList: { data: PROJECTS.slice(0, 12), meta: { total: 13 } },
      });
      await renderPage();
      expect(screen.getByRole('heading', { name: MORE_TITLE })).toBeInTheDocument();
      expect(screen.getAllByRole('heading', { level: 4 })).toHaveLength(10);
      expect(screen.getByRole('link', { name: new RegExp(PROJECTS[2]!.name) })).toBeInTheDocument();
      expect(screen.getByRole('link', { name: 'All projects (13)' })).toHaveAttribute(
        'href',
        '/about-me/projects',
      );
    });

    it('leaves the list link out while page-projects is not published (AM-9)', async () => {
      vi.mocked(executeGraphql).mockResolvedValue({
        pageAboutMe: ABOUT,
        pageProjects: null,
        pageProjectList: { data: PROJECTS.slice(0, 12), meta: { total: 13 } },
      });
      await renderPage();
      expect(screen.getByRole('heading', { name: MORE_TITLE })).toBeInTheDocument();
      expect(screen.queryByRole('link', { name: /All projects/ })).not.toBeInTheDocument();
    });

    it('is left out with two projects or fewer', async () => {
      answer({ projects: PROJECTS.slice(0, 2) });
      await renderPage();
      expect(screen.queryByRole('heading', { name: MORE_TITLE })).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: /All projects/ })).not.toBeInTheDocument();
    });
  });

  describe('Personal project band (AM-5)', () => {
    const PERSONAL = PAGE_PROJECT_PERSONAL_MOCK.pageProjectPersonal;

    it('sits between Selected work and Skills', async () => {
      await renderPage();
      const headings = screen
        .getAllByRole('heading', { level: 2 })
        .map((heading) => heading.textContent);
      expect(headings).toEqual([ABOUT.projectsTitle, PERSONAL.cardTitle, ABOUT.skillsTitle]);
    });

    it('is left out while the type is not published', async () => {
      answer({ pageProjectPersonal: null });
      await renderPage();
      expect(screen.queryByRole('heading', { name: PERSONAL.cardTitle })).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: PERSONAL.pageButton })).not.toBeInTheDocument();
    });
  });

  it('is the not-found page while page-about-me is not published', async () => {
    answer({ pageAboutMe: null });
    await expect(PageAboutMe()).rejects.toThrow('NEXT_NOT_FOUND');
    expect(notFound).toHaveBeenCalled();
  });

  it('lets a failed read reach the error page', async () => {
    const failure = new WebApiError({
      source: API_ERROR_SOURCES.CMS_API_GRAPHQL,
      errorCode: API_ERROR_CODES.GRAPHQL.NETWORK,
    });
    vi.mocked(executeGraphql).mockRejectedValue(failure);
    await expect(PageAboutMe()).rejects.toBe(failure);
  });

  describe('a section with no data (AM-9)', () => {
    it('leaves out the hero, with its heading', async () => {
      answer({ pageAboutMe: { ...ABOUT, hero: null } });
      await renderPage();
      expect(screen.queryByRole('heading', { level: 1 })).not.toBeInTheDocument();
      expect(screen.queryByRole('link', { name: 'Email' })).not.toBeInTheDocument();
      expect(screen.getByRole('heading', { name: ABOUT.projectsTitle })).toBeInTheDocument();
    });

    it('leaves out Selected work, its heading, its anchor and the hero button', async () => {
      answer({ projects: [] });
      const { container } = await renderPage();
      expect(screen.queryByRole('heading', { name: ABOUT.projectsTitle })).not.toBeInTheDocument();
      expect(
        screen.queryByRole('link', { name: ABOUT.hero.projectsButton }),
      ).not.toBeInTheDocument();
      expect(container.querySelector('#projects')).toBeNull();
      expect(container.querySelector('a[href="#projects"]')).toBeNull();
      expect(screen.getByRole('heading', { level: 1 })).toBeInTheDocument();
    });

    it('leaves out Selected work when no project has a name', async () => {
      answer({ projects: PROJECTS.map((project) => ({ ...project, name: ' ' })) });
      await renderPage();
      expect(screen.queryByRole('heading', { name: ABOUT.projectsTitle })).not.toBeInTheDocument();
      expect(
        screen.queryByRole('link', { name: ABOUT.hero.projectsButton }),
      ).not.toBeInTheDocument();
    });

    it('leaves out Skills, its heading and its anchor when no group has a skill', async () => {
      answer({
        pageAboutMe: {
          ...ABOUT,
          skillGroups: ABOUT.skillGroups.map((g) => ({ ...g, skills: [] })),
        },
      });
      const { container } = await renderPage();
      expect(screen.queryByRole('heading', { name: ABOUT.skillsTitle })).not.toBeInTheDocument();
      expect(container.querySelector('#skills')).toBeNull();
    });

    it('leaves out the row of a group without skills only', async () => {
      const [first, ...rest] = ABOUT.skillGroups;
      answer({ pageAboutMe: { ...ABOUT, skillGroups: [{ ...first, skills: [] }, ...rest] } });
      await renderPage();
      expect(screen.queryByRole('heading', { name: first.name })).not.toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Intermediate' })).toBeInTheDocument();
    });

    it('leaves out the contact list when the footer has no shown link', async () => {
      vi.mocked(loadFooter).mockResolvedValue(null);
      await renderPage();
      expect(
        screen.queryByRole('list', { name: FOOTER_MOCK.footerText.linksTitle }),
      ).not.toBeInTheDocument();
    });
  });

  it('gives the text the full width without a portrait', async () => {
    const { container } = await renderPage();
    expect(container.querySelector('section')?.className).not.toContain('grid-cols-[');
  });

  it('shows the portrait beside the text when it has an address', async () => {
    const portrait = {
      url: 'https://example.com/p.jpg',
      alt: 'Portrait of Linh',
      width: 800,
      height: 1000,
    };
    answer({ pageAboutMe: { ...ABOUT, hero: { ...ABOUT.hero, portrait } } });
    const { container } = await renderPage();
    expect(screen.getByRole('img', { name: 'Portrait of Linh' })).toHaveAttribute('width', '800');
    expect(container.querySelector('section')?.className).toContain('grid-cols-[');
  });

  it('renders the introduction through HTMLParser, never as HTML text', async () => {
    answer({
      pageAboutMe: {
        ...ABOUT,
        hero: { ...ABOUT.hero, introduction: '<p>Hi<script>alert(1)</script></p>' },
      },
    });
    const { container } = await renderPage();
    expect(container.querySelector('script:not([type="application/ld+json"])')).toBeNull();
    expect(screen.getByText('Hi')).toBeInTheDocument();
  });

  it('shows a skill group with the sizes falling to the fourth', async () => {
    await renderPage();
    const sizes = screen
      .getAllByRole('list')
      .filter((list) => list.className.includes('leading-snug'))
      .map((list) => list.className.match(/text-\S+/)?.[0]);
    expect(sizes).toEqual(['text-[1.375rem]', 'text-[1.1875rem]', 'text-[1.0625rem]', 'text-base']);
  });
});

describe('PageAboutMe metadata and structured data (AM-19)', () => {
  it('takes the title from the hero name and headline and the description from its introduction', async () => {
    await generateMetadata();
    expect(pageMetadataOf).toHaveBeenCalledWith({
      path: '/about-me',
      title: `${ABOUT.hero.name} - ${ABOUT.hero.headline}`,
      description: ABOUT.hero.introduction,
      imageAlt: `${ABOUT.hero.name} - ${ABOUT.hero.headline}`,
      stored: null,
      hideSearchEngine: null,
    });
  });

  it('sends no tags of its own while the page is not published or has no hero', async () => {
    answer({ pageAboutMe: null });
    expect(await generateMetadata()).toEqual({});
    expect(pageMetadataOf).not.toHaveBeenCalled();
  });

  it('draws the share picture from the name, headline, first skills and portrait', async () => {
    await shareImageOfPageAboutMe();
    expect(shareImageOf).toHaveBeenCalledWith({
      title: ABOUT.hero.name,
      subtitle: ABOUT.hero.headline,
      footnote: ABOUT.skillGroups[0].skills.join(', '),
      portraitUrl: null,
    });
  });

  it('answers 404 for the share picture while there is no hero', async () => {
    answer({ pageAboutMe: null });
    expect((await shareImageOfPageAboutMe()).status).toBe(404);
  });

  it('renders one ProfilePage with the profile links and no e-mail', async () => {
    const { container } = await renderPage();
    const blocks = container.querySelectorAll('script[type="application/ld+json"]');
    expect(blocks).toHaveLength(1);
    const text = blocks[0]!.textContent;
    expect(JSON.parse(text)).toMatchObject({
      '@type': 'ProfilePage',
      url: 'https://domain.example/about-me',
      mainEntity: {
        '@type': 'Person',
        name: ABOUT.hero.name,
        sameAs: ['https://www.linkedin.com/in/example', 'https://github.com/example'],
      },
    });
    expect(text).not.toMatch(/mailto|hello@example\.com/);
  });

  it('hands the stored page metadata to the metadata owner (AM-21)', async () => {
    answer({ pageAboutMe: { ...ABOUT, metadata: { title: 'Stored' }, hideSearchEngine: true } });
    await generateMetadata();
    expect(pageMetadataOf).toHaveBeenCalledWith(
      expect.objectContaining({ stored: { title: 'Stored' }, hideSearchEngine: true }),
    );
  });
});

describe('livePathsOfAboutMe (AM-11)', () => {
  it('lists /about-me while the page is published', async () => {
    expect(await livePathsOfAboutMe()).toEqual(['/about-me']);
  });

  it('lists nothing while the page is not published', async () => {
    answer({ pageAboutMe: null });
    expect(await livePathsOfAboutMe()).toEqual([]);
  });

  it('lists nothing while hideSearchEngine is on, and lists it again after', async () => {
    answer({ pageAboutMe: { ...ABOUT, hideSearchEngine: true } });
    expect(await livePathsOfAboutMe()).toEqual([]);
    answer({ pageAboutMe: { ...ABOUT, hideSearchEngine: false } });
    expect(await livePathsOfAboutMe()).toEqual(['/about-me']);
  });

  it('rejects when the read fails', async () => {
    vi.mocked(executeGraphql).mockRejectedValue(new Error('read failed'));
    await expect(livePathsOfAboutMe()).rejects.toThrow('read failed');
  });
});
