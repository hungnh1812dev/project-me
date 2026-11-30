import { describeContentQueryContract } from '@/apis/server/graphql/ContentQuery.fixture';
import { MOCK_VIEW } from '@/apis/server/graphql/mocks/MockView';
import { PAGE_CV_MOCK } from '@/apis/server/graphql/mocks/PageCv.mock';
import { PAGE_CV_B_MOCK } from '@/apis/server/graphql/mocks/PageCvB.mock';
import { CV_COMMON_TEXT_QUERY } from '@/features/cv';
import { parseCvDocumentId } from '@/features/cv/Cv.server';

import { PAGE_CV_B_VISITOR_QUERY, skillGroupsOf, skillLinesOf } from './PageCvB.graphql';

// The CV-B mock is not in MOCK_VIEW (no anonymous fallback shows it), so the contract gets its own view.
const CV_B_MOCK_VIEW = { 'page-cv-b-visitor': PAGE_CV_B_MOCK };

describeContentQueryContract({
  query: PAGE_CV_B_VISITOR_QUERY,
  mockKey: 'page-cv-b-visitor',
  mockView: CV_B_MOCK_VIEW,
});
describeContentQueryContract({
  query: CV_COMMON_TEXT_QUERY,
  mockKey: 'cv-common-text',
  mockView: MOCK_VIEW,
});

describe('the PageCvB mock', () => {
  const { pageCvB: cv } = PAGE_CV_B_MOCK;

  it('is not registered in the mock view', () => {
    expect(Object.keys(MOCK_VIEW).some((key) => key.includes('cv-b'))).toBe(false);
  });

  it('asks one CV by the documentId variable, with the profile and without the text', () => {
    expect(PAGE_CV_B_VISITOR_QUERY).toContain('query PageCvBVisitor($documentId: ID!)');
    expect(PAGE_CV_B_VISITOR_QUERY).toContain('pageCvB(documentId: $documentId)');
    expect(PAGE_CV_B_VISITOR_QUERY).toContain('profile {');
    expect(PAGE_CV_B_VISITOR_QUERY).not.toContain('cvCommonText');
  });

  it('has a fixed made-up UUID', () => {
    expect(parseCvDocumentId(cv.documentId)).not.toBeNull();
  });

  it('shows the avatar and has a featured project, skill groups, two roles at one company and projects', () => {
    expect(cv.showAvatar).toBe(true);
    expect(cv.featuredProject.name).toBeTruthy();
    expect(new Set(cv.skills.map((skill) => skill.skillGroup)).size).toBeGreaterThan(1);
    expect(cv.experiences).toHaveLength(1);
    expect(cv.experiences[0]?.roles).toHaveLength(2);
    expect(cv.experiences[0]?.roles.every((role) => role.projects.length > 0)).toBe(true);
  });

  it('writes every period as MM/YYYY - MM/YYYY or MM/YYYY - Present', () => {
    const periods = [
      cv.featuredProject.period,
      ...cv.educations.map((education) => education.period),
      ...cv.experiences.flatMap((experience) => experience.roles.map((role) => role.period)),
    ];
    for (const period of periods) {
      expect(period).toMatch(/^\d{2}\/\d{4} - (\d{2}\/\d{4}|Present)$/);
    }
  });

  it('gives the CV-A labels a featured project title', () => {
    expect(PAGE_CV_MOCK.cvCommonText.featuredProject).toBe('Featured project');
  });
});

describe('skillLinesOf', () => {
  it('groups in first-seen order, writes the experience in brackets and keeps ungrouped skills in one line', () => {
    expect(
      skillLinesOf([
        { name: 'Soft', skillGroup: 'B', experience: null },
        { name: 'CSS', skillGroup: 'A', experience: '5 years' },
        { name: 'Solo', skillGroup: null, experience: null },
        { name: 'Git', skillGroup: 'B', experience: ' ' },
        { name: ' ', skillGroup: 'A', experience: null },
      ]),
    ).toEqual([
      { group: 'B', skills: ['Soft', 'Git'] },
      { group: 'A', skills: ['CSS (5 years)'] },
      { group: null, skills: ['Solo'] },
    ]);
  });

  it('returns no line for no skill', () => {
    expect(skillLinesOf(null)).toEqual([]);
  });
});

describe('the role project live link', () => {
  it('is asked and one mock project has a made-up one', () => {
    const projects = PAGE_CV_B_MOCK.pageCvB.experiences.flatMap((experience) =>
      experience.roles.flatMap((role) => role.projects),
    );
    expect(projects.some((project) => project.liveLink?.startsWith('https://example.com/'))).toBe(
      true,
    );
  });
});

describe('skillGroupsOf', () => {
  it('groups in first-seen order, keeps the null group and flags groups that state an experience', () => {
    expect(
      skillGroupsOf([
        { name: 'Soft', skillGroup: 'B', experience: null },
        { name: 'CSS', skillGroup: 'A', experience: '5 years' },
        { name: 'Solo', skillGroup: null, experience: null },
        { name: 'Git', skillGroup: 'B', experience: ' ' },
        { name: ' ', skillGroup: 'A', experience: null },
      ]),
    ).toEqual([
      {
        group: 'B',
        skills: [
          { name: 'Soft', experience: null },
          { name: 'Git', experience: null },
        ],
        hasExperience: false,
      },
      { group: 'A', skills: [{ name: 'CSS', experience: '5 years' }], hasExperience: true },
      { group: null, skills: [{ name: 'Solo', experience: null }], hasExperience: false },
    ]);
  });

  it('returns no group for an empty or null list', () => {
    expect(skillGroupsOf([])).toEqual([]);
    expect(skillGroupsOf(null)).toEqual([]);
  });
});
