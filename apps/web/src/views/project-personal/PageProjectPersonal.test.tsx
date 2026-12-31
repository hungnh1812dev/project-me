import { render, screen, within } from '@testing-library/react';

import { executeGraphql } from '@/apis/server/graphql/Graphql.server';
import { PAGE_PROJECT_PERSONAL_MOCK } from '@/apis/server/graphql/mocks/PageProjectPersonal.mock';
import { shareImageOf } from '@/features/about-me/ShareImage.server';
import { breadcrumbOf } from '@/features/about-me/StructuredData';
import { pageMetadataOf, pageUrlOf } from '@/features/page-metadata/PageMetadata.server';

import { blockViewOf } from './blocks/SectionBlock';
import PageProjectPersonal, {
  generateMetadata,
  livePathsOfProjectPersonal,
  shareImageOfPageProjectPersonal,
} from './PageProjectPersonal';
import { PAGE_PROJECT_PERSONAL_QUERY } from './PageProjectPersonal.graphql';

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

const CONTENT = PAGE_PROJECT_PERSONAL_MOCK.pageProjectPersonal;
const SECTIONS = CONTENT.sections;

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
    expect(screen.getByRole('link', { name: /About me/ })).toHaveAttribute('href', '/about-me');
    expect(screen.getByRole('heading', { level: 1, name: 'Abyss' })).toBeInTheDocument();
    expect(screen.getByText(/A headless CMS with field-level permissions/)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /View repository/ })).toHaveAttribute(
      'href',
      'https://example.com/abyss',
    );
  });

  it('draws each section under its own h2 with its anchor as id, with the menu linking to it', async () => {
    render(await PageProjectPersonal());
    const idea = screen.getByRole('region', { name: 'What it is' });
    expect(idea).toHaveAttribute('id', 'abyss-idea');
    expect(within(idea).getByText(/Abyss is a headless CMS/)).toBeInTheDocument();
    expect(
      within(screen.getByRole('region', { name: 'Built with' })).getByText(
        'Jest, Testcontainers, Vitest, Playwright',
      ),
    ).toBeInTheDocument();
    const menu = screen.getByRole('navigation', { name: 'On this page' });
    expect(
      within(menu)
        .getAllByRole('link')
        .map((link) => link.getAttribute('href')),
    ).toEqual(SECTIONS.map((section) => `#${section.anchor}`));
  });

  it('shows a section without a valid anchor in the page and not in the menu', async () => {
    vi.mocked(executeGraphql).mockResolvedValue({
      pageProjectPersonal: {
        ...CONTENT,
        sections: [{ ...CONTENT.sections[0], anchor: 'Not Valid' }, ...CONTENT.sections.slice(1)],
      },
    });
    render(await PageProjectPersonal());
    expect(screen.getByRole('heading', { level: 2, name: 'What it is' })).toBeInTheDocument();
    const menu = screen.getByRole('navigation', { name: 'On this page' });
    expect(within(menu).getAllByRole('link')).toHaveLength(SECTIONS.length - 1);
  });

  it('holds every section of AM-16, in order, each under the menu group of its part', () => {
    expect(SECTIONS.map((section) => [section.menuGroup, section.anchor])).toEqual([
      ['Overview', 'abyss-idea'],
      ['Overview', 'abyss-architecture'],
      ['How it works', 'abyss-content'],
      ['How it works', 'abyss-editing'],
      ['How it works', 'abyss-access'],
      ['How it works', 'abyss-signin'],
      ['How it works', 'abyss-media'],
      ['How it works', 'abyss-site'],
      ['How it works', 'abyss-reviewer'],
      ['Behind it', 'abyss-release'],
      ['Behind it', 'abyss-stack'],
    ]);
  });

  it('draws every block of the mock: none is left out and nothing is logged', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const blocks = SECTIONS.flatMap((section) =>
      section.blocks.map((block) => blockViewOf(block, section.title)),
    );
    expect(blocks.every((view) => view !== null)).toBe(true);
    expect(warn).not.toHaveBeenCalled();
    const kinds = new Set(blocks.map((view) => view?.kind));
    expect([...kinds].sort()).toEqual(
      ['flow', 'layers', 'points', 'roles', 'sequence', 'table', 'text'].sort(),
    );
    warn.mockRestore();
  });

  it('keeps to RULES "Must" 5: no duration, limit, env key, route or host in the text', () => {
    const text = JSON.stringify(SECTIONS);
    expect(text).not.toMatch(/\b\d+\s?(?:s|sec|seconds?|min|minutes?|h|hours?|days?)\b/i);
    expect(text).not.toMatch(/\b[A-Z]{2,}(?:_[A-Z0-9]+)+\b/);
    expect(text).not.toMatch(/https?:\/\/|\bat most\b|\bup to\b|\bknown gap\b|\/[a-z-]+\/[a-z-]+/i);
  });

  it('is the not-found page while the type is not published', async () => {
    vi.mocked(executeGraphql).mockResolvedValue({ pageProjectPersonal: null });
    await expect(PageProjectPersonal()).rejects.toThrow('NEXT_NOT_FOUND');
  });
});

