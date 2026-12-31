import { describeContentQueryContract } from '@/apis/server/graphql/ContentQuery.fixture';
import { CV_COMMON_TEXT_MOCK } from '@/apis/server/graphql/mocks/CvCommonText.mock';
import { MOCK_VIEW } from '@/apis/server/graphql/mocks/MockView';
import { PAGE_CV_B_MOCK } from '@/apis/server/graphql/mocks/PageCvB.mock';
import { CV_COMMON_TEXT_QUERY } from '@/features/cv';
import { parseCvDocumentId } from '@/features/cv/Cv.server';

import { PAGE_CV_B_VISITOR_QUERY, skillGroupsOf } from './PageCvB.graphql';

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
  ignoredMockPaths: ['cvCommonText.text.'],
});

describe('the PageCvB mock', () => {
  const { pageCvB: cv } = PAGE_CV_B_MOCK;

  it('is not registered in the mock view', () => {
    expect(Object.keys(MOCK_VIEW).some((key) => key.includes('cv-b'))).toBe(false);
  });

  it('asks one CV by the documentId variable, with the profile and without the text', () => {
    expect(PAGE_CV_B_VISITOR_QUERY).toContain('query PageCvBVisitor($documentId: ID!)');
    expect(PAGE_CV_B_VISITOR_QUERY).toContain('pageCvB(documentId: $documentId)');
    expect(PAGE_CV_B_VISITOR_QUERY).toContain('cvProfile {');
    expect(PAGE_CV_B_VISITOR_QUERY).not.toContain('cvCommonText');
  });

  it('has a fixed made-up UUID', () => {
    expect(parseCvDocumentId(cv.documentId)).not.toBeNull();
  });

  it('shows the avatar and has a featured project, skill groups, two roles at one company and projects', () => {
    expect(cv.featuredProject.name).toBeTruthy();
    expect(cv.skills.length).toBeGreaterThan(1);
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

  it('gives the CV labels a featured project title', () => {
    expect(CV_COMMON_TEXT_MOCK.cvCommonText.text.featuredProject).toBe('Featured project');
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
  it('keeps stored order, the null group, trims names and flags groups that state an experience', () => {
    expect(
      skillGroupsOf([
        {
          name: ' B ',
          items: [
            { name: 'Soft', experience: null },
            { name: 'Git', experience: 0 },
          ],
        },
        { name: 'A', items: [{ name: 'CSS', experience: 5 }] },
        { name: ' ', items: [{ name: 'Solo', experience: null }] },
      ]),
    ).toEqual([
      {
        group: 'B',
        skills: [
          { name: 'Soft', experience: null },
          { name: 'Git', experience: 0 },
        ],
        hasExperience: true,
      },
      { group: 'A', skills: [{ name: 'CSS', experience: 5 }], hasExperience: true },
      { group: null, skills: [{ name: 'Solo', experience: null }], hasExperience: false },
    ]);
  });

  it('leaves out a skill with a blank name and a group left with no skill', () => {
    expect(
      skillGroupsOf([
        {
          name: 'A',
          items: [
            { name: ' ', experience: 3 },
            { name: null, experience: null },
          ],
        },
        { name: 'B', items: null },
        { name: 'C', items: [{ name: 'Go', experience: null }] },
      ]),
    ).toEqual([{ group: 'C', skills: [{ name: 'Go', experience: null }], hasExperience: false }]);
  });

  it('returns no group for an empty or null list', () => {
    expect(skillGroupsOf([])).toEqual([]);
    expect(skillGroupsOf(null)).toEqual([]);
  });
});
