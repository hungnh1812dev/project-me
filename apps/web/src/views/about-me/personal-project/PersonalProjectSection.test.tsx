import { render, screen, within } from '@testing-library/react';

import { PAGE_PROJECT_PERSONAL_MOCK } from '@/apis/server/graphql/mocks/PageProjectPersonal.mock';

import {
  personalProjectOf,
  type PageProjectPersonalContent,
  type PersonalProjectView,
} from '../PageAboutMe.graphql';
import { PersonalProjectSection } from './PersonalProjectSection';

const PERSONAL =
  PAGE_PROJECT_PERSONAL_MOCK.pageProjectPersonal as unknown as PageProjectPersonalContent;
const PICTURE = {
  url: 'https://example.com/a.png',
  alt: 'The schema builder',
  width: 800,
  height: 500,
};

function viewOf(change: Partial<PageProjectPersonalContent> = {}): PersonalProjectView {
  const view = personalProjectOf({ ...PERSONAL, ...change });
  if (view === null) throw new Error('the band has no data');
  return view;
}

describe('PersonalProjectSection', () => {
  it('shows the title, the text, the two links, the steps in order and the highlights', () => {
    render(<PersonalProjectSection personalProject={viewOf()} />);
    expect(
      screen.getByRole('heading', { level: 2, name: PERSONAL.cardTitle! }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Read the story' })).toHaveAttribute(
      'href',
      '/about-me/personal',
    );
    expect(screen.getByRole('link', { name: 'View the repository' })).toHaveAttribute(
      'rel',
      'noopener noreferrer',
    );
    const steps = within(screen.getAllByRole('list')[0]!).getAllByRole('heading', { level: 3 });
    expect(steps.map((step) => step.textContent)).toEqual(['1. Define', '2. Write', '3. Read']);
    expect(screen.getByText('Typed content')).toBeInTheDocument();
  });

  it('puts an arrow, hidden from assistive tech, between each two steps', () => {
    const { container } = render(<PersonalProjectSection personalProject={viewOf()} />);
    const arrows = container.querySelectorAll('ol > li[aria-hidden="true"]');
    expect(arrows).toHaveLength(2);
    expect(arrows[0]?.querySelector('svg')).toHaveClass('rotate-180', 'lg:rotate-90');
  });

  it('shows a step picture with its stored alternative text and its size reserved', () => {
    const steps = [{ componentUid: 's', title: 'Define', description: null, image: PICTURE }];
    render(<PersonalProjectSection personalProject={viewOf({ steps })} />);
    const picture = screen.getByRole('img', { name: 'The schema builder' });
    expect(picture).toHaveAttribute('width', '800');
    expect(picture).toHaveAttribute('height', '500');
  });

  it('leaves out the links, the steps and the highlights that have no data', () => {
    render(
      <PersonalProjectSection
        personalProject={viewOf({
          pageButton: null,
          repositoryLink: null,
          steps: [],
          highlights: [],
        })}
      />,
    );
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    expect(screen.queryByRole('list')).not.toBeInTheDocument();
  });
});