describe('PageProjectPersonal metadata (AM-19)', () => {
  it('takes the title and description from the page type', async () => {
    await generateMetadata();
    expect(pageMetadataOf).toHaveBeenCalledWith({
      path: '/about-me/personal',
      title: CONTENT.title,
      description: CONTENT.introduction,
      imageAlt: CONTENT.title,
      stored: null,
      hideSearchEngine: null,
    });
  });

  it('sends no tags of its own and answers 404 for the picture while the page is unpublished', async () => {
    vi.mocked(executeGraphql).mockResolvedValue({ pageProjectPersonal: null });
    expect(await generateMetadata()).toEqual({});
    expect((await shareImageOfPageProjectPersonal()).status).toBe(404);
  });

  it('draws the share picture from the title', async () => {
    await shareImageOfPageProjectPersonal();
    expect(shareImageOf).toHaveBeenCalledWith({ title: CONTENT.title });
  });

  it('renders a breadcrumb block', async () => {
    const { container } = render(await PageProjectPersonal());
    expect(container.querySelector('script[type="application/ld+json"]')?.textContent).toContain(
      'BreadcrumbList',
    );
    expect(breadcrumbOf).toHaveBeenCalledWith([
      { name: CONTENT.title, path: '/about-me/personal' },
    ]);
  });

  it('hands the stored page metadata to the metadata owner (AM-21)', async () => {
    vi.mocked(executeGraphql).mockResolvedValue({
      pageProjectPersonal: { ...CONTENT, metadata: { title: 'Stored' }, hideSearchEngine: true },
    });
    await generateMetadata();
    expect(pageMetadataOf).toHaveBeenCalledWith(
      expect.objectContaining({ stored: { title: 'Stored' }, hideSearchEngine: true }),
    );
  });
});

describe('livePathsOfProjectPersonal (AM-11)', () => {
  it('lists /about-me/personal while the page answers 200', async () => {
    vi.mocked(executeGraphql).mockResolvedValue(PAGE_PROJECT_PERSONAL_MOCK);
    expect(await livePathsOfProjectPersonal()).toEqual(['/about-me/personal']);
  });

  it('lists nothing while the page is not published', async () => {
    vi.mocked(executeGraphql).mockResolvedValue({ pageProjectPersonal: null });
    expect(await livePathsOfProjectPersonal()).toEqual([]);
  });

  it('lists nothing while hideSearchEngine is on, and lists it again after', async () => {
    const page = PAGE_PROJECT_PERSONAL_MOCK.pageProjectPersonal;
    vi.mocked(executeGraphql).mockResolvedValue({
      pageProjectPersonal: { ...page, hideSearchEngine: true },
    });
    expect(await livePathsOfProjectPersonal()).toEqual([]);
    vi.mocked(executeGraphql).mockResolvedValue({
      pageProjectPersonal: { ...page, hideSearchEngine: false },
    });
    expect(await livePathsOfProjectPersonal()).toEqual(['/about-me/personal']);
  });
});
