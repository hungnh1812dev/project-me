import { render, screen, within } from '@testing-library/react';

import { CV_COMMON_TEXT_MOCK } from '@/apis/server/graphql/mocks/CvCommonText.mock';
import { PAGE_CV_B_MOCK } from '@/apis/server/graphql/mocks/PageCvB.mock';

import type { PageCvB, PageCvBProject, PageCvBRole } from '../PageCvB.graphql';
import { WorkExperienceSection } from './WorkExperienceSection';

const TEXT = CV_COMMON_TEXT_MOCK.cvCommonText.text;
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
    expect(screen.getByText('05/2023 - Present')).toHaveClass('text-cv-b-ink');
    expect(screen.getByRole('heading', { level: 4, name: 'Velocity Rush rebrand' })).toBeVisible();
  });

  it('sizes the section title and the company name above the job title', () => {
    render(<WorkExperienceSection cv={withRoles([roleOf()])} text={TEXT} />);
    expect(screen.getByRole('heading', { level: 2 })).toHaveClass('text-base', 'uppercase');
    expect(screen.getByText('Acme')).toHaveClass('text-base', 'print:text-[15px]');
    expect(screen.getByRole('heading', { level: 3 })).toHaveClass('text-sm');
  });

  it('draws the rail from the first marker of a company to its last one', () => {
    const { container, rerender } = render(
      <WorkExperienceSection cv={withRoles([roleOf(), roleOf(), roleOf()])} text={TEXT} />,
    );
    const [first, middle, last] = Array.from(container.querySelectorAll('article'));
    expect(first).toHaveClass('bg-size-[1px_100%]', 'bg-position-[0_8px]');
    expect(middle).toHaveClass('bg-size-[1px_100%]', 'bg-position-[0_0]');
    expect(last).toHaveClass('bg-size-[1px_8px]', 'bg-position-[0_0]');

    rerender(<WorkExperienceSection cv={withRoles([roleOf()])} text={TEXT} />);
    const only = container.querySelector('article');
    expect(only).toHaveClass('border-transparent');
    expect(only?.className).not.toContain('bg-size');
  });

  it('makes the timeline elements hidden from assistive tech and free of text', () => {
    const { container } = render(
      <WorkExperienceSection cv={withRoles([roleOf(), roleOf()])} text={TEXT} />,
    );
    const decorations = container.querySelectorAll('article span.float-left');
    expect(decorations.length).toBe(2);
    decorations.forEach((span) => {
      expect(span).toHaveAttribute('aria-hidden', 'true');
      expect(span).toBeEmptyDOMElement();
    });
  });

  it('draws the timeline marker as a solid square that is neither positioned nor transformed', () => {
    const { container } = render(<WorkExperienceSection cv={withRoles([roleOf()])} text={TEXT} />);
    const marker = container.querySelector('article span.float-left');
    expect(marker).toHaveClass('bg-cv-b-primary');
    expect(marker).not.toHaveClass('print:hidden');
    // A positioned or transformed box is printed last in the PDF, which reorders the text an ATS reads.
    for (const element of [marker, container.querySelector('article')]) {
      expect(element?.className).not.toMatch(/\b(relative|absolute|rounded-full|translate)\b/);
    }
    // The marker shares an unbreakable box with its title, so a page break never parts them.
    expect(marker?.parentElement).toHaveClass('break-inside-avoid', 'break-after-avoid');
    expect(marker?.parentElement).toContainElement(screen.getByRole('heading', { level: 3 }));
  });

  it('writes the project label once above the projects of a role, outside the cards', () => {
    const cv = withRoles([roleOf({ projects: [projectOf(), projectOf({ name: 'Borealis' })] })]);
    const { rerender } = render(<WorkExperienceSection cv={cv} text={TEXT} />);
    const label = screen.getByText(TEXT.project ?? '');
    const first = screen.getByRole('heading', { level: 4, name: 'Atlas' });
    expect(label.tagName).toBe('P');
    expect(label).toHaveClass('break-after-avoid');
    expect(label).toHaveClass('uppercase');
    expect(first.closest('article')).not.toContainElement(label);
    expect(label.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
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
        .map((item) => item.firstChild?.textContent),
    ).toEqual(expect.arrayContaining(['Next.js', 'Strapi']));
  });

  it('names a team of one with the solo label and leaves it out without one', () => {
    const cv = withRoles([roleOf({ projects: [projectOf({ teamSize: 1 })] })]);
    const { rerender } = render(<WorkExperienceSection cv={cv} text={TEXT} />);
    expect(screen.getByText('Solo project')).toBeVisible();
    expect(screen.queryByText(`${TEXT.teamSize} 1`)).not.toBeInTheDocument();
    rerender(<WorkExperienceSection cv={cv} text={{ ...TEXT, soloProject: null }} />);
    expect(screen.queryByText('Solo project')).not.toBeInTheDocument();
    expect(screen.queryByText(`${TEXT.teamSize} 1`)).not.toBeInTheDocument();
  });

  it('links the full live address only for a safe address', () => {
    const safe = withRoles([
      roleOf({ projects: [projectOf({ liveLink: 'https://www.live.example.com/game/' })] }),
    ]);
    const { rerender } = render(<WorkExperienceSection cv={safe} text={TEXT} />);
    const link = screen.getByRole('link', { name: 'https://www.live.example.com/game/' });
    expect(link).toBeVisible();
    expect(link.parentElement).toHaveTextContent(`${TEXT.webLink}: https://`);
    const unsafe = withRoles([
      roleOf({ projects: [projectOf({ liveLink: 'javascript:alert(1)' })] }),
    ]);
    rerender(<WorkExperienceSection cv={unsafe} text={TEXT} />);
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
  });

  it.each([null, '', '  '])('shows no bar and no location when the company is %j', (company) => {
    const { container } = render(
      <WorkExperienceSection
        cv={cvOf({
          experiences: [{ company, location: 'Hue', roles: [roleOf({ jobTitle: 'Freelance' })] }],
        })}
        text={TEXT}
      />,
    );
    expect(screen.queryByText('Hue')).not.toBeInTheDocument();
    expect(container.querySelectorAll('span.rounded-full.size-2')).toHaveLength(0);
    expect(screen.getByRole('heading', { level: 3, name: 'Freelance' })).toBeVisible();
  });

  it('keeps the markers and the rail of a company-less experience with 2 roles', () => {
    const { container } = render(
      <WorkExperienceSection
        cv={cvOf({
          experiences: [{ company: null, location: 'Hue', roles: [roleOf(), roleOf()] }],
        })}
        text={TEXT}
      />,
    );
    expect(screen.getAllByRole('heading', { level: 3 })).toHaveLength(2);
    const [first, last] = Array.from(container.querySelectorAll('article'));
    expect(first).toHaveClass('bg-size-[1px_100%]', 'bg-position-[0_8px]');
    expect(last).toHaveClass('bg-size-[1px_8px]');
    expect(container.querySelectorAll('article span.float-left')).toHaveLength(2);
  });

  it('keeps the company dot when a company is set', () => {
    const { container } = render(<WorkExperienceSection cv={withRoles([roleOf()])} text={TEXT} />);
    expect(container.querySelectorAll('span.rounded-full.size-2')).toHaveLength(1);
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

  it('writes no label, h4 or card for a role with no project', () => {
    render(<WorkExperienceSection cv={withRoles([roleOf()])} text={TEXT} />);
    expect(screen.queryByText(TEXT.project ?? '')).not.toBeInTheDocument();
    expect(screen.queryByRole('heading', { level: 4 })).not.toBeInTheDocument();
    expect(screen.getAllByRole('article')).toHaveLength(1);
  });
});
