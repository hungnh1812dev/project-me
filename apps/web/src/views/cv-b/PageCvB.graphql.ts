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

export interface PageCvBProfile {
  name: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  linkedin: string | null;
  github: string | null;
  avatar: { url: string | null; alt: string | null } | null;
  _maskedFields: string[];
}

/** What the signed-in owner reads: the CV-B and the profile, no text. */
export interface PageCvBData {
  pageCvB: PageCvB;
  profile: PageCvBProfile | null;
}

// The profile selection is written here as in `views/cv/PageCv.graphql.ts` until `features/cv` holds it (CVB-7).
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
  profile {
    name
    address
    phone
    email
    linkedin
    github
    avatar {
      url
      alt
    }
    _maskedFields
  }`;

/** The data of the signed-in owner: the CV-B and the profile in one operation, without the text. */
export const PAGE_CV_B_VISITOR_QUERY = `query PageCvBVisitor($documentId: ID!) {\n  ${PAGE_CV_B_VISITOR_FIELDS}\n}`;
