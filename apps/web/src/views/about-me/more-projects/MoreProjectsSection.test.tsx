import { render, screen } from '@testing-library/react';

import { PAGE_PROJECT_MOCK } from '@/apis/server/graphql/mocks/PageProject.mock';

import type { MoreProjectsView, PageAboutMeProject } from '../PageAboutMe.graphql';
import { MoreProjectsSection, positionTextOf } from './MoreProjectsSection';

const PROJECTS = PAGE_PROJECT_MOCK.pageProjectList.data.slice(
  2,
  12,
) as unknown as PageAboutMeProject[];

const VIEW: MoreProjectsView = {
  title: 'More projects',
  projects: PROJECTS,
  previousLabel: 'Previous projects',
  nextLabel: 'Next projects',
  allProjects: { label: 'All projects', total: 13 },
};

describe('positionTextOf', () => {
  it('names the cards in view', () => {
    expect(positionTextOf(0, 3, 10)).toBe('1-3 / 10');
    expect(positionTextOf(3, 3, 10)).toBe('4-6 / 10');
  });

  it('stops at the last card', () => {
    expect(positionTextOf(7, 3, 10)).toBe('8-10 / 10');
    expect(positionTextOf(9, 1, 10)).toBe('10 / 10');
  });

  it('reads one card as a single number', () => {
    expect(positionTextOf(4, 1, 10)).toBe('5 / 10');
  });
});

describe('MoreProjectsSection', () => {
  it('renders every card as one link to its project, named by the project', () => {
    render(<MoreProjectsSection moreProjects={VIEW} />);
    const links = screen.getAllByRole('link', { name: /^(?!All projects)/ });
    expect(links).toHaveLength(PROJECTS.length);
    const first = links[0];
    expect(first).toHaveAttribute('href', `/about-me/projects/${PROJECTS[0]?.documentId}`);
    // WCAG 2.5.3: the accessible name holds the visible text, so no aria-labelledby narrows it.
    expect(first).not.toHaveAttribute('aria-labelledby');
    expect(first).toHaveAccessibleName(expect.stringContaining(PROJECTS[0]?.name ?? ''));
  });

  it('names the slider and puts the cards under the section title', () => {
    render(<MoreProjectsSection moreProjects={VIEW} />);
    expect(screen.getByRole('heading', { level: 3, name: 'More projects' })).toBeInTheDocument();
    expect(screen.getAllByRole('heading', { level: 4 })).toHaveLength(PROJECTS.length);
  });

  it('links to the list with the number of published projects', () => {
    render(<MoreProjectsSection moreProjects={VIEW} />);
    const link = screen.getByRole('link', { name: /All projects \(13\)/ });
    expect(link).toHaveAttribute('href', '/about-me/projects');
  });

  it('shows only the list link when no project is left for the slider', () => {
    render(<MoreProjectsSection moreProjects={{ ...VIEW, projects: [] }} />);
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.getByRole('link', { name: /All projects/ })).toBeInTheDocument();
    expect(screen.queryByRole('heading')).toBeNull();
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('leaves the list link and the title out without their text', () => {
    render(<MoreProjectsSection moreProjects={{ ...VIEW, title: null, allProjects: null }} />);
    expect(screen.queryByRole('link', { name: /All projects/ })).toBeNull();
    expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(PROJECTS.length);
  });

  it('renders with a kept slider position, and ignores one outside the cards', () => {
    window.sessionStorage.setItem('about-me.more-projects.slider-index', '3');
    const { unmount } = render(<MoreProjectsSection moreProjects={VIEW} />);
    unmount();
    window.sessionStorage.setItem('about-me.more-projects.slider-index', '99');
    render(<MoreProjectsSection moreProjects={VIEW} />);
    expect(screen.getAllByRole('link').length).toBeGreaterThan(0);
    window.sessionStorage.clear();
  });
});
