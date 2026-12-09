import {
  CV_PROFILE_FIELD,
  sanitizedOrNull,
  type CvProfile,
  type RichtextSanitizer,
} from '@/features/cv';

export interface PageCvBFeaturedProject {
  name: string | null;
  context: string | null;
  role: string | null;
  period: string | null;
  teamSize: number | null;
  summary: string | null;
  impact: string | null;
  techStack: unknown;
  liveLink: string | null;
  repositoryLink: string | null;
}

export interface PageCvBSkill {
  name: string | null;
  experience: number | null;
}

export interface PageCvBSkillGroup {
  name: string | null;
  items: PageCvBSkill[] | null;
}

export interface PageCvBProject {
  name: string | null;
  summary: string | null;
  teamSize: number | null;
  techStack: unknown;
  liveLink: string | null;
  contributions: string | null;
}

export interface PageCvBRole {
  jobTitle: string | null;
  period: string | null;
  achievements: string | null;
  projects: PageCvBProject[] | null;
}

export interface PageCvBExperience {
  company: string | null;
  location: string | null;
  roles: PageCvBRole[] | null;
}

export interface PageCvBEducation {
  institution: string | null;
  degree: string | null;
  period: string | null;
}

export interface PageCvBLanguage {
  language: string | null;
  level: string | null;
}

export interface PageCvB {
  documentId: string;
  name: string | null;
  position: string | null;
  summary: string | null;
  featuredProject: PageCvBFeaturedProject | null;
  skills: PageCvBSkillGroup[] | null;
  experiences: PageCvBExperience[] | null;
  educations: PageCvBEducation[] | null;
  languages: PageCvBLanguage[] | null;
  _maskedFields: string[];
}

/** What the signed-in owner reads: the CV-B and the profile, no text. */
export interface PageCvBData {
  pageCvB: PageCvB;
  cvProfile: CvProfile | null;
}

const PAGE_CV_B_VISITOR_FIELDS = `pageCvB(documentId: $documentId) {
    documentId
    name
    position
    summary
    featuredProject {
      name
      context
      role
      period
      teamSize
      summary
      impact
      techStack
      liveLink
      repositoryLink
    }
    skills {
      name
      items {
        name
        experience
      }
    }
    experiences {
      company
      location
      roles {
        jobTitle
        period
        achievements
        projects {
          name
          summary
          teamSize
          techStack
          liveLink
          contributions
        }
      }
    }
    educations {
      institution
      degree
      period
    }
    languages {
      language
      level
    }
    _maskedFields
  }
  ${CV_PROFILE_FIELD}`;

/** The data of the signed-in owner: the CV-B and the profile in one operation, without the text. */
export const PAGE_CV_B_VISITOR_QUERY = `query PageCvBVisitor($documentId: ID!) {\n  ${PAGE_CV_B_VISITOR_FIELDS}\n}`;

/**
 * Returns the data with every richtext value sanitized (summary, impact, achievements,
 * contributions). The page renders richtext with `dangerouslySetInnerHTML`, so each way data enters
 * it must pass through here first; the sanitizer is passed in because the server and the browser
 * need different DOMs.
 */
export function sanitizeCvBRichtext(data: PageCvBData, sanitize: RichtextSanitizer): PageCvBData {
  const { pageCvB: cv } = data;
  return {
    ...data,
    pageCvB: {
      ...cv,
      summary: sanitizedOrNull(cv.summary, sanitize),
      featuredProject: cv.featuredProject && {
        ...cv.featuredProject,
        impact: sanitizedOrNull(cv.featuredProject.impact, sanitize),
      },
      experiences:
        cv.experiences?.map((experience) => ({
          ...experience,
          roles:
            experience.roles?.map((role) => ({
              ...role,
              achievements: sanitizedOrNull(role.achievements, sanitize),
              projects:
                role.projects?.map((project) => ({
                  ...project,
                  contributions: sanitizedOrNull(project.contributions, sanitize),
                })) ?? null,
            })) ?? null,
        })) ?? null,
    },
  };
}

export interface ShownSkillGroup {
  /** The group name; `null` for the skills that have none. */
  group: string | null;
  skills: { name: string; experience: number | null }[];
  /** True when at least one skill of the group states its experience. */
  hasExperience: boolean;
}

/** The skill groups in stored order; a skill with no name and a group left with no skill are left out. */
export function skillGroupsOf(skills: PageCvBSkillGroup[] | null): ShownSkillGroup[] {
  return (skills ?? []).flatMap(({ name, items }) => {
    const shown = (items ?? []).flatMap(({ name: skillName, experience }) => {
      const trimmed = skillName?.trim();
      return trimmed ? [{ name: trimmed, experience }] : [];
    });
    return shown.length > 0
      ? [
          {
            group: name?.trim() || null,
            skills: shown,
            hasExperience: shown.some((skill) => skill.experience !== null),
          },
        ]
      : [];
  });
}
