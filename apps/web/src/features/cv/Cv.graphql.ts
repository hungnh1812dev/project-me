/** The labels shared by every CV; `noCvText` is richtext, the other fields plain text. */
export interface CvCommonTextRaw {
  text: Record<string, string | null> | null;
  noCvText: string | null;
}

export type CvCommonText = Record<string, string | null>;

export interface CvProfile {
  name: string | null;
  address: string | null;
  phone: string | null;
  email: string | null;
  linkedin: string | null;
  github: string | null;
  avatar: { url: string | null; alt: string | null } | null;
  _maskedFields: string[];
}

/** The `cvProfile` selection, written once for every query that reads it. */
export const CV_PROFILE_FIELD = `cvProfile {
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
    text
    noCvText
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
