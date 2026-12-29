import { render, screen, within } from '@testing-library/react';

import { executeGraphql } from '@/apis/server/graphql/Graphql.server';
import { PAGE_PROJECT_PERSONAL_MOCK } from '@/apis/server/graphql/mocks/PageProjectPersonal.mock';

import PageProjectPersonal from './PageProjectPersonal';
import { PAGE_PROJECT_PERSONAL_QUERY } from './PageProjectPersonal.graphql';

vi.mock('@/apis/server/graphql/Graphql.server', () => ({
  executeGraphql: vi.fn<typeof executeGraphql>(),
}));
vi.mock('next/navigation', () => ({
  notFound: vi.fn<() => never>(() => {
    throw new Error('NEXT_NOT_FOUND');
  }),
}));

const CONTENT = PAGE_PROJECT_PERSONAL_MOCK.pageProjectPersonal;

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubGlobal(
    'matchMedia',
    vi.fn<typeof window.matchMedia>(
      (query) =>
        ({
          matches: false,
          media: query,
          addEventListener: vi.fn<() => void>(),
          removeEventListener: vi.fn<() => void>(),
        }) as unknown as MediaQueryList,
    ),
  );
  vi.mocked(executeGraphql).mockResolvedValue({ pageProjectPersonal: CONTENT });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('PageProjectPersonal (AM-13 to AM-15)', () => {
  it('asks one query with its mock key', async () => {
    render(await PageProjectPersonal());
    expect(executeGraphql).toHaveBeenCalledTimes(1);
    expect(executeGraphql).toHaveBeenCalledWith(
      PAGE_PROJECT_PERSONAL_QUERY,
      expect.objectContaining({ mock: 'page-project-personal' }),
    );
  });

  it('shows the way back, the title as the one h1, the lead and the repository link', async () => {
    render(await PageProjectPersonal());
    expect(screen.getByRole('link', { name: /Back to About me/ })).toHaveAttribute(
      'href',
      '/about-me',
    );
    expect(screen.getByRole('heading', { level: 1, name: 'Harbor' })).toBeInTheDocument();
    expect(screen.getByText(/Harbor is a small content engine/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /View the repository/ })).toHaveAttribute(
      'href',
      'https://example.com/harbor',
    );
  });

  it('draws each section under its own h2 with its anchor as id, with the menu linking to it', async () => {
    render(await PageProjectPersonal());
    const overview = screen.getByRole('region', { name: 'Overview' });
    expect(overview).toHaveAttribute('id', 'overview');
    expect(within(overview).getByText(/keeps content and presentation apart/)).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'Built with' })).getByText('TypeScript'),
    ).toBeInTheDocument();
    const menu = screen.getByRole('navigation', { name: 'On this page' });
    expect(
      within(menu)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).toEqual(['#overview', '#built-with']);
  });

  it('shows a section without a valid anchor in the page and not in the menu', async () => {
    vi.mocked(executeGraphql).mockResolvedValue({
      pageProjectPersonal: {
        ...CONTENT,
        sections: [{ ...CONTENT.sections[0], anchor: 'Not Valid' }, CONTENT.sections[1]],
      },
    });
    render(await PageProjectPersonal());
    expect(screen.getByRole('heading', { level: 2, name: 'Overview' })).toBeInTheDocument();
    const menu = screen.getByRole('navigation', { name: 'On this page' });
    expect(within(menu).getAllByRole('link')).toHaveLength(1);
  });

  it('is the not-found page while the type is not published', async () => {
    vi.mocked(executeGraphql).mockResolvedValue({ pageProjectPersonal: null });
    await expect(PageProjectPersonal()).rejects.toThrow('NEXT_NOT_FOUND');
  });
});
