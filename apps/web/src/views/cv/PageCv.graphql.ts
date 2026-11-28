import {
  PROFILE_FIELD,
  sanitizedOrNull,
  type Profile,
  type RichtextSanitizer,
} from '@/features/cv';

export interface PageCvSkill {
  level: string | null;
  skill: string | null;
}

export interface PageCvRole {
  position: string | null;
  period: string | null;
  teamSize: number | null;
  /** Free text: the projects of this role in the company, not a list of `PageCvProject`. */
  projects: string | null;
  techStacks: unknown;
  responsibilities: string | null;
}

export interface PageCvExperience {
  company: string | null;
  location: string | null;
  period: string | null;
  roles: PageCvRole[] | null;
}

export interface PageCvProject {
  name: string | null;
  teamSize: number | null;
  role: string | null;
  liveLink: string | null;
  repositoryLink: string | null;
  techStack: unknown;
  responsibilities: string | null;
}

export interface PageCvEducation {
  degree: string | null;
  institution: string | null;
  period: string | null;
  location: string | null;
}

export interface PageCvLanguage {
  language: string | null;
  level: string | null;
}

export interface PageCvReference {
  name: string | null;
  role: string | null;
  phone: string | null;
}

export interface PageCvA {
  documentId: string;
  name: string | null;
  position: string | null;
  summary: string | null;
  skills: PageCvSkill[] | null;
  experiences: PageCvExperience[] | null;
  projects: PageCvProject[] | null;
  educations: PageCvEducation[] | null;
  languages: PageCvLanguage[] | null;
  references: PageCvReference[] | null;
  _maskedFields: string[];
}

/** What a visitor session reads: data only, no text. */
export interface PageCvData {
  pageCvA: PageCvA;
  profile: Profile | null;
}

const PAGE_CV_A_FIELD = `pageCvA(documentId: $documentId) {
    documentId
    name
    position
    summary
    skills {
      skill
      level
    }
    experiences {
      company
      location
      period
      roles {
        position
        period
        teamSize
        projects
        techStacks
        responsibilities
      }
    }
    projects {
      name
      teamSize
      role
      liveLink
      repositoryLink
      techStack
      responsibilities
    }
    educations {
      degree
      institution
      period
      location
    }
    languages {
      language
      level
    }
    references {
      name
      role
      phone
    }
    _maskedFields
  }`;

/** The published CV with this `documentId`; `pageCvA` answers null when there is none. */
export const PAGE_CV_A_QUERY = `query PageCvA($documentId: ID!) {\n  ${PAGE_CV_A_FIELD}\n}`;

/** The data of a signed-in visitor: the CV and the profile in one operation, without the text. */
export const PAGE_CV_VISITOR_QUERY = `query PageCvVisitor($documentId: ID!) {\n  ${PAGE_CV_A_FIELD}\n  ${PROFILE_FIELD}\n}`;

/**
 * Returns the data with every richtext value sanitized. The components render
 * richtext with `dangerouslySetInnerHTML`, so each way data enters the page
 * (server load, browser refetch) must pass through here first; the sanitizer
 * is passed in because the server and the browser need different DOMs.
 */
export function sanitizeCvRichtext(data: PageCvData, sanitize: RichtextSanitizer): PageCvData {
  const { pageCvA: cv } = data;
  return {
    ...data,
    pageCvA: {
      ...cv,
      summary: sanitizedOrNull(cv.summary, sanitize),
      experiences:
        cv.experiences?.map((experience) => ({
          ...experience,
          roles:
            experience.roles?.map((role) => ({
              ...role,
              responsibilities: sanitizedOrNull(role.responsibilities, sanitize),
            })) ?? null,
        })) ?? null,
      projects:
        cv.projects?.map((project) => ({
          ...project,
          responsibilities: sanitizedOrNull(project.responsibilities, sanitize),
        })) ?? null,
    },
  };
}
