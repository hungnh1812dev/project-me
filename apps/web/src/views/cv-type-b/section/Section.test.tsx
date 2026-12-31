import { render, screen, within } from '@testing-library/react';

import { CV_COMMON_TEXT_MOCK } from '@/apis/server/graphql/mocks/CvCommonText.mock';
import { PAGE_CV_B_MOCK } from '@/apis/server/graphql/mocks/PageCvB.mock';

import { PageCvB } from '../PageCvB.graphql';
import {
  Chip,
  EducationsSection,
  LanguagesSection,
  LinkLine,
  Section,
  SkillsSection,
  SummarySection,
  TechTags,
} from './Section';

const TEXT = CV_COMMON_TEXT_MOCK.cvCommonText.text;
const cvOf = (overrides: Partial<PageCvB> = {}): PageCvB => ({
  ...PAGE_CV_B_MOCK.pageCvB,
  _maskedFields: [],
  ...overrides,
});

describe('CvBSection', () => {
  it('names the section by an h2 when the label loaded', () => {
    render(
      <Section title="Skills" icon="skills">
        x
      </Section>,
    );
    expect(screen.getByRole('heading', { level: 2, name: 'Skills' })).toBeInTheDocument();
    expect(screen.getByRole('region', { name: 'Skills' })).toBeInTheDocument();
  });

  it('keeps its icon out of the text, the accessibility tree and the print', () => {
    const { container } = render(
      <Section title="Skills" icon="skills">
        x
      </Section>,
    );
    expect(container.querySelector('svg')).toHaveAttribute('aria-hidden', 'true');
    expect(container.querySelector('svg')?.parentElement).toHaveClass('print:hidden');
    expect(container).toHaveTextContent('Skillsx');
  });

  it('takes the spotlight tone', () => {
    const { container } = render(
      <Section title="Featured" icon="featuredProject" tone="spotlight">
        x
      </Section>,
    );
    expect(container.querySelector('.border-l-cv-b-secondary')).not.toBeNull();
  });

  it('leaves the heading out without a label', () => {
    render(
      <Section title={null} icon="skills">
        x
      </Section>,
    );
    expect(screen.queryByRole('heading')).not.toBeInTheDocument();
  });
});

