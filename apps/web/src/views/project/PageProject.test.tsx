import { render, screen } from '@testing-library/react';

import { executeGraphql } from '@/apis/server/graphql/Graphql.server';
import { MOCK_VIEW } from '@/apis/server/graphql/mocks/MockView';
import { PAGE_PROJECT_MOCK } from '@/apis/server/graphql/mocks/PageProject.mock';

import PageProject from './PageProject';
import { PAGE_PROJECT_QUERY } from './PageProject.graphql';

vi.mock('@/apis/server/graphql/Graphql.server', () => ({
  executeGraphql: vi.fn<typeof executeGraphql>(),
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
