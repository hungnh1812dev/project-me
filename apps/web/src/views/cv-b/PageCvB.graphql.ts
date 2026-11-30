import {
  PROFILE_FIELD,
  sanitizedOrNull,
  type Profile,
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
  skillGroup: string | null;
  experience: string | null;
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
  headline: string | null;
  showAvatar: boolean | null;
  summary: string | null;
  featuredProject: PageCvBFeaturedProject | null;
  skills: PageCvBSkill[] | null;
  experiences: PageCvBExperience[] | null;
  educations: PageCvBEducation[] | null;
  languages: PageCvBLanguage[] | null;
  _maskedFields: string[];
}

/** What the signed-in owner reads: the CV-B and the profile, no text. */
export interface PageCvBData {
  pageCvB: PageCvB;
  profile: Profile | null;
}

const PAGE_CV_B_VISITOR_FIELDS = `pageCvB(documentId: $documentId) {
    documentId
    name
    headline
    showAvatar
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
      skillGroup
      experience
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
  ${PROFILE_FIELD}`;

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

export interface PageCvBSkillLine {
  /** The group name; `null` for the skills that have none. */
  group: string | null;
  /** Each skill as `name` or `name (experience)`. */
  skills: string[];
}

/** The skills as one line per group, in the order each group first appears; a skill with no name is left out. */
export function skillLinesOf(skills: PageCvBSkill[] | null): PageCvBSkillLine[] {
  const lines = new Map<string | null, string[]>();
  for (const { name, skillGroup, experience } of skills ?? []) {
    if (!name?.trim()) continue;
    const group = skillGroup?.trim() || null;
    const skill = experience?.trim() ? `${name} (${experience})` : name;
    lines.set(group, [...(lines.get(group) ?? []), skill]);
  }
  return [...lines].map(([group, names]) => ({ group, skills: names }));
}

export interface PageCvBSkillGroup {
  /** The group name; `null` for the skills that have none. */
  group: string | null;
  skills: { name: string; experience: string | null }[];
  /** True when at least one skill of the group states its experience. */
  hasExperience: boolean;
}

/** The skills grouped in the order each group first appears; a skill with no name is left out. */
export function skillGroupsOf(skills: PageCvBSkill[] | null): PageCvBSkillGroup[] {
  const groups = new Map<string | null, PageCvBSkillGroup['skills']>();
  for (const { name, skillGroup, experience } of skills ?? []) {
    if (!name?.trim()) continue;
    const group = skillGroup?.trim() || null;
    groups.set(group, [
      ...(groups.get(group) ?? []),
      { name, experience: experience?.trim() || null },
    ]);
  }
  return [...groups].map(([group, items]) => ({
    group,
    skills: items,
    hasExperience: items.some((skill) => skill.experience !== null),
  }));
}
