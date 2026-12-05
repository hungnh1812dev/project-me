import { render, screen, within } from '@testing-library/react';

import { PAGE_CV_MOCK } from '@/apis/server/graphql/mocks/PageCv.mock';
import { PAGE_CV_B_MOCK } from '@/apis/server/graphql/mocks/PageCvB.mock';

import type { PageCvB, PageCvBProject, PageCvBRole } from '../PageCvB.graphql';
import { WorkExperienceSection } from './WorkExperienceSection';

const TEXT = PAGE_CV_MOCK.cvCommonText.text;
const cvOf = (overrides: Partial<PageCvB> = {}): PageCvB => ({
  ...PAGE_CV_B_MOCK.pageCvB,
  _maskedFields: [],
  ...overrides,
});
const roleOf = (overrides: Partial<PageCvBRole> = {}): PageCvBRole => ({
  jobTitle: 'Dev',
  period: '2020',
  achievements: null,
  projects: [],
  ...overrides,
});
const projectOf = (overrides: Partial<PageCvBProject> = {}): PageCvBProject => ({
  name: 'Atlas',
  summary: null,
  teamSize: null,
  techStack: null,
  liveLink: null,
  contributions: null,
  ...overrides,
});
const withRoles = (roles: PageCvBRole[], company = 'Acme') =>
  cvOf({ experiences: [{ company, location: 'Hue', roles }] });

describe('WorkExperienceSection', () => {
  it('groups the roles under their company bar and keeps the outline h2, h3 role, h4 project', () => {
    render(<WorkExperienceSection cv={cvOf()} text={TEXT} />);
    expect(screen.getByRole('heading', { level: 2, name: TEXT.experiences ?? '' })).toBeVisible();
    expect(screen.getByText('Northwind Studio').tagName).toBe('P');
    expect(screen.getByText('Da Nang')).toBeVisible();
    const roles = screen.getAllByRole('heading', { level: 3 });
    expect(roles.map((role) => role.textContent)).toEqual([
      'Senior Frontend Developer',
      'Frontend Developer',
    ]);
    expect(roles[0]).toHaveClass('uppercase');
    expect(screen.getByText('05/2023 - Present')).toHaveClass('text-cv-b-primary');
    expect(screen.getByRole('heading', { level: 4, name: 'Velocity Rush rebrand' })).toBeVisible();
  });

  it('draws the rail on every role but the last of a company', () => {
    const { container } = render(
      <WorkExperienceSection cv={withRoles([roleOf(), roleOf(), roleOf()])} text={TEXT} />,
    );
    const articles = Array.from(container.querySelectorAll('article'));
    const railsOf = (article: Element) => article.querySelectorAll('.w-px').length;
    expect(articles.map(railsOf)).toEqual([1, 1, 0]);
    expect(articles.map((article) => article.querySelectorAll('.rounded-full').length)).toEqual([
      1, 1, 1,
    ]);
  });

  it('makes the timeline elements hidden from assistive tech and free of text', () => {
    const { container } = render(
      <WorkExperienceSection cv={withRoles([roleOf(), roleOf()])} text={TEXT} />,
    );
    const decorations = container.querySelectorAll('article > span.absolute');
    expect(decorations.length).toBe(3);
    decorations.forEach((span) => {
      expect(span).toHaveAttribute('aria-hidden', 'true');
      expect(span).toBeEmptyDOMElement();
    });
  });

  it('puts the project badge before the h4 and leaves it out without a label', () => {
    const cv = withRoles([roleOf({ projects: [projectOf()] })]);
    const { rerender } = render(<WorkExperienceSection cv={cv} text={TEXT} />);
    const card = screen.getByRole('heading', { level: 4 }).closest('article') as HTMLElement;
    const badge = within(card).getByText(TEXT.project ?? '');
    expect(
      badge.compareDocumentPosition(screen.getByRole('heading', { level: 4 })) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    rerender(<WorkExperienceSection cv={cv} text={{ ...TEXT, project: null }} />);
    expect(screen.queryByText(TEXT.project ?? '')).not.toBeInTheDocument();
  });

  it('shows summary, team size, contributions and technologies of a project', () => {
    render(<WorkExperienceSection cv={cvOf()} text={TEXT} />);
    const card = screen
      .getByRole('heading', { level: 4, name: 'Velocity Rush rebrand' })
      .closest('article') as HTMLElement;
    expect(card).toHaveTextContent('The marketing site of a racing game');
    expect(card).toHaveTextContent('Lighthouse went from 40 to 60');
    expect(card).toHaveTextContent(`${TEXT.teamSize} 4`);
    expect(
      within(card)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(expect.arrayContaining(['Next.js', 'Strapi']));
  });

  it('links the live link only for a safe address', () => {
    const safe = withRoles([
      roleOf({ projects: [projectOf({ liveLink: 'https://live.example.com' })] }),
    ]);
    const { rerender } = render(<WorkExperienceSection cv={safe} text={TEXT} />);
    expect(screen.getByRole('link', { name: 'https://live.example.com' })).toBeVisible();
    const unsafe = withRoles([
      roleOf({ projects: [projectOf({ liveLink: 'javascript:alert(1)' })] }),
    ]);
    rerender(<WorkExperienceSection cv={unsafe} text={TEXT} />);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it('is left out with no role', () => {
    const { container } = render(
      <WorkExperienceSection
        cv={cvOf({ experiences: [{ company: 'A', location: null, roles: [] }] })}
        text={TEXT}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('writes no h4 or card for a role with no project', () => {
    render(<WorkExperienceSection cv={withRoles([roleOf()])} text={TEXT} />);
    expect(screen.queryByRole('heading', { level: 4 })).not.toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(1);
  });
});