describe('SummarySection', () => {
  it('renders the richtext lists as ul/li', () => {
    render(<SummarySection cv={cvOf({ summary: '<ul><li>One</li></ul>' })} text={TEXT} />);
    expect(screen.getByRole('listitem')).toHaveTextContent('One');
    expect(screen.getByRole('heading', { level: 2, name: TEXT.summary ?? '' })).toBeInTheDocument();
  });

  it('is left out with no summary', () => {
    const { container } = render(<SummarySection cv={cvOf({ summary: ' ' })} text={TEXT} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('SkillsSection', () => {
  const skills = [
    {
      name: 'Core skills',
      items: [
        { name: 'CSS', experience: 5 },
        { name: 'React', experience: null },
      ],
    },
    {
      name: 'Soft skills',
      items: [{ name: 'Mentoring', experience: null }],
    },
  ];

  it('writes an h3 per group and the skills separated by commas, the experience in brackets after the name', () => {
    render(<SkillsSection cv={cvOf({ skills })} text={TEXT} />);
    expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
      'Core skills',
      'Soft skills',
    ]);
    const items = screen.getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual(['CSS (5y), ', 'React', 'Mentoring']);
  });

  it('writes the number alone when the years label is blank, and the name alone for 0', () => {
    render(
      <SkillsSection
        cv={cvOf({
          skills: [
            {
              name: 'Core',
              items: [
                { name: 'CSS', experience: 5 },
                { name: 'Git', experience: 0 },
              ],
            },
          ],
        })}
        text={{ ...TEXT, years: ' ' }}
      />,
    );
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'CSS (5), ',
      'Git',
    ]);
  });

  it('writes no h3 for the skills without a group', () => {
    render(
      <SkillsSection
        cv={cvOf({ skills: [{ name: null, items: [{ name: 'Solo', experience: null }] }] })}
        text={TEXT}
      />,
    );
    expect(screen.queryByRole('heading', { level: 3 })).not.toBeInTheDocument();
    expect(screen.getByRole('listitem')).toHaveTextContent('Solo');
  });

  it('is left out with no skill', () => {
    const { container } = render(<SkillsSection cv={cvOf({ skills: [] })} text={TEXT} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('TechTags', () => {
  it('lists each technology as a tag', () => {
    render(<TechTags value={['A', ' ', 'B']} />);
    const tags = screen.getAllByRole('listitem');
    expect(tags.map((tag) => tag.firstChild?.textContent)).toEqual(['A', 'B']);
  });

  it('prints the technologies as one comma-separated line', () => {
    render(<TechTags value={['A', 'B', 'C']} />);
    expect(screen.getByRole('list')).toHaveTextContent('A, B, C');
    expect(screen.getByRole('list')).toHaveClass('print:block');
    const commas = screen.getAllByText(',');
    expect(commas).toHaveLength(2);
    commas.forEach((comma) => expect(comma).toHaveClass('hidden', 'print:inline'));
  });

  it('is left out with no technology', () => {
    const { container } = render(<TechTags value={null} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('CvBChip', () => {
  it('has a default and a primary tone', () => {
    render(
      <>
        <Chip>one</Chip>
        <Chip tone="primary">two</Chip>
      </>,
    );
    expect(screen.getByText('one')).toHaveClass('bg-cv-b-sheet');
    expect(screen.getByText('two')).toHaveClass('text-cv-b-primary');
  });
});

describe('LinkLine', () => {
  it('links an https address with the full address as text and a safe rel', () => {
    render(<LinkLine icon="liveLink" label="Live link" href="https://x.example.com/a" />);
    const link = screen.getByRole('link', { name: 'https://x.example.com/a' });
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it.each(['javascript:alert(1)', 'data:text/html,x', '/relative/path'])(
    'renders %s as plain text, not a link',
    (href) => {
      const { container } = render(<LinkLine icon="liveLink" label="Live link" href={href} />);
      expect(screen.queryByRole('link')).not.toBeInTheDocument();
      expect(container).toHaveTextContent(href);
    },
  );

  it('is left out with no value', () => {
    const { container } = render(<LinkLine icon="liveLink" label="Live link" href={null} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('EducationsSection', () => {
  it('lists the institution as an h3 with its degree and its period chip', () => {
    render(<EducationsSection cv={cvOf()} text={TEXT} />);
    const item = screen.getByRole('listitem');
    expect(within(item).getByRole('heading', { level: 3 })).toHaveTextContent(
      'Example University of Science',
    );
    expect(item).toHaveTextContent('Bachelor - Information Technology');
    expect(item).toHaveTextContent('09/2012 - 06/2016');
    expect(screen.getByRole('heading', { level: 2, name: TEXT.educations ?? '' })).toBeVisible();
  });

  it('leaves out an item with no value and an h3 with no institution', () => {
    render(
      <EducationsSection
        cv={cvOf({
          educations: [
            { institution: ' ', degree: null, period: null },
            { institution: null, degree: 'Diploma', period: null },
          ],
        })}
        text={TEXT}
      />,
    );
    expect(screen.getAllByRole('listitem')).toHaveLength(1);
    expect(screen.queryByRole('heading', { level: 3 })).not.toBeInTheDocument();
  });

  it('is left out when empty', () => {
    const { container } = render(<EducationsSection cv={cvOf({ educations: [] })} text={TEXT} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('LanguagesSection', () => {
  it('writes each language as a pill "language (level)"', () => {
    render(<LanguagesSection cv={cvOf()} text={TEXT} />);
    expect(screen.getByRole('listitem')).toHaveTextContent('English (Intermediate)');
  });

  it('leaves the level and the brackets out when the level is blank', () => {
    render(
      <LanguagesSection
        cv={cvOf({ languages: [{ language: 'French', level: ' ' }] })}
        text={TEXT}
      />,
    );
    expect(screen.getByRole('listitem').textContent).toBe('French');
  });

  it('is left out when empty', () => {
    const { container } = render(<LanguagesSection cv={cvOf({ languages: null })} text={TEXT} />);
    expect(container).toBeEmptyDOMElement();
  });
});
