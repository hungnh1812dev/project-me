import { render, screen } from '@testing-library/react';

import { PAGE_CV_MOCK } from '@/apis/server/graphql/mocks/PageCv.mock';
import { PAGE_CV_B_MOCK } from '@/apis/server/graphql/mocks/PageCvB.mock';

import { FeaturedProjectSection } from './FeaturedProjectSection';
import type { PageCvB } from './PageCvB.graphql';

const TEXT = PAGE_CV_MOCK.cvCommonText;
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

  it('writes role, company, period and team size on one separated line', () => {
    render(<FeaturedProjectSection cv={cvOf({ teamSize: 6 })} text={TEXT} />);
    expect(
      screen.getByText(
        `Senior Frontend Developer and Reviewer | Northwind Studio | 03/2025 - 12/2025 | ${TEXT.teamSize} 6`,
      ),
    ).toBeInTheDocument();
  });

  it('keeps impact bullets as a list and technologies as text', () => {
    render(<FeaturedProjectSection cv={cvOf({})} text={TEXT} />);
    expect(screen.getAllByRole('listitem').length).toBeGreaterThan(0);
    expect(screen.getByText(/React, Next\.js, TypeScript/)).toBeInTheDocument();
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
