import { render, screen } from '@testing-library/react';

import { PAGE_CV_MOCK } from '@/apis/server/graphql/mocks/PageCv.mock';
import { PAGE_CV_B_MOCK } from '@/apis/server/graphql/mocks/PageCvB.mock';

import type { PageCvB } from '../PageCvB.graphql';
import { FeaturedProjectSection } from './FeaturedProjectSection';

const TEXT = PAGE_CV_MOCK.cvCommonText.text;
const cvOf = (overrides: Partial<PageCvB['featuredProject'] & object> | null): PageCvB => ({
  ...PAGE_CV_B_MOCK.pageCvB,
  featuredProject:
    overrides === null
      ? null
      : {
          ...(PAGE_CV_B_MOCK.pageCvB.featuredProject as NonNullable<PageCvB['featuredProject']>),
          ...overrides,
        },
});

describe('FeaturedProjectSection', () => {
  it('is one article with an h3 under the h2', () => {
    render(<FeaturedProjectSection cv={cvOf({})} text={TEXT} />);
    expect(
      screen.getByRole('heading', { level: 2, name: TEXT.featuredProject ?? '' }),
    ).toBeInTheDocument();
    const article = screen.getByRole('article');
    expect(article).toContainElement(screen.getByRole('heading', { level: 3 }));
  });

  it('writes the role beside the name, the context below and the period and team size as chips', () => {
    render(<FeaturedProjectSection cv={cvOf({ teamSize: 6 })} text={TEXT} />);
    const role = screen.getByText('Senior Frontend Developer and Reviewer');
    expect(role.parentElement).toContainElement(screen.getByRole('heading', { level: 3 }));
    expect(screen.getByText('Northwind Studio').tagName).toBe('P');
    expect(screen.getByText('03/2025 - 12/2025')).toBeInTheDocument();
    expect(screen.getByText(`${TEXT.teamSize} 6`)).toBeInTheDocument();
  });

  it('shows the spotlight badge only with a label', () => {
    const { rerender } = render(<FeaturedProjectSection cv={cvOf({})} text={TEXT} />);
    expect(screen.getByText(TEXT.spotlight ?? '')).toBeInTheDocument();
    rerender(<FeaturedProjectSection cv={cvOf({})} text={{ ...TEXT, spotlight: null }} />);
    expect(screen.queryByText(TEXT.spotlight ?? '')).not.toBeInTheDocument();
  });

  it('keeps impact bullets as a list and technologies as text', () => {
    render(<FeaturedProjectSection cv={cvOf({})} text={TEXT} />);
    expect(screen.getAllByRole('listitem').length).toBeGreaterThan(0);
    expect(screen.getByText('Next.js')).toBeInTheDocument();
  });

  it('links only http(s) addresses, with the full address as text', () => {
    render(
      <FeaturedProjectSection
        cv={cvOf({ liveLink: 'https://a.example.com', repositoryLink: 'javascript:alert(1)' })}
        text={TEXT}
      />,
    );
    expect(screen.getByRole('link', { name: 'https://a.example.com' })).toHaveAttribute(
      'rel',
      'noopener noreferrer',
    );
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.getByText('javascript:alert(1)')).toBeInTheDocument();
  });

  it('is left out with no featured project', () => {
    const { container } = render(<FeaturedProjectSection cv={cvOf(null)} text={TEXT} />);
    expect(container).toBeEmptyDOMElement();
  });
});
