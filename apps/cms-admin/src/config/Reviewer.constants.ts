/** Limits of a visitor's note; mirror `reviewerNoteLimits` of the public constants. */
export const REVIEWER_NOTE_LIMITS = {
  TEXT_MAX_LENGTH: 500,
  HTML_MAX_LENGTH: 2000,
} as const;

/** Who a visitor can say they are at entry; mirrors `reviewerVisitorRoles` of the public constants. */
export const REVIEWER_VISITOR_ROLES = [
  'recruiter',
  'talent-sourcer',
  'hiring-manager',
  'developer',
  'client',
  'visitor',
] as const;
export type ReviewerVisitorRole = (typeof REVIEWER_VISITOR_ROLES)[number];
