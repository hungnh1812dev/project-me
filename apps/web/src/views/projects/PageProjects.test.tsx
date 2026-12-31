import { render, screen, within } from '@testing-library/react';

import { executeGraphql } from '@/apis/server/graphql/Graphql.server';
import { PAGE_PROJECT_MOCK } from '@/apis/server/graphql/mocks/PageProject.mock';
import { PAGE_PROJECTS_MOCK } from '@/apis/server/graphql/mocks/PageProjects.mock';
import { shareImageOf } from '@/features/about-me/ShareImage.server';
import { breadcrumbOf } from '@/features/about-me/StructuredData';
import { pageMetadataOf, pageUrlOf } from '@/features/page-metadata/PageMetadata.server';

import PageProjects, {
  generateMetadata,
  livePathsOfProjects,
  shareImageOfPageProjects,
} from './PageProjects';
import { PAGE_PROJECTS_QUERY } from './PageProjects.graphql';

vi.mock('@/apis/server/graphql/Graphql.server', () => ({
  executeGraphql: vi.fn<typeof executeGraphql>(),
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

const PROJECTS = PAGE_PROJECT_MOCK.pageProjectList.data;

function answer(
  pageProjects: unknown = PAGE_PROJECTS_MOCK.pageProjects,
  data: readonly unknown[] = PROJECTS,
) {
  vi.mocked(executeGraphql).mockResolvedValue({ pageProjects, pageProjectList: { data } });
}

beforeEach(() => {
  vi.clearAllMocks();
  answer();
});

describe('PageProjects (AM-20)', () => {
  it('asks one query with its mock key', async () => {
    render(await PageProjects());
    expect(executeGraphql).toHaveBeenCalledTimes(1);
    expect(executeGraphql).toHaveBeenCalledWith(
      PAGE_PROJECTS_QUERY,
      expect.objectContaining({ mock: 'page-projects' }),
    );
  });

  it('shows the way back, the title as h1, the lead and one link row per project', async () => {
    render(await PageProjects());
    expect(screen.getByRole('link', { name: /Back to About me/ })).toHaveAttribute(
      'href',
      '/about-me',
    );
    expect(screen.getByRole('heading', { level: 1, name: 'All projects' })).toBeInTheDocument();
    expect(screen.getByText(PAGE_PROJECTS_MOCK.pageProjects.introduction)).toBeInTheDocument();
    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(PROJECTS.length);
    const first = PROJECTS[0]!;
    expect(within(rows[0]!).getByRole('link', { name: first.name })).toHaveAttribute(
      'href',
      `/about-me/projects/${first.documentId}`,
    );
    expect(within(rows[0]!).getByText(first.summary)).toBeInTheDocument();
    expect(within(rows[0]!).getByText(/Developer/)).toBeInTheDocument();
  });

  it('holds no slider, filter or search', async () => {
    render(await PageProjects());
    expect(screen.queryByRole('searchbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox')).not.toBeInTheDocument();
  });

  it('is the not-found page while the type is not published or no project is', async () => {
    answer(null);
    await expect(PageProjects()).rejects.toThrow('NEXT_NOT_FOUND');
    answer(PAGE_PROJECTS_MOCK.pageProjects, []);
    await expect(PageProjects()).rejects.toThrow('NEXT_NOT_FOUND');
  });

  it('leaves out the back link without its text', async () => {
    answer({ ...PAGE_PROJECTS_MOCK.pageProjects, backLabel: ' ' });
    render(await PageProjects());
    expect(screen.queryByRole('link', { name: /Back/ })).not.toBeInTheDocument();
  });
});

describe('PageProjects metadata (AM-19)', () => {
  it('takes the title and description from the page type', async () => {
    await generateMetadata();
    const { title, introduction } = PAGE_PROJECTS_MOCK.pageProjects;
    expect(pageMetadataOf).toHaveBeenCalledWith({
      path: '/about-me/projects',
      title,
      description: introduction,
      imageAlt: title,
      stored: null,
      hideSearchEngine: null,
    });
  });

  it('sends no tags of its own and answers 404 for the picture while the page is unpublished', async () => {
    answer(null);
    expect(await generateMetadata()).toEqual({});
    expect((await shareImageOfPageProjects()).status).toBe(404);
  });

  it('draws the share picture from the title', async () => {
    await shareImageOfPageProjects();
    expect(shareImageOf).toHaveBeenCalledWith({ title: PAGE_PROJECTS_MOCK.pageProjects.title });
  });

  it('renders a breadcrumb block', async () => {
    const { container } = render(await PageProjects());
    expect(container.querySelector('script[type="application/ld+json"]')?.textContent).toContain(
      'BreadcrumbList',
    );
    expect(breadcrumbOf).toHaveBeenCalledWith([
      { name: PAGE_PROJECTS_MOCK.pageProjects.title, path: '/about-me/projects' },
    ]);
  });

  it('hands the stored page metadata to the metadata owner (AM-21)', async () => {
    answer({
      ...PAGE_PROJECTS_MOCK.pageProjects,
      metadata: { title: 'Stored' },
      hideSearchEngine: true,
    });
    await generateMetadata();
    expect(pageMetadataOf).toHaveBeenCalledWith(
      expect.objectContaining({ stored: { title: 'Stored' }, hideSearchEngine: true }),
    );
  });
});

describe('livePathsOfProjects (AM-11)', () => {
  it('lists the list page while it answers 200', async () => {
    expect(await livePathsOfProjects()).toEqual(['/about-me/projects']);
  });

  it('lists nothing while the page is not published', async () => {
    answer(null);
    expect(await livePathsOfProjects()).toEqual([]);
  });

  it('lists nothing while hideSearchEngine is on, and lists it again after', async () => {
    answer({ ...PAGE_PROJECTS_MOCK.pageProjects, hideSearchEngine: true });
    expect(await livePathsOfProjects()).toEqual([]);
    answer({ ...PAGE_PROJECTS_MOCK.pageProjects, hideSearchEngine: false });
    expect(await livePathsOfProjects()).toEqual(['/about-me/projects']);
  });

  it('lists nothing while no project shows', async () => {
    answer(PAGE_PROJECTS_MOCK.pageProjects, []);
    expect(await livePathsOfProjects()).toEqual([]);
  });
});
