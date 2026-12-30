import { render, screen, within } from '@testing-library/react';

import { PAGE_PROJECT_PERSONAL_MOCK } from '@/apis/server/graphql/mocks/PageProjectPersonal.mock';

import type { PageProjectPersonalContent } from '../PageAboutMe.graphql';
import {
  personalProjectOf,
  PersonalProjectSection,
  type PersonalProjectView,
} from './PersonalProjectSection';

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
    expect(screen.getByRole('link', { name: PERSONAL.pageButton! })).toHaveAttribute(
      'href',
      '/about-me/personal',
    );
    expect(screen.getByRole('link', { name: PERSONAL.repositoryLabel! })).toHaveAttribute(
      'rel',
      'noopener noreferrer',
    );
    const steps = within(screen.getAllByRole('list')[0]!).getAllByRole('heading', { level: 3 });
    expect(steps.map((step) => step.textContent)).toEqual([
      '1. Define',
      '2. Write and publish',
      '3. Read',
    ]);
    expect(screen.getByText('Access by field')).toBeInTheDocument();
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

describe('personalProjectOf (AM-5)', () => {
  const withPersonal = (
    change: Partial<PageProjectPersonalContent>,
  ): PageProjectPersonalContent => ({
    ...PERSONAL,
    ...change,
  });

  it('is null while the type is not published', () => {
    expect(personalProjectOf(null)).toBeNull();
    expect(personalProjectOf(undefined)).toBeNull();
  });

  it('takes the band from the type: title, text, links, steps and highlights', () => {
    const view = personalProjectOf(PERSONAL);
    expect(view?.title).toBe(PERSONAL.cardTitle);
    expect(view?.pageLink).toEqual({ label: PERSONAL.pageButton, href: '/about-me/personal' });
    expect(view?.repositoryLink).toEqual({
      label: PERSONAL.repositoryLabel,
      href: 'https://example.com/abyss',
    });
    expect(view?.steps.map((step) => step.title)).toEqual(['Define', 'Write and publish', 'Read']);
    expect(view?.highlights).toHaveLength(4);
  });

  it('leaves the repository link out when its address is not safe or its label is empty', () => {
    expect(
      personalProjectOf(withPersonal({ repositoryLink: 'javascript:alert(1)' }))?.repositoryLink,
    ).toBeNull();
    expect(personalProjectOf(withPersonal({ repositoryLabel: ' ' }))?.repositoryLink).toBeNull();
  });

  it('leaves the page link out without its text', () => {
    expect(personalProjectOf(withPersonal({ pageButton: null }))?.pageLink).toBeNull();
  });

  it('keeps a step with only a picture and drops one with nothing, and a picture with no address', () => {
    const picture = { url: 'https://example.com/a.png', alt: 'A', width: 4, height: 3 };
    const steps = [
      { componentUid: 'a', title: null, description: null, image: picture },
      { componentUid: 'b', title: ' ', description: null, image: null },
      { componentUid: 'c', title: 'C', description: null, image: { ...picture, url: null } },
    ];
    const view = personalProjectOf(withPersonal({ steps }));
    expect(view?.steps.map((step) => step.componentUid)).toEqual(['a', 'c']);
    expect(view?.steps[1]?.image).toBeNull();
  });

  it('is null when nothing in it has text', () => {
    expect(
      personalProjectOf({
        cardTitle: ' ',
        cardDescription: null,
        pageButton: 'Read',
        repositoryLabel: null,
        repositoryLink: null,
        steps: [],
        highlights: [{ componentUid: 'h', title: null, description: ' ' }],
      }),
    ).toBeNull();
  });
});
