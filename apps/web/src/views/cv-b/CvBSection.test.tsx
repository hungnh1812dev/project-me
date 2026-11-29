import { render, screen, within } from '@testing-library/react';

import { PAGE_CV_MOCK } from '@/apis/server/graphql/mocks/PageCv.mock';
import { PAGE_CV_B_MOCK } from '@/apis/server/graphql/mocks/PageCvB.mock';

import {
  CvBSection,
  EducationsSection,
  LanguagesSection,
  LinkLine,
  SkillsSection,
  SummarySection,
  TechnologiesLine,
} from './CvBSection';
import type { PageCvB } from './PageCvB.graphql';

const TEXT = PAGE_CV_MOCK.cvCommonText;
const cvOf = (overrides: Partial<PageCvB> = {}): PageCvB => ({
  ...PAGE_CV_B_MOCK.pageCvB,
  _maskedFields: [],
  ...overrides,
});

describe('CvBSection', () => {
  it('names the section by an h2 when the label loaded', () => {
    render(<CvBSection title="Skills">x</CvBSection>);
    expect(screen.getByRole('heading', { level: 2, name: 'Skills' })).toBeInTheDocument();
  });

  it('leaves the heading out without a label', () => {
    render(<CvBSection title={null}>x</CvBSection>);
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
  it('writes one line per group with the experience in brackets, as text', () => {
    render(
      <SkillsSection
        cv={cvOf({
          skills: [
            { name: 'CSS', skillGroup: 'Core skills', experience: '5 years' },
            { name: 'React', skillGroup: 'Core skills', experience: null },
            { name: 'Mentoring', skillGroup: 'Soft skills', experience: null },
          ],
        })}
        text={TEXT}
      />,
    );
    const items = screen.getAllByRole('listitem');
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent('Core skills: CSS (5 years), React');
    expect(items[1]).toHaveTextContent('Soft skills: Mentoring');
  });

  it('is left out with no skill', () => {
    const { container } = render(<SkillsSection cv={cvOf({ skills: [] })} text={TEXT} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('TechnologiesLine', () => {
  it('is one comma-separated text line', () => {
    const { container } = render(<TechnologiesLine label="Technologies" value={['A', 'B']} />);
    expect(container).toHaveTextContent('Technologies: A, B');
    expect(within(container).queryByRole('list')).not.toBeInTheDocument();
  });

  it('is left out with no technology', () => {
    const { container } = render(<TechnologiesLine label="Technologies" value={null} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('LinkLine', () => {
  it('links an https address with the full address as text and a safe rel', () => {
    render(<LinkLine label="Live link" href="https://x.example.com/a" />);
    const link = screen.getByRole('link', { name: 'https://x.example.com/a' });
    expect(link).toHaveAttribute('rel', 'noopener noreferrer');
  });

  it.each(['javascript:alert(1)', 'data:text/html,x', '/relative/path'])(
    'renders %s as plain text, not a link',
    (href) => {
      const { container } = render(<LinkLine label="Live link" href={href} />);
      expect(screen.queryByRole('link')).not.toBeInTheDocument();
      expect(container).toHaveTextContent(href);
    },
  );

  it('is left out with no value', () => {
    const { container } = render(<LinkLine label="Live link" href={null} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('EducationsSection', () => {
  it('lists the institution with its degree and period as text', () => {
    render(<EducationsSection cv={cvOf()} text={TEXT} />);
    const item = screen.getByRole('listitem');
    expect(item).toHaveTextContent('Example University of Science');
    expect(item).toHaveTextContent('Bachelor - Information Technology | 09/2012 - 06/2016');
    expect(screen.getByRole('heading', { level: 2, name: TEXT.educations ?? '' })).toBeVisible();
  });

  it('is left out when empty', () => {
    const { container } = render(<EducationsSection cv={cvOf({ educations: [] })} text={TEXT} />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe('LanguagesSection', () => {
  it('lists each language with its level', () => {
    render(<LanguagesSection cv={cvOf()} text={TEXT} />);
    expect(screen.getByRole('listitem')).toHaveTextContent('English - Intermediate');
  });

  it('is left out when empty', () => {
    const { container } = render(<LanguagesSection cv={cvOf({ languages: null })} text={TEXT} />);
    expect(container).toBeEmptyDOMElement();
  });
});
