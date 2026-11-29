import { render, screen, within } from '@testing-library/react';

import { PAGE_CV_MOCK } from '@/apis/server/graphql/mocks/PageCv.mock';
import { PAGE_CV_B_MOCK } from '@/apis/server/graphql/mocks/PageCvB.mock';

import type { PageCvB } from './PageCvB.graphql';
import { WorkExperienceSection } from './WorkExperienceSection';

const TEXT = PAGE_CV_MOCK.cvCommonText;
const cvOf = (overrides: Partial<PageCvB> = {}): PageCvB => ({
  ...PAGE_CV_B_MOCK.pageCvB,
  _maskedFields: [],
  ...overrides,
});

describe('WorkExperienceSection', () => {
  it('heads the section by an h2 and each role by one h3 line with title, company, location, period', () => {
    render(<WorkExperienceSection cv={cvOf()} text={TEXT} />);
    expect(screen.getByRole('heading', { level: 2, name: TEXT.experiences ?? '' })).toBeVisible();
    expect(
      screen.getByRole('heading', {
        level: 3,
        name: 'Senior Frontend Developer | Northwind Studio | Da Nang | 05/2023 - Present',
      }),
    ).toBeInTheDocument();
  });

  it('writes each project as an article with an h3, summary, team size, contributions and technologies', () => {
    render(<WorkExperienceSection cv={cvOf()} text={TEXT} />);
    const project = screen
      .getByRole('heading', { level: 3, name: 'Velocity Rush rebrand' })
      .closest('article') as HTMLElement;
    expect(project).toHaveTextContent('The marketing site of a racing game');
    expect(project).toHaveTextContent('Lighthouse went from 40 to 60');
    expect(within(project).getByText(/Next.js, TypeScript, Tailwind CSS, Strapi/)).toBeVisible();
    expect(screen.getAllByText(TEXT.projects ?? '').length).toBeGreaterThan(0);
  });

  it('keeps a role and a project from splitting across pages', () => {
    render(<WorkExperienceSection cv={cvOf()} text={TEXT} />);
    const project = screen
      .getByRole('heading', { level: 3, name: 'Velocity Rush rebrand' })
      .closest('article');
    expect(project).toHaveClass('break-inside-avoid');
    expect(screen.getByRole('heading', { level: 3, name: /^Frontend Developer \|/ })).toHaveClass(
      'break-after-avoid',
    );
  });

  it('leaves out a role with no project label, and the section with no role', () => {
    const { container } = render(
      <WorkExperienceSection
        cv={cvOf({ experiences: [{ company: 'A', location: null, roles: [] }] })}
        text={TEXT}
      />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('shows no project heading when the role has no project', () => {
    render(
      <WorkExperienceSection
        cv={cvOf({
          experiences: [
            {
              company: 'A',
              location: null,
              roles: [{ jobTitle: 'Dev', period: null, achievements: null, projects: [] }],
            },
          ],
        })}
        text={TEXT}
      />,
    );
    expect(screen.queryByText(TEXT.projects ?? '')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { level: 3, name: 'Dev | A' })).toBeInTheDocument();
  });
});
