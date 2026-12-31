import { render, screen } from '@testing-library/react';

import { executeGraphql } from '@/apis/server/graphql/Graphql.server';
import { MOCK_VIEW } from '@/apis/server/graphql/mocks/MockView';
import { PAGE_PROJECT_MOCK } from '@/apis/server/graphql/mocks/PageProject.mock';
import { PAGE_PROJECTS_MOCK } from '@/apis/server/graphql/mocks/PageProjects.mock';
import { shareImageOf } from '@/features/about-me/ShareImage.server';
import { breadcrumbOf } from '@/features/about-me/StructuredData';
import { pageMetadataOf, pageUrlOf } from '@/features/page-metadata/PageMetadata.server';

import PageProject, {
  generateMetadata,
  livePathsOfProjectPages,
  shareImageOfPageProject,
} from './PageProject';
import { PAGE_PROJECT_QUERY, PROJECT_PAGES_QUERY } from './PageProject.graphql';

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

const LIST = PAGE_PROJECT_MOCK.pageProjectList.data;
const FIRST = LIST[0]!;
const SECOND = LIST[1]!;
const BARE = LIST[LIST.length - 1]!;
const MOCK = MOCK_VIEW['page-project'];

function answer(overrides: Record<string, unknown> = {}) {
  vi.mocked(executeGraphql).mockResolvedValue({ ...MOCK, ...overrides });
}

const paramsOf = (documentId: string) => ({ params: Promise.resolve({ documentId }) });

async function renderPage(documentId: string = FIRST.documentId) {
  return render(await PageProject(paramsOf(documentId)));
}

beforeEach(() => {
  vi.clearAllMocks();
  answer();
});

describe('PageProject (AM-7)', () => {
  it('asks one query with the id and its mock key', async () => {
    await renderPage();
    expect(executeGraphql).toHaveBeenCalledTimes(1);
    expect(executeGraphql).toHaveBeenCalledWith(
      PAGE_PROJECT_QUERY,
      expect.objectContaining({
        mock: 'page-project',
        variables: { documentId: FIRST.documentId },
      }),
    );
  });

  it('shows the parts in order: back link, name, introduction, story, facts, next project', async () => {
    const { container } = await renderPage();
    expect(screen.getByRole('link', { name: /All projects/ })).toHaveAttribute(
      'href',
      '/about-me/projects',
    );
    expect(screen.getByRole('heading', { level: 1, name: FIRST.name })).toBeInTheDocument();
    for (const label of ['Challenge', 'Approach', 'Outcome', 'Work']) {
      expect(screen.getByRole('heading', { name: label })).toBeInTheDocument();
    }
    expect(screen.getByText('Keeping a large screen readable on a small one.')).toBeInTheDocument();
    expect(screen.getByText('Developer')).toBeInTheDocument();
    expect(screen.getByText('TypeScript, React, PostgreSQL')).toBeInTheDocument();
    const live = screen.getByRole('link', { name: /Open the live site/ });
    expect(live).toHaveAttribute('href', 'https://example.com');
    expect(live).toHaveAttribute('rel', 'noopener noreferrer');
    expect(live.closest('dl')).toBeNull();
    expect(screen.getByRole('link', { name: new RegExp(SECOND.name) })).toHaveAttribute(
      'href',
      `/about-me/projects/${SECOND.documentId}`,
    );
    expect(
      container
        .querySelector('h1')!
        .compareDocumentPosition(screen.getByRole('heading', { name: 'Challenge' })) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('wraps the next link from the last project to the first', async () => {
    answer({ pageProject: BARE });
    await renderPage(BARE.documentId);
    expect(screen.getByRole('link', { name: new RegExp(FIRST.name) })).toHaveAttribute(
      'href',
      `/about-me/projects/${FIRST.documentId}`,
    );
  });

  it('leaves out empty parts: no work, role, technologies or link', async () => {
    answer({ pageProject: { ...BARE, techStack: [], challenge: '' } });
    await renderPage(BARE.documentId);
    expect(screen.queryByRole('heading', { name: 'Work' })).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Challenge' })).not.toBeInTheDocument();
    expect(screen.queryByRole('complementary')).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: /Open the live site/ })).not.toBeInTheDocument();
  });

  it('has no next link with one project and no list link while page-projects is unpublished', async () => {
    answer({
      pageProjects: null,
      pageProjectList: { data: [FIRST] },
    });
    await renderPage();
    expect(screen.queryByRole('link', { name: /All projects/ })).not.toBeInTheDocument();
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument();
  });

  it('answers 404 for a malformed id without a read', async () => {
    await expect(PageProject(paramsOf('not-an-id'))).rejects.toThrow('NEXT_NOT_FOUND');
    await expect(PageProject(paramsOf(`${FIRST.documentId}/x`))).rejects.toThrow('NEXT_NOT_FOUND');
    expect(executeGraphql).not.toHaveBeenCalled();
  });

  it('answers 404 for an unknown or unpublished id', async () => {
    answer({ pageProject: null });
    await expect(PageProject(paramsOf(FIRST.documentId))).rejects.toThrow('NEXT_NOT_FOUND');
  });
});

