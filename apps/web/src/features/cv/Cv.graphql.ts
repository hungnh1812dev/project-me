/** The labels shared by every CV; `noCvText` is richtext, the other fields plain text. */
export interface CvCommonText {
  summary: string | null;
  skills: string | null;
  experiences: string | null;
  projects: string | null;
  achievements: string | null;
  featuredProject: string | null;
  educations: string | null;
  languages: string | null;
  reference: string | null;
  phone: string | null;
  technologies: string | null;
  teamSize: string | null;
  webLink: string | null;
  projectLink: string | null;
  print: string | null;
  noCvText: string | null;
  photo: string | null;
  darkHeader: string | null;
  blackAndWhite: string | null;
  spotlight: string | null;
  project: string | null;
}

export interface Profile {
  name: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  linkedin: string | null;
  github: string | null;
  avatar: { url: string | null; alt: string | null } | null;
  _maskedFields: string[];
}

/** The `profile` selection, written once for every query that reads it. */
export const PROFILE_FIELD = `profile {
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

const CV_COMMON_TEXT_FIELD = `cvCommonText {
    summary
    skills
    experiences
    projects
    achievements
    featuredProject
    educations
    languages
    reference
    phone
    technologies
    teamSize
    webLink
    projectLink
    print
    noCvText
    photo
    darkHeader
    blackAndWhite
    spotlight
    project
  }`;

/** The labels shared by every CV. */
export const CV_COMMON_TEXT_QUERY = `query CvCommonText {\n  ${CV_COMMON_TEXT_FIELD}\n}`;

/** True when the API masked this field path (`experiences.company`) for the viewer. */
export function isMaskedField(
  { _maskedFields: maskedFields }: { _maskedFields: string[] },
  path: string,
): boolean {
  return maskedFields.includes(path);
}

export type RichtextSanitizer = (html: string) => string;

/** The sanitized richtext, or null when the value is not a string. */
export function sanitizedOrNull(
  value: string | null | undefined,
  sanitize: RichtextSanitizer,
): string | null {
  return typeof value === 'string' ? sanitize(value) : null;
}