describe('PageProject metadata (AM-19)', () => {
  it('takes the title from the name, the description from the summary and draws the picture without a cover', async () => {
    await generateMetadata(paramsOf(FIRST.documentId));
    expect(pageMetadataOf).toHaveBeenCalledWith({
      path: `/about-me/projects/${FIRST.documentId}`,
      title: FIRST.name,
      description: FIRST.summary,
      imageUrl: null,
      imageAlt: FIRST.name,
      stored: null,
      hideSearchEngine: null,
    });
  });

  it('uses the cover as the share picture, with its alternative text', async () => {
    const cover = {
      url: 'https://res.cloudinary.com/x/cover.png',
      alt: 'The console',
      width: 1,
      height: 1,
    };
    answer({
      pageProject: { ...PAGE_PROJECT_MOCK.pageProjectList.data[0], cover },
    });
    await generateMetadata(paramsOf(FIRST.documentId));
    expect(pageMetadataOf).toHaveBeenCalledWith(
      expect.objectContaining({ imageUrl: cover.url, imageAlt: 'The console' }),
    );
  });

  it('sends no tags for a malformed or unknown id', async () => {
    expect(await generateMetadata(paramsOf('not-an-id'))).toEqual({});
    answer({ pageProject: null });
    expect(await generateMetadata(paramsOf(FIRST.documentId))).toEqual({});
    expect(pageMetadataOf).not.toHaveBeenCalled();
    expect((await shareImageOfPageProject(paramsOf('not-an-id'))).status).toBe(404);
    expect((await shareImageOfPageProject(paramsOf(FIRST.documentId))).status).toBe(404);
  });

  it('draws the share picture from the name, role and technologies', async () => {
    await shareImageOfPageProject(paramsOf(FIRST.documentId));
    expect(shareImageOf).toHaveBeenCalledWith(
      expect.objectContaining({ title: FIRST.name, subtitle: FIRST.role }),
    );
  });

  it('renders a breadcrumb block of the list and the project', async () => {
    const { container } = await renderPage();
    expect(container.querySelector('script[type="application/ld+json"]')?.textContent).toContain(
      'BreadcrumbList',
    );
    expect(breadcrumbOf).toHaveBeenCalledWith([
      { name: PAGE_PROJECTS_MOCK.pageProjects.title, path: '/about-me/projects' },
      { name: FIRST.name, path: `/about-me/projects/${FIRST.documentId}` },
    ]);
  });

  it("hands the project's own stored page metadata to the metadata owner (AM-21)", async () => {
    answer({
      pageProject: { ...MOCK.pageProject, metadata: { title: 'Stored' }, hideSearchEngine: true },
    });
    await generateMetadata(paramsOf(FIRST.documentId));
    expect(pageMetadataOf).toHaveBeenCalledWith(
      expect.objectContaining({ stored: { title: 'Stored' }, hideSearchEngine: true }),
    );
  });
});

describe('livePathsOfProjectPages (AM-11)', () => {
  it('lists one address per shown project in sortOrder, with its own query and mock key', async () => {
    answer({ pageProjects: null });
    const paths = await livePathsOfProjectPages();
    expect(paths).toEqual(LIST.map(({ documentId }) => `/about-me/projects/${documentId}`));
    expect(executeGraphql).toHaveBeenCalledWith(
      PROJECT_PAGES_QUERY,
      expect.objectContaining({ mock: 'page-project' }),
    );
  });

  it('leaves out a nameless project and orders by sortOrder', async () => {
    vi.mocked(executeGraphql).mockResolvedValue({
      pageProjectList: {
        data: [
          { documentId: 'b', name: 'B', sortOrder: 2 },
          { documentId: 'x', name: '  ', sortOrder: 0 },
          { documentId: 'a', name: 'A', sortOrder: 1 },
        ],
      },
    });
    expect(await livePathsOfProjectPages()).toEqual([
      '/about-me/projects/a',
      '/about-me/projects/b',
    ]);
  });

  it('selects hideSearchEngine of each project and leaves out the ones marked so', async () => {
    vi.mocked(executeGraphql).mockResolvedValue({
      pageProjectList: {
        data: [
          { documentId: 'a', name: 'A', sortOrder: 1, hideSearchEngine: true },
          { documentId: 'b', name: 'B', sortOrder: 2, hideSearchEngine: false },
          { documentId: 'c', name: 'C', sortOrder: 3, hideSearchEngine: null },
          { documentId: 'd', name: 'D', sortOrder: 4 },
        ],
      },
    });
    expect(PROJECT_PAGES_QUERY).toMatch(/hideSearchEngine/);
    expect(PROJECT_PAGES_QUERY).not.toMatch(/metadata/);
    expect(await livePathsOfProjectPages()).toEqual([
      '/about-me/projects/b',
      '/about-me/projects/c',
      '/about-me/projects/d',
    ]);
  });

  it('lists nothing with no project', async () => {
    vi.mocked(executeGraphql).mockResolvedValue({ pageProjectList: null });
    expect(await livePathsOfProjectPages()).toEqual([]);
  });
});
